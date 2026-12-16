import { JACKPOT_CEILING } from "./types";

/** carry + seed + revenue, capped; the part of the revenue above the ceiling is dropped (GAM-02 *Ceiling*). */
export function drawJackpot(p: { carryIn: number; seedAdded: number; revenue: number }): number {
  return Math.min(JACKPOT_CEILING, p.carryIn + p.seedAdded + p.revenue);
}

/** Equal floor shares; the remainder carries on. No winner: nothing is paid and the whole jackpot carries. */
export function splitJackpot(
  jackpot: number,
  winners: number,
): { prizePerTicket: number; remainder: number } {
  if (winners <= 0) return { prizePerTicket: 0, remainder: jackpot };
  const prizePerTicket = Math.floor(jackpot / winners);
  return { prizePerTicket, remainder: jackpot - prizePerTicket * winners };
}

/** The next draw's carry and seed after a draw settled: the seed is added again only after a win. */
export function carryAfter(
  p: { remainder: number; won: boolean },
  startingJackpot: number,
): { carryIn: number; seedAdded: number } {
  return {
    carryIn: p.remainder,
    seedAdded: p.won ? Math.max(0, Math.min(startingJackpot, JACKPOT_CEILING - p.remainder)) : 0,
  };
}

/** Carry and seed of a draw opened with no unsettled predecessor: first enable and after a win seed; re-enable does not. */
export function openingCarry(
  p: { carried: number; last: "none" | "won" | "not_won" },
  startingJackpot: number,
): { carryIn: number; seedAdded: number } {
  return {
    carryIn: p.carried,
    seedAdded:
      p.last === "not_won"
        ? 0
        : Math.max(0, Math.min(startingJackpot, JACKPOT_CEILING - p.carried)),
  };
}

export type DueDraw = {
  id: string;
  carryIn: number;
  seedAdded: number;
  revenue: number;
  winners: number;
};
export type SettledDraw = {
  id: string;
  carryIn: number;
  seedAdded: number;
  jackpot: number;
  winners: number;
  prizePerTicket: number;
  remainder: number;
};

/**
 * Settles due draws in order. The first draw keeps its stored carry and seed; each later one takes the carry and seed
 * from the draw before it (its stored values are provisional). `next` is for the draw after the chain; `carried` is the
 * last remainder (the org's carried jackpot).
 */
export function settleChain(
  due: readonly DueDraw[],
  startingJackpot: number,
): { draws: SettledDraw[]; next: { carryIn: number; seedAdded: number }; carried: number } {
  const draws: SettledDraw[] = [];
  let carry = { carryIn: 0, seedAdded: 0 };
  let carried = 0;
  for (const [i, d] of due.entries()) {
    const c = i === 0 ? { carryIn: d.carryIn, seedAdded: d.seedAdded } : carry;
    const jackpot = drawJackpot({ ...c, revenue: d.revenue });
    const { prizePerTicket, remainder } = splitJackpot(jackpot, d.winners);
    draws.push({ id: d.id, ...c, jackpot, winners: d.winners, prizePerTicket, remainder });
    carry = carryAfter({ remainder, won: d.winners > 0 }, startingJackpot);
    carried = remainder;
  }
  return { draws, next: carry, carried };
}
