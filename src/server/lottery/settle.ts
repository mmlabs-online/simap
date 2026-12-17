import "server-only";
import { openingCarry, settleChain } from "@/lib/lottery/jackpot";
import { effectiveAnchor, nextDrawAt, salesCloseAt } from "@/lib/lottery/schedule";
import { formatNumber } from "@/lib/lottery/commit";
import { digitSetMatches } from "@/lib/lottery/match";
import { checkOpenValues } from "@/lib/lottery/open-values";
import { lotteryResult } from "@/lib/notifications/build";
import type { NotificationEvent } from "@/lib/notifications/types";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { withTx, type TxClient, type TxPool } from "@/server/db/tx";
import { writeNotifications } from "@/server/notifications/write";
import { notifyRoom } from "@/server/realtime/notify";
import { findKiosk } from "./kiosk";
import { newDrawSecret } from "./secret";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
type Pool = TxPool & Db;

/** No member has this sub, so `writeNotifications` drops nobody (the settling requester may be a winner). */
export const SYSTEM_ACTOR_SUB = "00000000-0000-0000-0000-000000000000";

const LOCK_KEY_SQL = "hashtextextended('simap.lottery:' || o.org_id::text, 0)";

/**
 * The per-org SiLoteri lock, held to the end of the transaction. "wait" blocks (the buy path); "try" returns false when
 * another transaction holds it.
 */
export async function lockLottery(c: Db, scope: OrgScope, mode: "wait" | "try"): Promise<boolean> {
  if (mode === "try") {
    const { rows } = await orgQuery<{ got: boolean }>(
      c,
      scope,
      `select pg_try_advisory_xact_lock(${LOCK_KEY_SQL}) as got
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
    );
    return rows[0]?.got === true;
  }
  await orgQuery(
    c,
    scope,
    `select pg_advisory_xact_lock(${LOCK_KEY_SQL})
     from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
  );
  return true;
}

type SettingsRow = {
  enabled: boolean;
  interval_minutes: number;
  schedule_anchor_at: Date | null;
  ticket_price: number;
  starting_jackpot: number;
  carried_jackpot: number;
  two_digit_prize: number;
};

type DueRow = {
  id: string;
  draw_no: number;
  carry_in: number;
  seed_added: number;
  number: number;
  revenue: number;
  match_rule: "exact" | "any_order";
  two_digit_prize: number;
};

/**
 * One member's whole prize for a draw from the settled ticket statuses: $3 = jackpot prize per ticket, $4 = the draw's
 * 2-digit prize. The ledger row and the notification use this same fragment, so they cannot diverge (bigint: an
 * out-of-range `::int` raises 22003 and rolls the transaction back, never clamps).
 */
const PRIZE_SQL = `(count(*) filter (where k.status = 'won')::bigint * $3::bigint
  + count(*) filter (where k.status = 'won_2')::bigint * $4::bigint)`;

/**
 * Settles every due draw in order and opens the next one when needed. The caller is in a transaction and holds the
 * lock (`lockLottery`). Idempotent: a draw settles once (status guard). Writes the prize rows, ticket statuses,
 * notifications, the carried jackpot, the next draw and one `lottery` signal in the same transaction.
 */
export async function settleLocked(c: Db, scope: OrgScope): Promise<{ changed: boolean }> {
  const t: Date = (
    await orgQuery<{ t: Date }>(
      c,
      scope,
      "select clock_timestamp() as t from (select $1::uuid as org_id) o where o.org_id = $1::uuid",
    )
  ).rows[0]!.t;
  const s = (
    await orgQuery<SettingsRow>(
      c,
      scope,
      `select enabled, coalesce(draw_interval_minutes, draw_interval_hours * 60)::int as interval_minutes,
         schedule_anchor_at, ticket_price, starting_jackpot, carried_jackpot, two_digit_prize
       from lottery_settings where org_id = $1 for update`,
    )
  ).rows[0];
  const settings: SettingsRow = s ?? {
    enabled: false,
    interval_minutes: 240,
    schedule_anchor_at: null,
    ticket_price: 10,
    starting_jackpot: 1000,
    carried_jackpot: 0,
    two_digit_prize: 100,
  };
  const pointsOn =
    (
      await orgQuery<{ enabled: boolean }>(
        c,
        scope,
        "select enabled from points_settings where org_id = $1",
      )
    ).rows[0]?.enabled === true;

  // The only query that reads `number` (GAM-07); never `salt`, never `select *`.
  const due = (
    await orgQuery<DueRow>(
      c,
      scope,
      `select d.id, d.draw_no, d.carry_in, d.seed_added, d.number,
         d.match_rule, d.two_digit_prize,
         (select coalesce(sum(k.price_paid), 0)::int from lottery_tickets k
           where k.org_id = d.org_id and k.draw_id = d.id and k.status = 'active') as revenue
       from lottery_draws d
       where d.org_id = $1 and d.status = 'open' and d.draw_at <= $2
       order by d.draw_no for update of d`,
      [t],
    )
  ).rows;

  // Jackpot and 2-digit ticket counts per due draw, before the chain: only jackpot tickets enter the jackpot maths.
  const jackpotCounts: number[] = [];
  const twoCounts: number[] = [];
  for (const d of due) {
    if (d.match_rule === "exact") {
      const { rows } = await orgQuery<{ n: number }>(
        c,
        scope,
        `select count(*)::int as n from lottery_tickets k
         where k.org_id = $1 and k.draw_id = $2 and k.status = 'active' and k.number = $3`,
        [d.id, d.number],
      );
      jackpotCounts.push(rows[0]!.n);
      twoCounts.push(0);
    } else {
      const t3 = digitSetMatches(d.number);
      const { rows } = await orgQuery<{ three: number; two: number }>(
        c,
        scope,
        `select count(*) filter (where m.n = 3)::int as three, count(*) filter (where m.n = 2)::int as two
         from lottery_tickets k
         join unnest($3::text[], $4::int[]) as m(set, n) on m.set = k.digit_set
         where k.org_id = $1 and k.draw_id = $2 and k.status = 'active'`,
        [d.id, t3.sets, t3.matches],
      );
      jackpotCounts.push(rows[0]!.three);
      twoCounts.push(d.two_digit_prize > 0 ? rows[0]!.two : 0);
    }
  }

  let changed = false;
  let carried = settings.carried_jackpot;
  let lastWon: boolean | null = null;
  const chain = settleChain(
    due.map((d, i) => ({
      id: d.id,
      carryIn: d.carry_in,
      seedAdded: d.seed_added,
      revenue: d.revenue,
      winners: jackpotCounts[i]!,
    })),
    settings.starting_jackpot,
  );

  for (const [i, r] of chain.draws.entries()) {
    const row = due[i]!;
    const twoPrize = row.match_rule === "any_order" ? row.two_digit_prize : 0;
    const done = await orgQuery(
      c,
      scope,
      `update lottery_draws set status = 'settled', jackpot = $3, winning_ticket_count = $4, prize_per_ticket = $5,
         remainder_out = $6, settled_at = $2, carry_in = $7, seed_added = $8,
         two_digit_ticket_count = $10::int, two_digit_total_paid = $10::int::bigint * two_digit_prize
       where org_id = $1 and id = $9 and status = 'open' returning id`,
      [
        t,
        r.jackpot,
        r.winners,
        r.prizePerTicket,
        r.remainder,
        r.carryIn,
        r.seedAdded,
        r.id,
        twoCounts[i]!,
      ],
    );
    if (done.rows.length === 0) continue;
    changed = true;
    carried = r.remainder;
    lastWon = r.winners > 0;
    if (row.match_rule === "exact") {
      await orgQuery(
        c,
        scope,
        `update lottery_tickets set status = case when number = $3 then 'won' else 'lost' end
         where org_id = $1 and draw_id = $2 and status = 'active'`,
        [r.id, row.number],
      );
    } else {
      // A digit set missing from the table gives a null count, the CHECK fails and the transaction rolls back.
      const t3 = digitSetMatches(row.number);
      await orgQuery(
        c,
        scope,
        `update lottery_tickets k set digits_matched = m.n,
           status = case when m.n = 3 then 'won' when m.n = 2 and $5::int > 0 then 'won_2' else 'lost' end
         from (select k2.id, (select u.n from unnest($3::text[], $4::int[]) as u(set, n)
                              where u.set = k2.digit_set) as n
               from lottery_tickets k2
               where k2.org_id = $1 and k2.draw_id = $2 and k2.status = 'active') m
         where k.org_id = $1 and k.id = m.id`,
        [r.id, t3.sets, t3.matches, twoPrize],
      );
    }
    // No `members.status` filter: a deactivated member's winning ticket is paid (OQ-274).
    await orgQuery(
      c,
      scope,
      `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor)
       select k.org_id, k.member_id, ${PRIZE_SQL}::int, 'lottery_prize', k.draw_id::text, null, 'system'
       from lottery_tickets k
       where k.org_id = $1 and k.draw_id = $2 and k.status in ('won', 'won_2')
       group by k.org_id, k.member_id, k.draw_id
       having ${PRIZE_SQL} > 0
       on conflict do nothing`,
      [r.id, r.prizePerTicket, twoPrize],
    );
    const holders = await orgQuery<{ member_id: string; two: number; amount: number }>(
      c,
      scope,
      `select k.member_id, (count(*) filter (where k.status = 'won_2'))::int as two, ${PRIZE_SQL}::int as amount
       from lottery_tickets k where k.org_id = $1 and k.draw_id = $2
       group by k.member_id`,
      [r.id, r.prizePerTicket, twoPrize],
    );
    const events: NotificationEvent[] = holders.rows.map((h) =>
      lotteryResult(h.member_id, r.id, {
        drawNo: row.draw_no,
        number: formatNumber(row.number),
        amount: h.amount,
        twoDigitCount: h.two,
        twoDigitAmount: h.two * twoPrize,
      }),
    );
    await writeNotifications(c, scope, SYSTEM_ACTOR_SUB, events, t);
  }

  if (changed) {
    await orgQuery(
      c,
      scope,
      `insert into lottery_settings (org_id, carried_jackpot)
       select o.org_id, $2 from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       on conflict (org_id) do update set carried_jackpot = excluded.carried_jackpot`,
      [carried],
    );
  }

  const open = (
    await orgQuery<{ id: string; sales_close_at: Date }>(
      c,
      scope,
      "select id, sales_close_at from lottery_draws where org_id = $1 and status = 'open' order by draw_no",
    )
  ).rows;
  if (changed && open[0]) {
    await orgQuery(
      c,
      scope,
      `update lottery_draws set carry_in = $2, seed_added = $3
       where org_id = $1 and id = $4 and status = 'open'`,
      [chain.next.carryIn, chain.next.seedAdded, open[0].id],
    );
  }

  if (settings.enabled && pointsOn && !open.some((o) => o.sales_close_at.getTime() > t.getTime())) {
    const facts = (
      await orgQuery<{ after: Date | null; max_no: number | null }>(
        c,
        scope,
        "select max(draw_at) as after, max(draw_no) as max_no from lottery_draws where org_id = $1",
      )
    ).rows[0]!;
    if (lastWon === null) {
      const last = await orgQuery<{ won: boolean }>(
        c,
        scope,
        `select winning_ticket_count > 0 as won from lottery_draws
         where org_id = $1 and status = 'settled' order by draw_no desc limit 1`,
      );
      lastWon = last.rows[0] ? last.rows[0].won : null;
    }
    const drawNo = (facts.max_no ?? 0) + 1;
    const drawAt = nextDrawAt({
      now: t,
      anchor: effectiveAnchor(settings.schedule_anchor_at, facts.after, t),
      intervalMinutes: settings.interval_minutes,
      after: facts.after,
    });
    const carry =
      open.length > 0
        ? { carryIn: 0, seedAdded: 0 }
        : openingCarry(
            { carried, last: lastWon === null ? "none" : lastWon ? "won" : "not_won" },
            settings.starting_jackpot,
          );
    const twoDigitPrize = checkOpenValues(settings.two_digit_prize);
    const secret = newDrawSecret(scope.orgId, drawNo);
    await orgQuery(
      c,
      scope,
      `insert into lottery_draws (org_id, draw_no, opened_at, sales_close_at, draw_at, ticket_price, seed_added,
         carry_in, commitment, number, salt, match_rule, two_digit_prize)
       select o.org_id, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'any_order', $12
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
      [
        drawNo,
        t,
        salesCloseAt(drawAt, settings.interval_minutes),
        drawAt,
        settings.ticket_price,
        carry.seedAdded,
        carry.carryIn,
        secret.commitment,
        secret.number,
        secret.salt,
        twoDigitPrize,
      ],
    );
    changed = true;
  }

  if (changed) {
    const kiosk = await findKiosk(c, scope);
    if (kiosk) await notifyRoom(c, scope, kiosk.roomId, "lottery");
  }
  return { changed };
}

/**
 * GAM-02 *Settlement without a scheduler*: settles what is due and opens the next draw. An unlocked read first, so a
 * request with nothing to do opens no transaction; otherwise a try-lock, and a busy lock answers `settling: true`.
 */
export async function settleDue(pool: Pool, scope: OrgScope): Promise<{ settling: boolean }> {
  const { rows } = await orgQuery<{ settle_due: boolean; open_due: boolean }>(
    pool,
    scope,
    `select
       exists(select 1 from lottery_draws d where d.org_id = o.org_id and d.status = 'open'
         and d.draw_at <= clock_timestamp()) as settle_due,
       (coalesce(ls.enabled, false) and coalesce(ps.enabled, false)
         and not exists(select 1 from lottery_draws d where d.org_id = o.org_id and d.status = 'open'
           and d.sales_close_at > clock_timestamp())) as open_due
     from (select $1::uuid as org_id) o
     left join lottery_settings ls on ls.org_id = o.org_id
     left join points_settings ps on ps.org_id = o.org_id
     where o.org_id = $1::uuid`,
  );
  if (!rows[0]?.settle_due && !rows[0]?.open_due) return { settling: false };
  return withTx(pool, async (c: TxClient) => {
    if (!(await lockLottery(c, scope, "try"))) return { settling: true };
    await settleLocked(c, scope);
    return { settling: false };
  });
}

/** Logs the SQLSTATE only: a pg check error's `detail` holds the failing row, number and salt included (R3). */
export function logSettleFailure(err: unknown): void {
  const code = (err as { code?: unknown } | null)?.code;
  console.error(
    JSON.stringify({
      event: "lottery_settle_failed",
      code: typeof code === "string" ? code : "error",
    }),
  );
}

/** Fire-and-forget settle for reads that must not wait for it; never throws, never rejects. */
export function settleDueQuietly(pool: Pool, scope: OrgScope): void {
  try {
    settleDue(pool, scope).catch(logSettleFailure);
  } catch (err) {
    logSettleFailure(err);
  }
}
