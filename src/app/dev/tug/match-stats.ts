/** The numbers of one finished match, from its replay, so difficulty can be judged (OQ-383). Demo only. Pure code. */
import { createTugMatch, tugStep, type TugSetup, type TugWinner } from "@/lib/tug/match";
import { TUG_TICK_MS } from "@/lib/tug/rules";

export type MatchStats = {
  winner: TugWinner;
  seconds: number;
  /** Pulls that counted. */
  pulls: number;
  perSecond: number;
  /** Times the member started bracing. */
  braces: number;
  /** Yanks and bursts that started before the end, and how many of them met a brace. */
  warnings: number;
  answered: number;
  /** Naps that started before the end, and how many got at least one pull. */
  naps: number;
  napsUsed: number;
};

export function matchStats(setup: TugSetup, input: readonly number[]): MatchStats {
  let match = createTugMatch(setup);
  const braced: boolean[] = [];
  const pulled: number[] = [];
  let braces = 0;
  let next = 0;
  while (!match.winner) {
    const t = match.tick;
    const events: boolean[] = [];
    for (; next < input.length && input[next] === t; next++) events.push(next % 2 === 0);
    const was = match.braced;
    match = tugStep(match, events);
    // Hold to play starts braced: that is not something the member did.
    if (match.braced && !was && !(setup.mode === "hold" && t === 0)) braces += 1;
    braced[t] = match.braced;
    for (const at of match.pulls) if (at === t) pulled.push(t);
  }

  const started = match.schedule.filter((e) => e.actAt < match.tick);
  const hard = started.filter((e) => e.kind === "yank" || e.kind === "burst");
  const naps = started.filter((e) => e.kind === "nap");
  const seconds = (match.tick * TUG_TICK_MS) / 1000;
  return {
    winner: match.winner,
    seconds,
    pulls: pulled.length,
    perSecond: Math.round((pulled.length / seconds) * 10) / 10,
    braces,
    warnings: hard.length,
    answered: hard.filter((e) => braced[e.actAt]).length,
    naps: naps.length,
    napsUsed: naps.filter((e) => pulled.some((t) => t >= e.actAt && t < e.endAt)).length,
  };
}
