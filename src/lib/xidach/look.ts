/** How the sheets of an own round show its state (GAM-16 *The look*). Pure code. */
import type { Result } from "./rules";
import { moneyOf, turnOf } from "./sheet";
import type { RoundView } from "./view";

/** The last seconds of the viewer's turn: the countdown stands out, and it is said once. */
export const LAST_SECONDS = 10;

export type Outcome = Result | "even";

/** The viewer's finished round; `even` is a banker whose net is 0. null = not finished, or the amount is unknown. */
export function outcomeOf(round: RoundView): Outcome | null {
  const net = moneyOf(round)?.net;
  if (net === undefined) return null;
  if (net !== 0) return net > 0 ? "win" : "lose";
  return round.you === "banker" ? "even" : "tie";
}

/** The felt under the top of a sheet: green, dimmed, grey or blue. */
export type FeltTone = "table" | "idle" | "lost" | "tie";

const OUTCOME_TONE: Record<Outcome, FeltTone> = {
  win: "table",
  lose: "lost",
  tie: "tie",
  even: "tie",
};

export function feltTone(round: RoundView): FeltTone {
  if (round.status === "betting") return "table";
  const turn = turnOf(round);
  if (turn) return turn === "act" ? "table" : "idle";
  const outcome = outcomeOf(round);
  return outcome ? OUTCOME_TONE[outcome] : "idle";
}

export const isLastSeconds = (round: RoundView, seconds: number | null): boolean =>
  turnOf(round) === "act" && seconds !== null && seconds <= LAST_SECONDS;
