/**
 * What a pet battle looks like to one viewer (GAM-11, GAM-12 *Secrecy*). `battleViewFor` is the only place a stored
 * match becomes an answer: it builds each object field by field, never by spreading a row, so a pending move of the
 * other side cannot travel by accident. Pure code; instants are ISO strings with milliseconds.
 */
import { OPEN_EXPIRY_MS } from "./gates";
import { roundOpensAt, standingOf, type Round } from "./match";
import type { BySide, Outcome, PetMove, Side } from "./rules";

/** A finished match stays on the map this long. */
export const RESULT_LINGER_MS = 10_000;

export type BattleStatus = "open" | "cancelled" | "expired" | "running" | "finished";
/** `key` is the sprite prefix, "pet.shiba" or "pet.u-<id>-<v>". */
export type BattlePet = { key: string; name: string };
export type BattleFighter = { memberId: string; name: string; pet: BattlePet; hp: number };
/** Resolved rounds only, ascending. */
export type PastRound = {
  no: number;
  /** null = no choice in time. */
  moves: BySide<PetMove | null>;
  /** Damage taken. */
  damage: BySide<number>;
  resolvedAt: string;
};
type BattleBase = {
  id: string;
  roomId: string;
  status: BattleStatus;
  challenger: BattleFighter;
  /** null until accepted. */
  opponent: BattleFighter | null;
  /** Open only. */
  expiresAt: string | null;
  /** Running only. */
  round: { no: number; opensAt: string; deadlineAt: string } | null;
  past: PastRound[];
  /** Finished only. */
  result: { outcome: Outcome; winner: Side | null; endedAt: string } | null;
};
export type SpectatorBattle = BattleBase & {
  you: "spectator";
  /** A number only while status is "open". */
  stake: number | null;
};
export type FighterBattle = BattleBase & {
  you: Side;
  stake: number;
  /** 2 x stake. */
  pot: number;
  /** Own choice in `round`; null unless running. */
  yourMove: PetMove | null;
  /** false unless running. */
  opponentReady: boolean;
  /** Finished: +stake, -stake or 0; otherwise null. */
  cookies: number | null;
};
export type BattleView = SpectatorBattle | FighterBattle;

export type RoomBattleState = {
  serverNow: string;
  /** Placed in this room now. */
  arena: boolean;
  /** Points on, battles on, arena placed, room not disabled. */
  enabled: boolean;
  battle: BattleView | null;
};
export type MyBattleState = {
  serverNow: string;
  /** Points on and battles on. */
  enabled: boolean;
  maxStake: number;
  dailyLeft: number;
  /** null while points are off (PTS-05). */
  balance: number | null;
  pet: BattlePet | null;
  battle: FighterBattle | null;
};
export type BattleAnswer = { serverNow: string; battle: FighterBattle };

/** A stored match with names and pets. Instants are epoch milliseconds. */
export type BattleRecord = {
  id: string;
  roomId: string;
  status: BattleStatus;
  stake: number;
  challenger: { memberId: string; name: string; pet: BattlePet };
  opponent: { memberId: string; name: string; pet: BattlePet } | null;
  openedAt: number;
  endedAt: number | null;
  outcome: Outcome | null;
  winnerId: string | null;
};

const iso = (ms: number) => new Date(ms).toISOString();

/** `viewerId` is the viewer's member id, or null for an account without one (D86). */
export function battleViewFor(
  viewerId: string | null,
  match: BattleRecord,
  rounds: readonly Round[],
): BattleView {
  const { hp } = standingOf(rounds);
  const fighter = (f: BattleRecord["challenger"], side: Side): BattleFighter => ({
    memberId: f.memberId,
    name: f.name,
    pet: { key: f.pet.key, name: f.pet.name },
    hp: hp[side],
  });
  const you: Side | null =
    viewerId === null
      ? null
      : viewerId === match.challenger.memberId
        ? "challenger"
        : viewerId === match.opponent?.memberId
          ? "opponent"
          : null;
  const running = match.status === "running";
  const open = running ? rounds.find((r) => r.resolvedAt === null) : undefined;
  const winner: Side | null =
    match.winnerId === null
      ? null
      : match.winnerId === match.challenger.memberId
        ? "challenger"
        : "opponent";
  const base: BattleBase = {
    id: match.id,
    roomId: match.roomId,
    status: match.status,
    challenger: fighter(match.challenger, "challenger"),
    opponent: match.opponent ? fighter(match.opponent, "opponent") : null,
    expiresAt: match.status === "open" ? iso(match.openedAt + OPEN_EXPIRY_MS) : null,
    round: open
      ? { no: open.no, opensAt: iso(roundOpensAt(open)), deadlineAt: iso(open.deadlineAt) }
      : null,
    past: rounds
      .filter((r) => r.resolvedAt !== null)
      .sort((a, b) => a.no - b.no)
      .map((r) => ({
        no: r.no,
        moves: { challenger: r.moves.challenger, opponent: r.moves.opponent },
        damage: { challenger: r.damage!.challenger, opponent: r.damage!.opponent },
        resolvedAt: iso(r.resolvedAt!),
      })),
    result:
      match.status === "finished"
        ? { outcome: match.outcome!, winner, endedAt: iso(match.endedAt!) }
        : null,
  };
  if (you === null) {
    return { ...base, you: "spectator", stake: match.status === "open" ? match.stake : null };
  }
  const other: Side = you === "challenger" ? "opponent" : "challenger";
  return {
    ...base,
    you,
    stake: match.stake,
    pot: 2 * match.stake,
    yourMove: open ? open.moves[you] : null,
    opponentReady: open ? open.moves[other] !== null : false,
    cookies:
      match.status !== "finished"
        ? null
        : winner === null
          ? 0
          : winner === you
            ? match.stake
            : -match.stake,
  };
}
