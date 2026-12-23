/**
 * Which moment of a match a viewer is in (GAM-10 *Rounds*, GAM-11), from server instants only. One rule for the
 * fighters' sheet and the map. Pure code.
 */
import { SHOW_MS } from "./match";
import type { BySide } from "./rules";
import type { BattleView, PastRound } from "./view";

type OpenRound = NonNullable<BattleView["round"]>;

export type BattlePhase =
  | { kind: "open" }
  /** Cancelled or expired: no match took place. */
  | { kind: "ended" }
  /** "Get ready", before round 1. */
  | { kind: "ready"; round: OpenRound }
  /** Both moves of a resolved round. `final`: that round ended the match. */
  | { kind: "reveal"; round: PastRound; final: boolean }
  | { kind: "choose"; round: OpenRound }
  /** The deadline has passed and no read shows the outcome yet. */
  | { kind: "resolving"; round: OpenRound | null }
  | { kind: "result" };

export function phaseAt(battle: BattleView, serverMs: number): BattlePhase {
  if (battle.status === "open") return { kind: "open" };
  if (battle.status === "cancelled" || battle.status === "expired") return { kind: "ended" };
  const last = battle.past.at(-1);
  if (battle.status === "finished") {
    // A deciding round ends the match at its own `resolvedAt`; a give-up ends it at the time of the request.
    const ended = battle.result?.endedAt;
    return last && last.resolvedAt === ended && serverMs < Date.parse(ended) + SHOW_MS
      ? { kind: "reveal", round: last, final: true }
      : { kind: "result" };
  }
  const { round } = battle;
  if (!round) return { kind: "resolving", round: null };
  if (serverMs < Date.parse(round.opensAt)) {
    return last ? { kind: "reveal", round: last, final: false } : { kind: "ready", round };
  }
  return serverMs < Date.parse(round.deadlineAt)
    ? { kind: "choose", round }
    : { kind: "resolving", round };
}

export type RoundResult = {
  /** Hearts lost. */
  damage: BySide<number>;
  /** No choice in time. */
  missed: BySide<boolean>;
};

export function roundResult(round: PastRound): RoundResult {
  return {
    damage: { challenger: round.damage.challenger, opponent: round.damage.opponent },
    missed: {
      challenger: round.moves.challenger === null,
      opponent: round.moves.opponent === null,
    },
  };
}
