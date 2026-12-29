/** What a tug-of-war opponent does in one match: all of it follows from the rules version and the seed. Pure code. */
import {
  TUG_MATCH_TICKS,
  tugRules,
  type TugAct,
  type TugEventKind,
  type TugOpponentId,
  type TugRange,
} from "@/lib/tug/rules";

export type TugEvent = {
  kind: TugEventKind;
  /** The warning shows from here until `actAt`; the force does not change yet. */
  warnAt: number;
  actAt: number;
  /** Exclusive. */
  endAt: number;
  force: number;
};

export type TugCue = { kind: TugEventKind; stage: "warn" | "act"; ticksLeft: number };

/** splitmix32: returns a whole number in an inclusive range on each call. */
function seededRange(seed: number): (range: TugRange) => number {
  let state = seed;
  return ([lo, hi]) => {
    state = (state + 0x9e3779b9) >>> 0;
    let x = state;
    x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
    return lo + (((x ^ (x >>> 16)) >>> 0) % (hi - lo + 1));
  };
}

/** The events in time order. Throws a RangeError on an unknown version or opponent, or a seed that is not a uint32. */
export function tugSchedule(version: number, opponent: TugOpponentId, seed: number): TugEvent[] {
  const rules = tugRules(version);
  if (!rules) throw new RangeError("tugSchedule: unknown rules version");
  if (!Object.hasOwn(rules.opponents, opponent))
    throw new RangeError("tugSchedule: unknown opponent");
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new RangeError("tugSchedule: seed is not a uint32");

  const tuning = rules.opponents[opponent];
  const range = seededRange(seed);
  const { warn } = tuning;

  if ("steps" in tuning) {
    const { actAt, jitter, forces } = tuning.steps;
    const starts = actAt.map((at) => at + range([-jitter, jitter]));
    return starts.map((start, i) => ({
      kind: "heavier",
      warnAt: start - warn,
      actAt: start,
      endAt: starts[i + 1] ?? TUG_MATCH_TICKS,
      force: forces[i]!,
    }));
  }

  const { first, gap, acts, opening } = tuning;
  const events: TugEvent[] = [];
  let previous: TugAct | null = null;
  let warnAt = range(first);
  while (warnAt < TUG_MATCH_TICKS) {
    let act: TugAct = acts[0]!;
    if (events.length >= opening && acts.length > 1) {
      act = acts[range([0, acts.length - 1])]!;
      // A nap never follows a nap.
      if (act.kind === "nap" && previous?.kind === "nap") {
        const others = acts.filter((a) => a.kind !== "nap");
        act = others[range([0, others.length - 1])]!;
      }
    }
    const actAt = warnAt + warn;
    const endAt = actAt + (typeof act.ticks === "number" ? act.ticks : range(act.ticks));
    events.push({ kind: act.kind, warnAt, actAt, endAt, force: act.force });
    previous = act;
    warnAt = endAt + range(gap);
  }
  return events;
}

/** What to show at `tick`. A warning takes precedence over a running act. */
export function tugCue(schedule: readonly TugEvent[], tick: number): TugCue | null {
  const warned = schedule.find((e) => e.warnAt <= tick && tick < e.actAt);
  if (warned) return { kind: warned.kind, stage: "warn", ticksLeft: warned.actAt - tick };
  const acting = schedule.find((e) => e.actAt <= tick && tick < e.endAt);
  if (acting) return { kind: acting.kind, stage: "act", ticksLeft: acting.endAt - tick };
  return null;
}
