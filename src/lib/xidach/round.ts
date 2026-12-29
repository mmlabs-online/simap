/** Xì dách round terms and limits (GAM-15): times, numbers and the pure refusals of opening and betting. */
import { HOLD_MULTIPLIER } from "./rules";

export const BETTING_MS = 60_000;
export const PLAYERS_MS = 40_000;
export const BANKER_MS = 30_000;
export const REVEAL_MS = 10_000;
export const MAX_BANK = 1_000_000_000;
/** Rounds without a bet that one member may open inside the window. */
export const EMPTY_ROUNDS = { windowMs: 600_000, max: 5 } as const;

export type RoundTerms = { minBet: number; maxBet: number; bank: number };

/** Whole numbers >= 0 (the validator's job). A bank that passes keeps every number inside `integer`. */
export function openRefusal(i: RoundTerms): "invalid_range" | "bank_too_small" | null {
  if (i.minBet < 1 || i.maxBet < i.minBet || i.bank > MAX_BANK) return "invalid_range";
  return i.bank < HOLD_MULTIPLIER * i.maxBet ? "bank_too_small" : null;
}

/** The highest bet the bank still covers, never above the round's highest; 0 when that is below the lowest. */
export function betCap(t: RoundTerms & { betTotal: number }): number {
  const cap = Math.min(t.maxBet, Math.floor(t.bank / HOLD_MULTIPLIER) - t.betTotal);
  return cap < t.minBet ? 0 : cap;
}

export function betRefusal(
  terms: RoundTerms & { betTotal: number },
  bet: number,
): { code: "bet_out_of_range" } | { code: "bank_limit"; cap: number } | null {
  if (bet < terms.minBet || bet > terms.maxBet) return { code: "bet_out_of_range" };
  const cap = betCap(terms);
  return bet > cap ? { code: "bank_limit", cap } : null;
}

/** Seconds until another round may be opened (at least 1), or null. `recent` are the opening times of empty rounds. */
export function emptyRoundsWaitS(recent: Date[], now: number): number | null {
  const newest = recent.map((d) => d.getTime()).sort((a, b) => b - a);
  const oldest = newest[EMPTY_ROUNDS.max - 1];
  if (oldest === undefined) return null;
  const waitMs = oldest + EMPTY_ROUNDS.windowMs - now;
  return waitMs > 0 ? Math.ceil(waitMs / 1000) : null;
}
