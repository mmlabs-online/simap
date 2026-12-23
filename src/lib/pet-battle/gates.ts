/** Pure money and re-send rules of the pet battle service (GAM-09, GAM-10). */
import type { Round } from "./match";
import type { Outcome, PetMove, Side } from "./rules";

/** An open challenge expires this long after it was opened (OQ-346). */
export const OPEN_EXPIRY_MS = 120_000;

export type StakeRefusal =
  | { code: "stake_limit"; cap: number }
  | { code: "daily_stake_limit"; remaining: number }
  | { code: "not_enough_points" };

/** The first refusal of a stake, in the GAM-09 order; null = allowed. `used` = today's counted stakes. */
export function stakeRefusal(i: {
  stake: number;
  maxStake: number;
  used: number;
  dailyCap: number;
  balance: number;
}): StakeRefusal | null {
  if (i.stake > i.maxStake) return { code: "stake_limit", cap: i.maxStake };
  if (i.used + i.stake > i.dailyCap)
    return { code: "daily_stake_limit", remaining: Math.max(0, i.dailyCap - i.used) };
  if (i.stake > i.balance) return { code: "not_enough_points" };
  return null;
}

/**
 * A move sent for a finished match, answered from the stored rounds only: `advance` must never run on it, because a
 * give-up leaves an open round that it would resolve.
 */
export function finishedMoveReply(
  rounds: readonly Round[],
  side: Side,
  roundNo: number,
  move: PetMove,
): "replay" | "already_picked" | "round_closed" {
  const stored = rounds.find((r) => r.no === roundNo)?.moves[side];
  if (!stored) return "round_closed";
  return stored === move ? "replay" : "already_picked";
}

export type PayoutRow = { side: Side; source: "battle_payout" | "battle_refund"; amount: number };

/** The ledger rows that close the pot: with the two -stake rows they sum to 0. */
export function payoutRows(stake: number, outcome: Outcome, winner: Side | null): PayoutRow[] {
  if ((outcome === "win" || outcome === "forfeit") && winner) {
    return [{ side: winner, source: "battle_payout", amount: 2 * stake }];
  }
  return (["challenger", "opponent"] as const).map((side) => ({
    side,
    source: "battle_refund",
    amount: stake,
  }));
}
