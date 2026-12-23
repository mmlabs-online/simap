/**
 * The pet battle sheet's decisions (GAM-09, GAM-11): which sheet shows, which arena button, why a stake is refused,
 * how two answers about a match combine and when to read again. Pure code; the server decides every rule again.
 */
import { stakeRefusal, type StakeRefusal } from "./gates";
import type {
  BattleStatus,
  BattleView,
  FighterBattle,
  MyBattleState,
  RoomBattleState,
} from "./view";

/** What the member asked to see. */
export type SheetIntent =
  | { kind: "open"; roomId: string }
  | { kind: "accept"; roomId: string; matchId: string }
  | { kind: "match"; matchId: string };

export type EndedReason = "cancelled" | "expired" | "gone";

export type Sheet =
  | { kind: "closed" }
  | { kind: "loading" }
  | { kind: "open"; me: MyBattleState }
  | { kind: "accept"; me: MyBattleState; battle: BattleView }
  | { kind: "no-pet" }
  | { kind: "waiting"; battle: FighterBattle }
  | { kind: "match"; battle: FighterBattle }
  | { kind: "result"; battle: FighterBattle }
  | { kind: "ended"; reason: EndedReason };

export const isLive = (status: BattleStatus): boolean => status === "open" || status === "running";

function matchSheet(b: FighterBattle): Sheet {
  if (b.status === "open") return { kind: "waiting", battle: b };
  if (b.status === "running") return { kind: "match", battle: b };
  if (b.status === "finished") return { kind: "result", battle: b };
  return { kind: "ended", reason: b.status };
}

export function sheetFor(i: {
  intent: SheetIntent | null;
  me: MyBattleState | null;
  /** The member's own match as last read; null while none, or while it is being cancelled. */
  followed: FighterBattle | null;
  /** The room read of the shown room. */
  room: RoomBattleState | null;
}): Sheet {
  const { intent, me, followed, room } = i;
  if (!intent) return { kind: "closed" };
  if (intent.kind === "match") {
    return followed?.id === intent.matchId ? matchSheet(followed) : { kind: "loading" };
  }
  if (intent.kind === "open") {
    // The own challenge at this arena, found by a read while the answer to opening it was lost.
    if (followed?.status === "open" && followed.you === "challenger") {
      if (followed.roomId === intent.roomId) return { kind: "waiting", battle: followed };
    }
    if (!me) return { kind: "loading" };
    return me.pet ? { kind: "open", me } : { kind: "no-pet" };
  }
  if (followed?.id === intent.matchId) return matchSheet(followed);
  if (!room) return { kind: "loading" };
  const b = room.battle;
  if (!b || b.id !== intent.matchId) return { kind: "ended", reason: "gone" };
  // The room read can show the own acceptance before the own read does.
  if (b.status !== "open") {
    return b.you === "spectator" ? { kind: "ended", reason: "gone" } : { kind: "loading" };
  }
  if (!me) return { kind: "loading" };
  return me.pet ? { kind: "accept", me, battle: b } : { kind: "no-pet" };
}

/**
 * The sheet to open by itself after an own read. A running match opens once per match id. On the page's first read also
 * the own challenge still waiting (so closing it still cancels) and a match that ended a moment ago.
 */
export function resumeIntent(
  me: MyBattleState,
  o: {
    /** The first own read of the page load. */
    first: boolean;
    /** Matches that have had a sheet. */
    seen: ReadonlySet<string>;
  },
): SheetIntent | null {
  const b = me.battle;
  if (!b || o.seen.has(b.id)) return null;
  const resumes =
    b.status === "running" ||
    (o.first && (b.status === "finished" || (b.status === "open" && b.you === "challenger")));
  return resumes ? { kind: "match", matchId: b.id } : null;
}

/** A match whose sheet was hidden ended while the page is open: its result opens once. */
export function endedIntent(
  b: FighterBattle,
  o: {
    intent: SheetIntent | null;
    /** Matches the page has seen running. */
    ran: ReadonlySet<string>;
    /** Matches whose result sheet was closed. */
    closed: ReadonlySet<string>;
  },
): SheetIntent | null {
  return b.status === "finished" && !o.intent && o.ran.has(b.id) && !o.closed.has(b.id)
    ? { kind: "match", matchId: b.id }
    : null;
}

/** A match sheet of a challenge being cancelled is closed: it would load for ever. */
export function withoutCancelled(
  intent: SheetIntent | null,
  cancelling: readonly string[],
): SheetIntent | null {
  return intent?.kind === "match" && cancelling.includes(intent.matchId) ? null : intent;
}

/** The button on the arena of the member's own screen (GAM-09); null = none. `go` walks there first (D245). */
export function arenaButton(i: {
  near: boolean;
  /** Checked in to the shown room. */
  here: boolean;
  /** A D86 account cannot battle. */
  superAdmin: boolean;
  room: RoomBattleState | null;
  /** The member has a waiting challenge or a running match anywhere. */
  ownLive: boolean;
}): "battle" | "accept" | "go" | null {
  const { near, here, superAdmin, room, ownLive } = i;
  if ((!near && !here) || superAdmin || ownLive || !room || !room.arena || !room.enabled)
    return null;
  const b = room.battle;
  if (!b || !isLive(b.status)) return near ? "battle" : null;
  if (b.status !== "open" || b.you !== "spectator") return null;
  return near ? "accept" : "go";
}

/** A stake as typed: a whole number of at least 1, else null. */
export function parseStake(text: string): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isSafeInteger(n) && n >= 1 ? n : null;
}

export type StakeIssue = StakeRefusal | { code: "invalid" };

/** Why this stake cannot be sent, in the server's order (GAM-09); null = it can. */
export function stakeIssue(i: {
  text: string;
  maxStake: number;
  dailyLeft: number;
  /** null while points are off. */
  balance: number | null;
}): StakeIssue | null {
  const stake = parseStake(i.text);
  if (stake === null) return { code: "invalid" };
  return stakeRefusal({
    stake,
    maxStake: i.maxStake,
    used: 0,
    dailyCap: i.dailyLeft,
    balance: i.balance ?? Number.POSITIVE_INFINITY,
  });
}

export type BattleRead = { serverNow: string; battle: BattleView };

const rank = (s: BattleStatus): number => (s === "open" ? 0 : s === "running" ? 1 : 2);

function goesBack(prev: BattleView, next: BattleView): boolean {
  if (rank(next.status) !== rank(prev.status)) return rank(next.status) < rank(prev.status);
  if (next.past.length < prev.past.length) return true;
  if (!prev.round || !next.round) return false;
  if (next.round.no !== prev.round.no) return next.round.no < prev.round.no;
  if (!("yourMove" in prev) || !("yourMove" in next)) return false;
  return (
    (prev.yourMove !== null && next.yourMove === null) ||
    (prev.opponentReady && !next.opponentReady)
  );
}

/**
 * The read to keep. An older answer about the same match never moves its status, round, past rounds, own move or the
 * opponent's readiness back; another match replaces it only when its answer is later.
 */
export function mergeBattle<R extends BattleRead>(prev: R | null, next: R): R {
  if (!prev) return next;
  if (prev.battle.id !== next.battle.id) {
    return Date.parse(next.serverNow) > Date.parse(prev.serverNow) ? next : prev;
  }
  return goesBack(prev.battle, next.battle) ? prev : next;
}

/**
 * The read to keep after an answer about one match (accept, open, cancel or the match itself). An ended match always
 * gives way to another one: a read in flight can have stamped the ended one later than the new one's answer.
 */
export function mergeAnswer<R extends BattleRead>(prev: R | null, next: R): R {
  if (prev && prev.battle.id !== next.battle.id && !isLive(prev.battle.status)) return next;
  return mergeBattle(prev, next);
}

/** The server instant (ms) at which a live match changes by itself (GAM-10 *No scheduler*); null = none. */
export function nextBattleWake(battle: BattleView | null): number | null {
  if (battle?.status === "open" && battle.expiresAt) return Date.parse(battle.expiresAt);
  if (battle?.status === "running" && battle.round) return Date.parse(battle.round.deadlineAt);
  return null;
}
