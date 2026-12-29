import "server-only";
import type { Tier } from "@/lib/auth/tier";
import {
  BETTING_MS,
  betRefusal,
  EMPTY_ROUNDS,
  emptyRoundsWaitS,
  openRefusal,
  REVEAL_MS,
} from "@/lib/xidach/round";
import { HOLD_MULTIPLIER, MAX_PLAYERS } from "@/lib/xidach/rules";
import { XIDACH_AVAILABLE } from "@/lib/xidach/settings";
import type { RoundView, XidachAnswer } from "@/lib/xidach/view";
import type { OpenRoundInput, PlaceBetInput } from "@/lib/validate/xidach";
import { dealTable } from "@/lib/xidach/phases";
import type { TxClient, TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { checkKioskReach, type ReachResult } from "@/server/lottery/near";
import {
  dbNow,
  MEMBER_COLUMNS,
  notActive,
  ownMemberId,
  type MemberRow,
} from "@/server/pet-battle/store";
import { readMemberBalance } from "@/server/points/balance";
import { lockEventHoldShared } from "@/server/points/event-hold";
import { insertLedgerRow } from "@/server/points/ledger";
import { notifyRoom } from "@/server/realtime/notify";
import { getPositions, type Positions } from "@/server/realtime/positions";
import { findVisibleRoom } from "@/server/rooms/visibility";
import { loadTable, saveTable } from "./play";
import { shuffledDeck } from "./shuffle";
import {
  closeEmptyRound,
  lockRound,
  readRound,
  readRoundView,
  roundGate,
  type GateRefusal,
} from "./store";
import { isLockTimeout, setLockTimeout, withXidachTx, xidachConflict } from "./tx";

/*
 * GAM-15: opening a round, betting and cancelling. Locks, in this order only:
 *   open:   the event hold key shared, then the own member row `for no key update`, then the insert.
 *   bet:    the own member row `for no key update`, then the round row `for update`.
 *   cancel: the round row only (an empty round in the resolver too). The ledger foreign key takes `for key share` on
 *           the banker, which fits beside the lock a spend holds.
 *   deal, draw, stand and the resolver of a round with a bet: the round row, then the banker and the players
 *           `for key share` in id order, before a deal's shuffle and at the reveal. A sixth bet: own member, round,
 *           then the same.
 * Bet, deal, draw and stand give up on a lock after 1 s with 503 `unavailable`, as the resolver gives up and logs.
 * The member lock is the one every spend holds, so no balance can be overspent.
 * A refusal returns normally, so it commits; only an unexpected error rolls back.
 */

type Caller = { sub: string; access: "member" | "super_admin"; tier: Tier };

export type XidachRefusal =
  | { ok: false; status: 404; code: "not_found" }
  | GateRefusal
  | Exclude<ReachResult, { ok: true }>
  | {
      ok: false;
      status: 409;
      code:
        | "already_playing"
        | "table_busy"
        | "round_gone"
        | "round_started"
        | "table_full"
        | "round_has_bets"
        | "no_bets"
        | "not_your_turn"
        | "hand_ended";
    }
  | {
      ok: false;
      status: 422;
      code:
        | "not_allowed"
        | "invalid_range"
        | "bank_too_small"
        | "bet_out_of_range"
        | "not_enough_points"
        | "cannot_draw"
        | "under_16";
    }
  | { ok: false; status: 422; code: "bank_limit"; cap: number }
  | { ok: false; status: 429; code: "too_many_rounds"; retryAfterS: number }
  | { ok: false; status: 503; code: "unavailable" };

export type XidachResult = { ok: true; status: 200 | 201; value: XidachAnswer } | XidachRefusal;

export const NOT_ALLOWED = { ok: false, status: 422, code: "not_allowed" } as const;
export const NOT_FOUND = { ok: false, status: 404, code: "not_found" } as const;
const PLAYING = { ok: false, status: 409, code: "already_playing" } as const;
const BUSY = { ok: false, status: 409, code: "table_busy" } as const;
export const GONE = { ok: false, status: 409, code: "round_gone" } as const;
const STARTED = { ok: false, status: 409, code: "round_started" } as const;
const SHORT = { ok: false, status: 422, code: "not_enough_points" } as const;

/** The round as `viewerId` may see it, read in the caller's transaction. */
export async function answer(
  c: TxClient,
  scope: OrgScope,
  roundId: string,
  viewerId: string,
  status: 200 | 201,
  now?: Date,
): Promise<XidachResult> {
  const at = now ?? (await dbNow(c, scope));
  const round = (await readRoundView(c, scope, roundId, viewerId, at)) as RoundView;
  return { ok: true, status, value: { serverNow: at.toISOString(), round } };
}

/** The caller's member row, locked as every spend locks it; null when there is none or it is not active. */
async function lockOwnMember(c: TxClient, scope: OrgScope, sub: string): Promise<MemberRow | null> {
  const { rows } = await orgQuery<MemberRow>(
    c,
    scope,
    `select ${MEMBER_COLUMNS} from members where org_id = $1 and sub = $2 for no key update`,
    [sub],
  );
  return rows[0] && !notActive(rows[0]) ? rows[0] : null;
}

async function playing(c: TxClient, scope: OrgScope, memberId: string): Promise<boolean> {
  const { rows } = await orgQuery(
    c,
    scope,
    "select 1 from xidach_participants where org_id = $1 and member_id = $2",
    [memberId],
  );
  return rows.length > 0;
}

async function openReplay(
  c: TxClient,
  scope: OrgScope,
  memberId: string,
  requestId: string,
): Promise<XidachResult | null> {
  const { rows } = await orgQuery<{ id: string }>(
    c,
    scope,
    "select id from xidach_rounds where org_id = $1 and banker_id = $2 and request_id = $3",
    [memberId, requestId],
  );
  return rows[0] ? answer(c, scope, rows[0].id, memberId, 200) : null;
}

/** GAM-15 *Open*: the caller becomes the banker and the bank is held at once. No route passes `available`. */
export async function openRound(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  input: OpenRoundInput,
  deps: Positions = getPositions(),
  available: boolean = XIDACH_AVAILABLE,
): Promise<XidachResult> {
  if (caller.access === "super_admin") return NOT_ALLOWED;
  const invalid = openRefusal(input);
  if (invalid) return { ok: false, status: 422, code: invalid };
  try {
    return await withXidachTx(pool, async (c): Promise<XidachResult> => {
      await lockEventHoldShared(c, scope);
      const me = await lockOwnMember(c, scope, caller.sub);
      if (!me) return NOT_ALLOWED;
      const replay = await openReplay(c, scope, me.id, input.requestId);
      if (replay) return replay;

      if (!(await findVisibleRoom(c, scope, caller.tier, input.roomId))) return NOT_FOUND;
      const gate = await roundGate(c, scope, input.roomId, available);
      if (!gate.ok) return gate;
      const now = await dbNow(c, scope);
      const reach = await checkKioskReach(
        c,
        scope,
        me.sub,
        caller.tier,
        me.id,
        gate.table,
        now,
        deps,
      );
      if (!reach.ok) return reach;
      if (await playing(c, scope, me.id)) return PLAYING;
      const { rows: busy } = await orgQuery(
        c,
        scope,
        `select 1 from xidach_rounds where org_id = $1 and room_id = $2
           and (status in ('betting', 'players', 'banker') or (status = 'finished' and ended_at > $3))
         limit 1`,
        [input.roomId, new Date(now.getTime() - REVEAL_MS)],
      );
      if (busy.length > 0) return BUSY;
      if ((await readMemberBalance(c, scope, me.id)).spend < input.bank) return SHORT;
      // Last, so a member first hears of a reason they can act on.
      const { rows: recent } = await orgQuery<{ opened_at: Date }>(
        c,
        scope,
        `select opened_at from xidach_rounds
         where org_id = $1 and banker_id = $2 and opened_at > $3 and bet_total = 0
         order by opened_at desc limit ${EMPTY_ROUNDS.max}`,
        [me.id, new Date(now.getTime() - EMPTY_ROUNDS.windowMs)],
      );
      const retryAfterS = emptyRoundsWaitS(
        recent.map((r) => r.opened_at),
        now.getTime(),
      );
      if (retryAfterS !== null)
        return { ok: false, status: 429, code: "too_many_rounds", retryAfterS };

      const { rows: made } = await orgQuery<{ id: string }>(
        c,
        scope,
        `insert into xidach_rounds (org_id, room_id, banker_id, min_bet, max_bet, bank, request_id, opened_at,
           deadline_at)
         select o.org_id, $2::uuid, $3::uuid, $4::int, $5::int, $6::int, $7::uuid, $8::timestamptz, $9::timestamptz
         from (select $1::uuid as org_id) o where o.org_id = $1::uuid
         returning id`,
        [
          input.roomId,
          me.id,
          input.minBet,
          input.maxBet,
          input.bank,
          input.requestId,
          now,
          new Date(now.getTime() + BETTING_MS),
        ],
      );
      const id = made[0]!.id;
      const held = await insertLedgerRow(c, scope, {
        memberId: me.id,
        amount: -input.bank,
        source: "xidach_hold",
        ref: id,
        reason: null,
        actor: me.sub,
      });
      if (!held.inserted) throw new Error("xidach: ledger insert conflict");
      await notifyRoom(c, scope, input.roomId, "xidach");
      return answer(c, scope, id, me.id, 201, now);
    });
  } catch (err) {
    const conflict = xidachConflict(err);
    if (conflict === "table_busy") return BUSY;
    if (conflict === "already_playing") return PLAYING;
    if (conflict === "invalid_range" || conflict === "bank_too_small")
      return { ok: false, status: 422, code: conflict };
    if (conflict === "replay") {
      const again = await withXidachTx(pool, async (c) => {
        const memberId = await ownMemberId(c, scope, caller);
        return memberId ? openReplay(c, scope, memberId, input.requestId) : null;
      });
      if (again) return again;
    }
    throw err;
  }
}

/** GAM-15 *Bet*: one bet per player, 2 x the bet held. No route passes `available`. */
export async function placeBet(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  id: string,
  input: PlaceBetInput,
  deps: Positions = getPositions(),
  available: boolean = XIDACH_AVAILABLE,
): Promise<XidachResult> {
  if (caller.access === "super_admin") return NOT_ALLOWED;
  const run = () => withShortLocks(pool, (c) => bet(c, scope, caller, id, input, deps, available));
  try {
    return await run();
  } catch (err) {
    // A backstop fired: run once more, so the service itself finds the reason (or the first result).
    if (xidachConflict(err) !== null) return run();
    throw err;
  }
}

/**
 * A player's write gives up on a lock after 1 s, so held rows cannot drain the pool. Nothing is kept: 503
 * `unavailable`, and the caller sends it again (bet and draw are safe to repeat, deal and stand too).
 */
export async function withShortLocks(
  pool: TxPool,
  fn: (c: TxClient) => Promise<XidachResult>,
): Promise<XidachResult> {
  try {
    return await withXidachTx(pool, async (c) => {
      await setLockTimeout(c);
      return fn(c);
    });
  } catch (err) {
    if (isLockTimeout(err)) return { ok: false, status: 503, code: "unavailable" };
    throw err;
  }
}

async function bet(
  c: TxClient,
  scope: OrgScope,
  caller: Caller,
  id: string,
  input: PlaceBetInput,
  deps: Positions,
  available: boolean,
): Promise<XidachResult> {
  const me = await lockOwnMember(c, scope, caller.sub);
  if (!me) return NOT_ALLOWED;
  const { rows: prior } = await orgQuery<{ round_id: string }>(
    c,
    scope,
    "select round_id from xidach_hands where org_id = $1 and member_id = $2 and request_id = $3",
    [me.id, input.requestId],
  );
  if (prior[0]) return prior[0].round_id === id ? answer(c, scope, id, me.id, 200) : NOT_ALLOWED;

  // Unlocked: the room of a round never changes (trigger).
  const peek = await readRound(c, scope, id);
  if (!peek || !(await findVisibleRoom(c, scope, caller.tier, peek.room_id))) return NOT_FOUND;
  const m = await lockRound(c, scope, id);
  if (!m) return NOT_FOUND;
  const now = await dbNow(c, scope);
  if (m.status === "cancelled" || m.status === "finished") return GONE;
  if (m.status !== "betting") return STARTED;
  // Overdue: refused without a write; the resolver ends it.
  if (now.getTime() >= m.deadline_at!.getTime()) return m.bet_total > 0 ? STARTED : GONE;

  const gate = await roundGate(c, scope, m.room_id, available);
  if (!gate.ok) return gate;
  const reach = await checkKioskReach(c, scope, me.sub, caller.tier, me.id, gate.table, now, deps);
  if (!reach.ok) return reach;
  if (await playing(c, scope, me.id)) return PLAYING;
  const { rows: hands } = await orgQuery<{ n: number }>(
    c,
    scope,
    "select count(*)::int as n from xidach_hands where org_id = $1 and round_id = $2",
    [m.id],
  );
  const taken = hands[0]!.n;
  if (taken >= MAX_PLAYERS) return { ok: false, status: 409, code: "table_full" };
  const refusal = betRefusal(
    { minBet: m.min_bet, maxBet: m.max_bet, bank: m.bank, betTotal: m.bet_total },
    input.bet,
  );
  if (refusal) return { ok: false, status: 422, ...refusal };
  const hold = HOLD_MULTIPLIER * input.bet;
  if ((await readMemberBalance(c, scope, me.id)).spend < hold) return SHORT;

  // Hands are never deleted, so the next seat is free under the round lock.
  const { rows: made } = await orgQuery<{ id: string }>(
    c,
    scope,
    `insert into xidach_hands (org_id, round_id, member_id, seat, bet, request_id)
     select o.org_id, $2::uuid, $3::uuid, $4::smallint, $5::int, $6::uuid
     from (select $1::uuid as org_id) o where o.org_id = $1::uuid
     returning id`,
    [m.id, me.id, taken + 1, input.bet, input.requestId],
  );
  const held = await insertLedgerRow(c, scope, {
    memberId: me.id,
    amount: -hold,
    source: "xidach_hold",
    ref: made[0]!.id,
    reason: null,
    actor: me.sub,
  });
  if (!held.inserted) throw new Error("xidach: ledger insert conflict");
  // The sixth bet deals in the same transaction; saving the deal sends the one signal.
  if (taken + 1 === MAX_PLAYERS) {
    const full = (await readRound(c, scope, m.id))!;
    const loaded = await loadTable(c, scope, full);
    await saveTable(c, scope, full, loaded, dealTable(loaded.table, shuffledDeck(), now.getTime()));
  } else {
    await notifyRoom(c, scope, m.room_id, "xidach");
  }
  return answer(c, scope, m.id, me.id, 201, now);
}

/** GAM-15 *Start*: the banker withdraws a round before the first bet. No switch, cookie or check-in gate. */
export async function cancelRound(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  id: string,
): Promise<XidachResult> {
  if (caller.access === "super_admin") return NOT_ALLOWED;
  return withXidachTx(pool, async (c): Promise<XidachResult> => {
    // Unlocked: the banker never changes (trigger), so a stranger is refused without waiting for the round.
    const peek = await readRound(c, scope, id);
    if (!peek) return NOT_FOUND;
    const memberId = await ownMemberId(c, scope, caller);
    if (memberId !== peek.banker_id) return NOT_ALLOWED;
    const m = await lockRound(c, scope, id);
    if (!m) return NOT_FOUND;
    const now = await dbNow(c, scope);
    if (m.status !== "cancelled") {
      if (m.bet_total > 0) return { ok: false, status: 409, code: "round_has_bets" };
      const lapsed = now.getTime() >= m.deadline_at!.getTime();
      await closeEmptyRound(c, scope, m, lapsed ? m.deadline_at! : now, caller.sub);
    }
    return answer(c, scope, m.id, memberId, 200, now);
  });
}
