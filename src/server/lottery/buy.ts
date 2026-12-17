import "server-only";
import { randomUUID } from "node:crypto";
import type { Tier } from "@/lib/auth/tier";
import { planPurchase } from "@/lib/lottery/buy-plan";
import { formatNumber } from "@/lib/lottery/commit";
import { canonicalDigits, canonicalNumber } from "@/lib/lottery/match";
import type {
  BuyTicketsInput,
  BuyTicketsResponse,
  MatchRule,
  NextDrawDto,
} from "@/lib/lottery/types";
import { withTx, type TxClient, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { readMemberBalance } from "@/server/points/balance";
import { lockMemberForCharge } from "@/server/points/music-charge";
import { getPositions, type Positions } from "@/server/realtime/positions";
import { notifyRoom } from "@/server/realtime/notify";
import { findKiosk } from "./kiosk";
import { checkKioskReach } from "./near";
import { lockLottery, settleLocked } from "./settle";

type Caller = { sub: string; access: "member" | "super_admin"; tier: Tier };
type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type BuyResult =
  | { ok: true; replay: boolean; value: BuyTicketsResponse }
  | { ok: false; status: 404; code: "not_found" }
  | {
      ok: false;
      status: 409;
      code: "points_off" | "lottery_off" | "no_kiosk" | "not_checked_in" | "price_changed";
    }
  | { ok: false; status: 409; code: "draw_closed"; next: NextDrawDto | null }
  | {
      ok: false;
      status: 422;
      code:
        | "not_allowed"
        | "not_checked_in_here"
        | "too_far"
        | "number_taken"
        | "not_enough_points";
    }
  | { ok: false; status: 422; code: "ticket_cap"; cap: number; remaining: number };

/** Which unique key a 23505 hit (the other member-lock-protected paths make both unreachable in practice). */
export function conflictKind(err: unknown): "replay" | "number_taken" | null {
  if (typeof err !== "object" || err === null) return null;
  const e = err as { code?: unknown; constraint?: unknown };
  if (e.code !== "23505") return null;
  if (e.constraint === "lottery_tickets_org_member_request_number_key") return "replay";
  if (
    e.constraint === "lottery_tickets_org_draw_member_number_key" ||
    e.constraint === "lottery_tickets_org_draw_member_digit_set_key"
  )
    return "number_taken";
  return null;
}

async function readReplay(
  c: Db,
  scope: OrgScope,
  memberId: string,
  requestId: string,
): Promise<BuyTicketsResponse | null> {
  const { rows } = await orgQuery<{
    id: string;
    number: number;
    price_paid: number;
    draw_id: string;
    draw_no: number;
  }>(
    c,
    scope,
    `select t.id, t.number, t.price_paid, t.draw_id, d.draw_no
     from lottery_tickets t
       join lottery_draws d on d.org_id = t.org_id and d.id = t.draw_id
     where t.org_id = $1 and t.member_id = $2 and t.request_id = $3
     order by t.number`,
    [memberId, requestId],
  );
  if (rows.length === 0) return null;
  const balance = (await readMemberBalance(c, scope, memberId)).spend;
  return {
    drawId: rows[0]!.draw_id,
    drawNo: rows[0]!.draw_no,
    tickets: rows.map((r) => ({
      id: r.id,
      number: formatNumber(r.number),
      pricePaid: r.price_paid,
    })),
    charged: rows.reduce((s, r) => s + r.price_paid, 0),
    balance,
  };
}

/**
 * GAM-03: buys 1..500 tickets in the draw the request names. Lock order: lottery lock (wait) -> settle -> member row.
 * Every gate is a read; the writes (one ledger row per ticket, then the tickets) come last. A refusal returns normally
 * (the in-transaction settle commits); only a thrown error rolls back.
 */
export async function buyTickets(
  pool: TxPool & Db,
  scope: OrgScope,
  caller: Caller,
  input: BuyTicketsInput,
  deps: Positions = getPositions(),
): Promise<BuyResult> {
  if (caller.access === "super_admin") return { ok: false, status: 422, code: "not_allowed" };
  try {
    return await withTx(pool, (c) => run(c, scope, caller, input, deps));
  } catch (err) {
    const kind = conflictKind(err);
    if (kind === "number_taken") return { ok: false, status: 422, code: "number_taken" };
    if (kind === "replay") {
      const memberId = await memberOf(pool, scope, caller.sub);
      const value = memberId ? await readReplay(pool, scope, memberId, input.requestId) : null;
      if (value) return { ok: true, replay: true, value };
    }
    throw err;
  }
}

async function memberOf(c: Db, scope: OrgScope, sub: string): Promise<string | null> {
  const { rows } = await orgQuery<{ id: string }>(
    c,
    scope,
    "select id from members where org_id = $1 and sub = $2 and status = 'active'",
    [sub],
  );
  return rows[0]?.id ?? null;
}

async function run(
  c: TxClient,
  scope: OrgScope,
  caller: Caller,
  input: BuyTicketsInput,
  deps: Positions,
): Promise<BuyResult> {
  const memberId = await memberOf(c, scope, caller.sub);
  if (!memberId) return { ok: false, status: 409, code: "not_checked_in" };

  await lockLottery(c, scope, "wait");
  await settleLocked(c, scope);
  await lockMemberForCharge(c, scope, memberId);

  const replay = await readReplay(c, scope, memberId, input.requestId);
  if (replay) return { ok: true, replay: true, value: replay };

  const flag = async (sql: string): Promise<boolean> =>
    (await orgQuery<{ enabled: boolean }>(c, scope, sql)).rows[0]?.enabled ?? false;
  if (!(await flag("select enabled from points_settings where org_id = $1")))
    return { ok: false, status: 409, code: "points_off" };
  if (!(await flag("select enabled from lottery_settings where org_id = $1")))
    return { ok: false, status: 409, code: "lottery_off" };
  const kiosk = await findKiosk(c, scope);
  if (!kiosk || kiosk.roomDisabled) return { ok: false, status: 409, code: "no_kiosk" };

  const { rows: draws } = await orgQuery<{
    id: string;
    draw_no: number;
    ticket_price: number;
    open: boolean;
    match_rule: MatchRule;
  }>(
    c,
    scope,
    `select id, draw_no, ticket_price, match_rule, (status = 'open' and sales_close_at > clock_timestamp()) as open
     from lottery_draws where org_id = $1 and id = $2`,
    [input.drawId],
  );
  const draw = draws[0];
  if (!draw) return { ok: false, status: 404, code: "not_found" };
  if (!draw.open) {
    const { rows: next } = await orgQuery<{
      id: string;
      draw_no: number;
      sales_close_at: Date;
      draw_at: Date;
      ticket_price: number;
    }>(
      c,
      scope,
      `select id, draw_no, sales_close_at, draw_at, ticket_price from lottery_draws
       where org_id = $1 and status = 'open' and sales_close_at > clock_timestamp()
       order by draw_at limit 1`,
    );
    const n = next[0];
    return {
      ok: false,
      status: 409,
      code: "draw_closed",
      next: n
        ? {
            id: n.id,
            drawNo: n.draw_no,
            salesCloseAt: n.sales_close_at.toISOString(),
            drawAt: n.draw_at.toISOString(),
            ticketPrice: n.ticket_price,
          }
        : null,
    };
  }

  const reach = await checkKioskReach(
    c,
    scope,
    caller.sub,
    caller.tier,
    memberId,
    kiosk,
    new Date(),
    deps,
  );
  if (!reach.ok) return reach;

  const { rows: held } = await orgQuery<{ number: number }>(
    c,
    scope,
    "select number from lottery_tickets where org_id = $1 and draw_id = $2 and member_id = $3",
    [draw.id, memberId],
  );
  const numbers = input.numbers.map(Number);
  const spend = (await readMemberBalance(c, scope, memberId)).spend;
  const anyOrder = draw.match_rule === "any_order";
  const plan = planPurchase({
    rule: draw.match_rule,
    numbers,
    held: held.map((h) => h.number),
    price: draw.ticket_price,
    expectedPrice: input.expectedPrice,
    spend,
  });
  if (!plan.ok) {
    if (plan.code === "ticket_cap")
      return {
        ok: false,
        status: 422,
        code: "ticket_cap",
        cap: plan.cap,
        remaining: plan.remaining,
      };
    if (plan.code === "price_changed") return { ok: false, status: 409, code: "price_changed" };
    return { ok: false, status: 422, code: plan.code };
  }

  // any_order stores the digits sorted (581 -> 158, OQ-303) with the 3-char set the schema trigger checks.
  const stored = anyOrder ? numbers.map(canonicalNumber) : numbers;
  const sorted = [...stored].sort((a, b) => a - b);
  const digitSets = anyOrder ? sorted.map((n) => canonicalDigits(n)) : sorted.map(() => null);
  const ids = sorted.map(() => randomUUID());
  const { rows: ledger } = await orgQuery<{ id: string; ref: string }>(
    c,
    scope,
    `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor)
     select o.org_id, $2::uuid, -$3::int, 'lottery_ticket', x.id::text, null, $4::text
     from unnest($5::uuid[]) as x(id), (select $1::uuid as org_id) o
     where o.org_id = $1::uuid
     returning id, ref`,
    [memberId, draw.ticket_price, caller.sub, ids],
  );
  const ledgerOf = new Map(ledger.map((l) => [l.ref, l.id]));
  await orgQuery(
    c,
    scope,
    `insert into lottery_tickets (org_id, id, draw_id, member_id, number, price_paid, request_id, ledger_id, digit_set)
     select o.org_id, x.id, $2::uuid, $3::uuid, x.number, $4::int, $5::uuid, x.ledger_id, x.digit_set
     from unnest($6::uuid[], $7::smallint[], $8::uuid[], $9::text[]) as x(id, number, ledger_id, digit_set),
       (select $1::uuid as org_id) o
     where o.org_id = $1::uuid`,
    [
      draw.id,
      memberId,
      draw.ticket_price,
      input.requestId,
      ids,
      sorted,
      ids.map((id) => ledgerOf.get(id)),
      digitSets,
    ],
  );
  await notifyRoom(c, scope, kiosk.roomId, "lottery");
  return {
    ok: true,
    replay: false,
    value: {
      drawId: draw.id,
      drawNo: draw.draw_no,
      tickets: ids.map((id, i) => ({
        id,
        number: formatNumber(sorted[i]!),
        pricePaid: draw.ticket_price,
      })),
      charged: plan.total,
      balance: spend - plan.total,
    },
  };
}
