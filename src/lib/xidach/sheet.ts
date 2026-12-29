/**
 * The xì dách sheet's decisions (GAM-16): which sheet shows, which table button, why a form is refused, how two answers
 * about a round combine and when to read again. Pure code; the server decides every rule again.
 */
import { parseStake } from "@/lib/pet-battle/sheet";
import { BANKER_MS, MAX_BANK, REVEAL_MS } from "./round";
import {
  allowedActions,
  evaluateHand,
  HOLD_MULTIPLIER,
  MAX_PLAYERS,
  type AllowedActions,
  type Card,
} from "./rules";
import type { MyXidachState, RoomXidachState, RoundView, XidachStatus } from "./view";

/** What the member asked to see. */
export type SheetIntent =
  | { kind: "open"; roomId: string }
  | { kind: "bet"; roomId: string; roundId: string }
  | { kind: "round"; roundId: string };

export type EndedReason = "cancelled" | "started" | "gone";

export type Sheet =
  | { kind: "closed" }
  | { kind: "loading" }
  | { kind: "open"; me: MyXidachState }
  | { kind: "bet"; me: MyXidachState; round: RoundView }
  | { kind: "waiting" | "play" | "result"; round: RoundView }
  | { kind: "ended"; reason: EndedReason };

export const isLiveRound = (status: XidachStatus): boolean =>
  status === "betting" || status === "players" || status === "banker";

/** A 503 with `Retry-After` from a bet, deal, draw or stand: nothing was written and the same request may go again. */
export const isBusyAnswer = (f: {
  code: string;
  status: number | null;
  retryAfterS?: number;
}): boolean => f.status === 503 && f.code === "unavailable" && f.retryAfterS !== undefined;

function roundSheet(round: RoundView): Sheet {
  if (round.status === "betting") return { kind: "waiting", round };
  if (round.status === "finished") return { kind: "result", round };
  if (round.status === "cancelled") return { kind: "ended", reason: "cancelled" };
  return { kind: "play", round };
}

/** The sheet follows the server's round, not the button that opened it. */
export function sheetFor(i: {
  intent: SheetIntent | null;
  me: MyXidachState | null;
  /** The member's own round as last read or answered. */
  followed: RoundView | null;
  /** The room read of the intent's room; null while unknown. */
  room: RoomXidachState | null;
}): Sheet {
  const { intent, me, followed, room } = i;
  if (!intent) return { kind: "closed" };
  if (intent.kind === "round") {
    return followed?.id === intent.roundId ? roundSheet(followed) : { kind: "loading" };
  }
  // In a round of that room already, or the one the bet was for: show it.
  if (followed && followed.roomId === intent.roomId) {
    const wanted = intent.kind === "bet" && followed.id === intent.roundId;
    if (wanted || isLiveRound(followed.status)) return roundSheet(followed);
  }
  if (intent.kind === "open") return me ? { kind: "open", me } : { kind: "loading" };
  if (!room) return { kind: "loading" };
  const round = room.round;
  if (!round || round.id !== intent.roundId) return { kind: "ended", reason: "gone" };
  // The room read can show the own bet before the own read does.
  if (round.you !== "spectator") return { kind: "loading" };
  if (round.status === "cancelled") return { kind: "ended", reason: "cancelled" };
  if (round.status !== "betting") return { kind: "ended", reason: "started" };
  return me ? { kind: "bet", me, round } : { kind: "loading" };
}

/** The button on the table of the member's own screen; null = none. The way back to an own round is the chip. */
export function tableButton(i: {
  near: boolean;
  /** A D86 account cannot play. */
  superAdmin: boolean;
  /** The member is in a live round anywhere. */
  ownLive: boolean;
  room: RoomXidachState | null;
}): "open" | "join" | null {
  const { near, superAdmin, ownLive, room } = i;
  if (superAdmin || !near || ownLive || !room || !room.hasTable || !room.enabled) return null;
  const r = room.round;
  if (!r) return "open";
  // An absent `betCap` still offers it: the server may have an older position (D260).
  return r.status === "betting" &&
    r.you === "spectator" &&
    r.players.length < MAX_PLAYERS &&
    r.betCap !== 0
    ? "join"
    : null;
}

export type OpenFields = { minBet: string; maxBet: string; bank: string };

const DEFAULTS = { minBet: 1, maxBet: 10, bank: 60 } as const;

/** 1, 10 and 60; a smaller balance lowers the bank and keeps the highest bet at most half of it. */
export function openDefaults(balance: number | null): OpenFields {
  const { minBet } = DEFAULTS;
  let { maxBet, bank }: { maxBet: number; bank: number } = DEFAULTS;
  if (balance !== null && balance < bank) {
    bank = balance;
    maxBet = Math.max(1, Math.min(maxBet, Math.floor(balance / HOLD_MULTIPLIER)));
  }
  return { minBet: String(minBet), maxBet: String(maxBet), bank: String(bank) };
}

export type OpenIssue = { field: keyof OpenFields } & (
  | { code: "invalid" | "below_lowest" | "bank_too_big" }
  | { code: "bank_too_small" | "not_enough_points"; amount: number }
);

/** Why the open form cannot be sent, naming the field; null = it can. */
export function openIssue(i: OpenFields & { balance: number | null }): OpenIssue | null {
  const minBet = parseStake(i.minBet);
  const maxBet = parseStake(i.maxBet);
  const bank = parseStake(i.bank);
  if (minBet === null) return { field: "minBet", code: "invalid" };
  if (maxBet === null) return { field: "maxBet", code: "invalid" };
  if (bank === null) {
    // The prefill of an empty balance: say why, not that it is no number.
    return i.balance === 0 && i.bank.trim() === "0"
      ? { field: "bank", code: "not_enough_points", amount: 0 }
      : { field: "bank", code: "invalid" };
  }
  if (maxBet < minBet) return { field: "maxBet", code: "below_lowest" };
  if (bank > MAX_BANK) return { field: "bank", code: "bank_too_big" };
  const least = HOLD_MULTIPLIER * maxBet;
  if (bank < least) return { field: "bank", code: "bank_too_small", amount: least };
  if (i.balance !== null && bank > i.balance)
    return { field: "bank", code: "not_enough_points", amount: i.balance };
  return null;
}

export type BetIssue =
  | { code: "invalid" | "bet_out_of_range" }
  | { code: "bank_limit"; cap: number }
  | { code: "not_enough_points"; need: number };

/** Why this bet cannot be sent; null = it can. */
export function betIssue(i: {
  text: string;
  minBet: number;
  maxBet: number;
  /** The highest bet the bank still covers, when known. */
  cap: number | undefined;
  balance: number | null;
}): BetIssue | null {
  const bet = parseStake(i.text);
  if (bet === null) return { code: "invalid" };
  if (bet < i.minBet || bet > i.maxBet) return { code: "bet_out_of_range" };
  if (i.cap !== undefined && bet > i.cap) return { code: "bank_limit", cap: i.cap };
  const need = HOLD_MULTIPLIER * bet;
  if (i.balance !== null && need > i.balance) return { code: "not_enough_points", need };
  return null;
}

export type RoundRead = { serverNow: string; round: RoundView };

const rank = (s: XidachStatus): number =>
  s === "betting" ? 0 : s === "players" ? 1 : s === "banker" ? 2 : 3;

/** How far a round is, most telling first. */
const progress = (r: RoundView): number[] => [
  rank(r.status),
  r.players.length,
  r.players.reduce((n, p) => n + p.cardCount, r.banker.cardCount),
  r.handEnded ? 1 : 0,
];

/**
 * The read to keep. For one round the further one wins, on a tie the later answer; another round replaces it only when
 * its answer is later.
 */
export function mergeRound<R extends RoundRead>(prev: R | null, next: R): R {
  if (!prev) return next;
  const later = Date.parse(next.serverNow) - Date.parse(prev.serverNow);
  if (prev.round.id !== next.round.id) return later > 0 ? next : prev;
  const a = progress(prev.round);
  const b = progress(next.round);
  const at = a.findIndex((v, i) => v !== b[i]);
  if (at >= 0) return b[at]! > a[at]! ? next : prev;
  return later >= 0 ? next : prev;
}

/** The read to keep after an answer to an own write: an ended round always gives way to another one. */
export function mergeAnswer<R extends RoundRead>(prev: R | null, next: R): R {
  if (prev && prev.round.id !== next.round.id && !isLiveRound(prev.round.status)) return next;
  return mergeRound(prev, next);
}

/**
 * The followed round after an own read. A live round that left the read ends as `last` says; a `last` of another id is
 * ignored. An ended round stays until its sheet is closed.
 */
export function followMine<R extends RoundRead>(
  prev: R | null,
  mine: Omit<R, "round"> & { serverNow: string; round: RoundView | null; last?: RoundView },
): R | null {
  const { round, last, ...rest } = mine;
  const read = (r: RoundView) => ({ ...rest, round: r }) as unknown as R;
  if (round) return mergeRound(prev, read(round));
  if (!prev || !isLiveRound(prev.round.status)) return prev;
  if (last?.id === prev.round.id) return read(last);
  // Nothing says how it ended: it is dropped once its phase is over, else an older read was late.
  const until = nextWake(prev.round);
  return until !== null && Date.parse(mine.serverNow) > until ? null : prev;
}

/** The server instant (ms) at which a round changes by itself, the reveal included; null = never. */
export const nextWake = (round: RoundView | null): number | null =>
  round?.deadlineAt ? Date.parse(round.deadlineAt) : null;

/** The viewer's own seat: the banker, or the one player whose bet they are sent. */
export function ownHand(
  round: RoundView,
): RoundView["banker"] | RoundView["players"][number] | null {
  if (round.you === "banker") return round.banker;
  if (round.you === "spectator") return null;
  return round.players.find((h) => h.bet !== undefined) ?? null;
}

/**
 * The phase of `before` ran out of time, as the next phase's end shows: it is counted from the old deadline only then,
 * and from the last stand otherwise. A player cannot tell this of a round that is already finished. Nothing is kept
 * between page loads.
 */
export function phaseRanOut(before: RoundView, after: RoundView): boolean {
  if (before.id !== after.id || !before.deadlineAt || !after.deadlineAt) return false;
  const gap = Date.parse(after.deadlineAt) - Date.parse(before.deadlineAt);
  if (before.status === "players") return after.status === "banker" && gap === BANKER_MS;
  return (
    before.status === "banker" &&
    before.you === "banker" &&
    after.status === "finished" &&
    gap === REVEAL_MS
  );
}

/**
 * The time of the viewer's hand ran out between two reads: they were to act, cards came and the hand is over. Who drew
 * each of those cards (this page, another device or the server) is not known.
 */
export function playedByServer(before: RoundRead | null, after: RoundRead): boolean {
  if (!before || turnOf(before.round) !== "act") return false;
  const cards = (r: RoundView) => ownHand(r)?.cardCount ?? 0;
  return (
    turnOf(after.round) !== "act" &&
    cards(after.round) > cards(before.round) &&
    phaseRanOut(before.round, after.round)
  );
}

/** A round of the shown room that the viewer is in and this page does not follow (another tab or device). */
export function unfollowedRound(room: RoundView | null, followedId: string | null): string | null {
  return room && room.you !== "spectator" && room.id !== followedId
    ? `${room.id}:${room.status}`
    : null;
}

/**
 * At a moment of `autoOpen`: open the sheet, only tell of it (something else is in the way, or the open form is for
 * another room), or nothing, as the sheet that is open is this round's or turns into it.
 */
export function opening(
  intent: SheetIntent | null,
  round: RoundView,
  busyHere: boolean,
): "open" | "tell" | "none" {
  if (!intent) return busyHere ? "tell" : "open";
  return intent.kind !== "round" && intent.roomId !== round.roomId ? "tell" : "none";
}

/** What the viewer of a running round does now. */
export type Turn = "act" | "stood" | "banker_later" | "banker_drawing";

export function turnOf(round: RoundView): Turn | null {
  if (round.status === "players") {
    if (round.you === "banker") return "banker_later";
    return round.handEnded ? "stood" : "act";
  }
  if (round.status === "banker") return round.you === "banker" ? "act" : "banker_drawing";
  return null;
}

export type ActionReason = "under_16" | "five_cards" | "quac" | "xi_bang" | "xi_dach";
export type Actions = AllowedActions & { reason: ActionReason | null };

/** Draw and Stand for an own hand that is still being played, and why one of them is off. */
export function actionsFor(cards: readonly Card[]): Actions {
  const allowed = allowedActions(cards);
  const { kind } = evaluateHand(cards);
  const reason: ActionReason | null = !allowed.stand
    ? "under_16"
    : allowed.draw
      ? null
      : kind === "xi_bang" || kind === "xi_dach" || kind === "quac"
        ? kind
        : "five_cards";
  return { ...allowed, reason };
}

/**
 * The moment at which the sheet of an own round opens by itself (dealt, the banker's turn, the result), as a key that
 * is used once; null when there is none or it was used. A finished round is only followed when it was seen live or was
 * still in its reveal when read.
 */
export function autoOpen(round: RoundView | null, done: ReadonlySet<string>): string | null {
  if (!round || round.you === "spectator") return null;
  const moment =
    round.status === "finished"
      ? "result"
      : round.status === "banker" && round.you === "banker"
        ? "turn"
        : round.status === "players" || round.status === "banker"
          ? "dealt"
          : null;
  const key = moment && `${round.id}:${moment}`;
  return key && !done.has(key) ? key : null;
}

/** The chip that returns to an own round: while it is live, and after it until its result was closed. */
export function chipRound(round: RoundView | null, closed: ReadonlySet<string>): RoundView | null {
  if (!round) return null;
  if (isLiveRound(round.status)) return round;
  return round.status === "finished" && !closed.has(round.id) ? round : null;
}

/** The viewer's cookies of a finished round: the net, and what goes back to their balance. */
export function moneyOf(round: RoundView): { net: number; returned: number } | null {
  if (round.status !== "finished") return null;
  if (round.you === "banker") {
    const { amount, bank } = round.banker;
    return amount === undefined || bank === undefined
      ? null
      : { net: amount, returned: bank + amount };
  }
  const own = round.players.find((h) => h.bet !== undefined);
  return own?.amount === undefined
    ? null
    : { net: own.amount, returned: HOLD_MULTIPLIER * own.bet! + own.amount };
}
