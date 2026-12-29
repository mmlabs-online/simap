import "server-only";
import type { Tier } from "@/lib/auth/tier";
import { dealTable, drawFor, standFor, type Table, type Who } from "@/lib/xidach/phases";
import { allowedActions } from "@/lib/xidach/rules";
import type { DrawInput } from "@/lib/validate/xidach";
import type { TxClient, TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { dbNow, ownMemberId } from "@/server/pet-battle/store";
import { loadTable, overdue, saveTable } from "./play";
import {
  answer,
  GONE,
  NOT_ALLOWED,
  NOT_FOUND,
  withShortLocks,
  type XidachRefusal,
  type XidachResult,
} from "./rounds";
import { shuffledDeck } from "./shuffle";
import { closeEmptyRound, lockRound, readRound, type RoundRow } from "./store";
import { logXidachFailure, XidachFault } from "./tx";

/*
 * GAM-15: deal, draw and stand. No switch, cookie, check-in or `XIDACH_AVAILABLE` gate: a round with a bet always
 * finishes. Under the round lock, what is overdue is resolved first, in the same transaction, then the action is judged
 * on the result. A refusal returns normally, so it keeps that step. The server takes banker or player from the caller.
 */

type Caller = { sub: string; access: "member" | "super_admin"; tier: Tier };

const NO_BETS = { ok: false, status: 409, code: "no_bets" } as const;
const NOT_TURN = { ok: false, status: 409, code: "not_your_turn" } as const;
const HAND_ENDED = { ok: false, status: 409, code: "hand_ended" } as const;
const CANNOT_DRAW = { ok: false, status: 422, code: "cannot_draw" } as const;
const UNDER_16 = { ok: false, status: 422, code: "under_16" } as const;

/** What an action does to a resolved table: the table to save and, when refused, why. */
type Judged = { table: Table; refusal?: XidachRefusal };

type Turn = {
  c: TxClient;
  scope: OrgScope;
  m: RoundRow;
  now: Date;
  memberId: string;
};

/**
 * The shared part of the three actions. `may` is checked on an unlocked read (the banker and the hands of a round never
 * leave it), so a stranger is refused without waiting for the round.
 */
async function act(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  id: string,
  may: "banker" | "participant",
  body: (turn: Turn) => Promise<XidachRefusal | null>,
): Promise<XidachResult> {
  if (caller.access === "super_admin") return NOT_ALLOWED;
  return withShortLocks(pool, async (c): Promise<XidachResult> => {
    const peek = await readRound(c, scope, id);
    if (!peek) return NOT_FOUND;
    const memberId = await ownMemberId(c, scope, caller);
    if (!memberId) return NOT_ALLOWED;
    if (memberId !== peek.banker_id) {
      if (may === "banker") return NOT_ALLOWED;
      const { rows } = await orgQuery(
        c,
        scope,
        "select 1 from xidach_hands where org_id = $1 and round_id = $2 and member_id = $3",
        [id, memberId],
      );
      if (rows.length === 0) return NOT_ALLOWED;
    }
    const m = await lockRound(c, scope, id);
    if (!m) return NOT_FOUND;
    const now = await dbNow(c, scope);
    if (m.status === "cancelled") return GONE;
    // Overdue without a bet: resolving it is cancelling it.
    if (m.status === "betting" && m.bet_total === 0 && now.getTime() >= m.deadline_at!.getTime()) {
      await closeEmptyRound(c, scope, m, m.deadline_at!, "system");
      return GONE;
    }
    const refusal = await body({ c, scope, m, now, memberId });
    return refusal ?? answer(c, scope, m.id, memberId, 200, now);
  }).catch((err: unknown) => {
    // The request's own log line has no round id.
    if (err instanceof XidachFault) logXidachFailure(err, id);
    throw err;
  });
}

/** Loads the table, resolves what is overdue, judges and saves once. */
async function onTable(
  { c, scope, m, now }: Turn,
  judge: (table: Table, seatOf: (memberId: string) => number | undefined) => Judged,
): Promise<XidachRefusal | null> {
  const loaded = await loadTable(c, scope, m);
  const seatOf = (memberId: string) =>
    [...loaded.hands].find(([, h]) => h.memberId === memberId)?.[0];
  const { table, refusal } = judge(overdue(loaded.table, now), seatOf);
  await saveTable(c, scope, m, loaded, table);
  return refusal ?? null;
}

/** The banker deals once there is a bet; a round already dealt answers as it is. */
export async function dealRound(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  id: string,
): Promise<XidachResult> {
  return act(pool, scope, caller, id, "banker", async (turn) => {
    const { m, now } = turn;
    if (m.status === "betting" && m.bet_total === 0) return NO_BETS;
    return onTable(turn, (t) => ({
      table: t.status === "betting" ? dealTable(t, shuffledDeck(), now.getTime()) : t,
    }));
  });
}

type Actor = { who: Who; cards: Table["bankerCards"]; ended: boolean };

const actor = (t: Table, seat: number | undefined): Actor => {
  if (seat === undefined) return { who: "banker", cards: t.bankerCards, ended: false };
  const hand = t.hands.find((h) => h.seat === seat)!;
  return { who: seat, cards: hand.cards, ended: hand.ended };
};

/**
 * One more card. `cardCount` is what the caller's hand holds now (D168): any other number answers with the round and
 * draws nothing.
 */
export async function drawRound(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  id: string,
  input: DrawInput,
): Promise<XidachResult> {
  return act(pool, scope, caller, id, "participant", async (turn) => {
    // A round without a bet has no players: this is the banker, before the deal.
    if (turn.m.status === "betting" && turn.m.bet_total === 0) return NOT_TURN;
    return onTable(turn, (table, seatOf) => {
      if (table.status === "betting") return { table, refusal: NOT_TURN };
      const me = actor(table, seatOf(turn.memberId));
      if (me.cards.length !== input.cardCount) return { table };
      if (table.status === "finished") return { table, refusal: GONE };
      if (me.who === "banker" && table.status === "players") return { table, refusal: NOT_TURN };
      if (me.ended) return { table, refusal: HAND_ENDED };
      if (!allowedActions(me.cards).draw) return { table, refusal: CANNOT_DRAW };
      return { table: drawFor(table, me.who) };
    });
  });
}

/** Ends the caller's hand; an ended hand or a finished round answers as it is. */
export async function standRound(
  pool: TxPool,
  scope: OrgScope,
  caller: Caller,
  id: string,
): Promise<XidachResult> {
  return act(pool, scope, caller, id, "participant", async (turn) => {
    if (turn.m.status === "betting" && turn.m.bet_total === 0) return NOT_TURN;
    return onTable(turn, (table, seatOf) => {
      if (table.status === "betting") return { table, refusal: NOT_TURN };
      if (table.status === "finished") return { table };
      const me = actor(table, seatOf(turn.memberId));
      if (me.who === "banker" && table.status === "players") return { table, refusal: NOT_TURN };
      if (me.ended) return { table };
      if (!allowedActions(me.cards).stand) return { table, refusal: UNDER_16 };
      return { table: standFor(table, me.who, turn.now.getTime()) };
    });
  });
}
