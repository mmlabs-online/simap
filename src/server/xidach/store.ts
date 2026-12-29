import "server-only";
import { XIDACH_TABLE_KEYS } from "@/lib/sprites/xidach";
import type { Card, Result } from "@/lib/xidach/rules";
import {
  roundViewFor,
  type RoundRecord,
  type RoundView,
  type XidachStatus,
} from "@/lib/xidach/view";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import type { Kiosk } from "@/server/lottery/kiosk";
import { findRoomFixture } from "@/server/pet-battle/arena";
import { insertLedgerRow } from "@/server/points/ledger";
import { readPointsSettings } from "@/server/points/settings";
import { notifyRoom } from "@/server/realtime/notify";
import { readXidachEnabled } from "./settings";
import { XidachFault } from "./tx";

/*
 * Xì dách rows. No query here selects `deck` (only `play.ts` does) and none uses `select *` (GAM-17). `cards` and
 * `banker_cards` are selected for the view only, and only when the viewer may see them.
 */

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type RoundRow = {
  id: string;
  room_id: string;
  banker_id: string;
  min_bet: number;
  max_bet: number;
  bank: number;
  bet_total: number;
  status: XidachStatus;
  deadline_at: Date | null;
  dealt_at: Date | null;
  ended_at: Date | null;
};

const ROUND_COLUMNS =
  "id, room_id, banker_id, min_bet, max_bet, bank, bet_total, status, deadline_at, dealt_at, ended_at";

export async function readRound(c: Db, scope: OrgScope, id: string): Promise<RoundRow | null> {
  const { rows } = await orgQuery<RoundRow>(
    c,
    scope,
    `select ${ROUND_COLUMNS} from xidach_rounds where org_id = $1 and id = $2`,
    [id],
  );
  return rows[0] ?? null;
}

/** The round row locked to the end of the transaction; "skip" returns null when another transaction holds it. */
export async function lockRound(
  c: Db,
  scope: OrgScope,
  id: string,
  mode: "wait" | "skip" = "wait",
): Promise<RoundRow | null> {
  const { rows } = await orgQuery<RoundRow>(
    c,
    scope,
    `select ${ROUND_COLUMNS} from xidach_rounds where org_id = $1 and id = $2
     for update${mode === "skip" ? " skip locked" : ""}`,
    [id],
  );
  return rows[0] ?? null;
}

export type GateRefusal = {
  ok: false;
  status: 409;
  code: "points_off" | "xidach_off" | "event_running" | "no_table";
};

/**
 * May a round be opened or bet on in this room: cookies on, the game on, no event ranking, a table in an enabled room.
 * One function for open, bet, the resolver and the room read, so they cannot disagree. `available` is
 * `XIDACH_AVAILABLE` for open and bet; the resolver and the reads pass true, as they must not depend on it.
 */
export async function roundGate(
  c: Db,
  scope: OrgScope,
  roomId: string,
  available: boolean,
): Promise<{ ok: true; table: Kiosk } | GateRefusal> {
  const points = await readPointsSettings(c, scope);
  if (!points.enabled) return { ok: false, status: 409, code: "points_off" };
  if (!available || !(await readXidachEnabled(c, scope)))
    return { ok: false, status: 409, code: "xidach_off" };
  if (points.eventRankingOn) return { ok: false, status: 409, code: "event_running" };
  const table = await findRoomFixture(c, scope, roomId, XIDACH_TABLE_KEYS);
  if (!table || table.roomDisabled) return { ok: false, status: 409, code: "no_table" };
  return { ok: true, table };
}

/**
 * One round as `viewerId` may see it, or null. Call in a transaction that locks the round or reads one snapshot. An
 * unlocked re-send answer is safe too: "finished" comes from the round row read first, so it can only show too little.
 */
export async function readRoundView(
  c: Db,
  scope: OrgScope,
  id: string,
  viewerId: string | null,
  now: Date,
  canBet = false,
): Promise<RoundView | null> {
  const m = await readRound(c, scope, id);
  if (!m) return null;
  const finished = m.status === "finished";
  const { rows: banker } = await orgQuery<{
    name: string | null;
    card_count: number;
    cards: Card[] | null;
  }>(
    c,
    scope,
    `select p.display_name as name, cardinality(r.banker_cards) as card_count,
       case when $3::boolean or r.banker_id = $4::uuid then r.banker_cards end as cards
     from xidach_rounds r
       join members p on p.org_id = r.org_id and p.id = r.banker_id
     where r.org_id = $1 and r.id = $2`,
    [id, finished, viewerId],
  );
  const { rows: hands } = await orgQuery<{
    member_id: string;
    name: string | null;
    seat: number;
    bet: number;
    card_count: number;
    cards: Card[] | null;
    ended: boolean | null;
    result: Result | null;
    amount: number | null;
  }>(
    c,
    scope,
    `select h.member_id, p.display_name as name, h.seat, h.bet, cardinality(h.cards) as card_count,
       case when $3::boolean or h.member_id = $4::uuid then h.cards end as cards,
       case when h.member_id = $4::uuid then h.ended end as ended,
       case when $3::boolean then h.result end as result,
       case when $3::boolean then h.amount end as amount
     from xidach_hands h
       join members p on p.org_id = h.org_id and p.id = h.member_id
     where h.org_id = $1 and h.round_id = $2 order by h.seat`,
    [id, finished, viewerId],
  );
  const record: RoundRecord = {
    id: m.id,
    roomId: m.room_id,
    status: m.status,
    minBet: m.min_bet,
    maxBet: m.max_bet,
    bank: m.bank,
    betTotal: m.bet_total,
    deadlineAt: m.deadline_at?.getTime() ?? null,
    endedAt: m.ended_at?.getTime() ?? null,
    banker: {
      memberId: m.banker_id,
      name: banker[0]?.name ?? "",
      cardCount: banker[0]?.card_count ?? 0,
      cards: banker[0]?.cards ?? null,
    },
    hands: hands.map((h) => ({
      memberId: h.member_id,
      name: h.name ?? "",
      seat: h.seat,
      bet: h.bet,
      cardCount: h.card_count,
      cards: h.cards,
      ended: h.ended,
      result: h.result,
      amount: h.amount,
    })),
  };
  return roundViewFor(viewerId, record, now.getTime(), canBet);
}

/**
 * The only way a round is cancelled: a `betting` round without a bet ends and its bank returns, with the signal, in the
 * caller's transaction. The caller holds the round lock. Throws when either write does nothing, so both roll back.
 */
export async function closeEmptyRound(
  c: Db,
  scope: OrgScope,
  m: RoundRow,
  endedAt: Date,
  actor: string,
): Promise<void> {
  const done = await orgQuery(
    c,
    scope,
    `update xidach_rounds set status = 'cancelled', ended_at = $3, deadline_at = null
     where org_id = $1 and id = $2 and status = 'betting' and bet_total = 0 returning id`,
    [m.id, endedAt],
  );
  if (done.rows.length === 0)
    throw new XidachFault("round_write", "xidach: round cannot be cancelled");
  const row = await insertLedgerRow(c, scope, {
    memberId: m.banker_id,
    amount: m.bank,
    source: "xidach_return",
    ref: m.id,
    reason: null,
    actor,
  });
  if (!row.inserted) throw new XidachFault("ledger_conflict", "xidach: ledger insert conflict");
  await notifyRoom(c, scope, m.room_id, "xidach");
}
