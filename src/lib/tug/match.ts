/**
 * The tug-of-war match (GAM-19), in fixed time steps with whole-number maths. The browser steps it live and the server
 * replays the recorded press/release list: the same setup and input always give the same result. Pure code.
 */
import {
  TUG_LINE,
  TUG_MATCH_TICKS,
  TUG_MAX_EVENTS,
  tugRules,
  type TugOpponentId,
  type TugRules,
} from "@/lib/tug/rules";
import { tugSchedule, type TugEvent } from "@/lib/tug/schedule";

/** `tap`: each short press pulls, holding braces. `hold`: holding pulls at a steady rate, letting go braces. */
export type TugMode = "tap" | "hold";
/** `seed` is a uint32. */
export type TugSetup = { version: number; opponent: TugOpponentId; seed: number; mode: TugMode };
export type TugWinner = "member" | "machine";

export type TugMatch = TugSetup & {
  /** The next tick to play, which is also the number of ticks played. */
  tick: number;
  pos: number;
  down: boolean;
  /** As of the last played tick. */
  braced: boolean;
  winner: TugWinner | null;
  schedule: readonly TugEvent[];
  pressedAt: number;
  releasedAt: number;
  holdAcc: number;
  /** Ticks of the counted pulls inside the tap limit window. */
  pulls: readonly number[];
};

export type TugReplay =
  | { ok: true; winner: TugWinner; endTick: number; pos: number; positions: number[] }
  | { ok: false; error: "unknown_rules" | "invalid_timeline" };

/** Throws a RangeError on an unknown version or opponent, or a seed that is not a uint32. */
export function createTugMatch(setup: TugSetup): TugMatch {
  const { version, opponent, seed, mode } = setup;
  const schedule = tugSchedule(version, opponent, seed);
  return {
    version,
    opponent,
    seed,
    mode,
    tick: 0,
    pos: 0,
    down: false,
    braced: false,
    winner: null,
    schedule,
    pressedAt: 0,
    // Hold mode is braced from tick 0.
    releasedAt: -(tugRules(version) as TugRules).braceAfter,
    holdAcc: 0,
    pulls: [],
  };
}

/** Plays one tick. `events` are this tick's presses (true) and releases (false), in order. */
export function tugStep(match: TugMatch, events: readonly boolean[]): TugMatch {
  if (match.winner) return match;
  const rules = tugRules(match.version) as TugRules;
  const t = match.tick;
  let { pos, down, pressedAt, releasedAt, holdAcc } = match;
  const pulls = match.pulls.filter((at) => at > t - rules.tapWindow);
  const pull = () => {
    if (pulls.length >= rules.tapLimit) return;
    pulls.push(t);
    pos += rules.tapPull;
  };

  for (const press of events) {
    if (press === down) continue;
    down = press;
    if (press) {
      pressedAt = t;
    } else {
      releasedAt = t;
      if (match.mode === "tap" && t - pressedAt < rules.braceAfter) pull();
    }
  }
  if (match.mode === "hold" && down) {
    holdAcc += rules.holdRate;
    if (holdAcc >= rules.tapWindow) {
      holdAcc -= rules.tapWindow;
      pull();
    }
  }

  const braced =
    match.mode === "tap"
      ? down && t - pressedAt >= rules.braceAfter
      : !down && t - releasedAt >= rules.braceAfter;

  let winner: TugWinner | null = null;
  if (pos >= TUG_LINE) {
    winner = "member";
  } else {
    const event = match.schedule.find((e) => e.actAt <= t && t < e.endAt);
    const force = event ? event.force : rules.opponents[match.opponent].base;
    pos -= braced ? ((force + rules.braceDiv - 1) / rules.braceDiv) | 0 : force;
    if (pos <= -TUG_LINE) winner = "machine";
    else if (t + 1 >= TUG_MATCH_TICKS) winner = pos > 0 ? "member" : "machine";
  }

  return {
    ...match,
    tick: t + 1,
    pos,
    down,
    braced,
    winner,
    pressedAt,
    releasedAt,
    holdAcc,
    pulls,
  };
}

/** Tick indexes, alternately press and release, never going back. */
function isTimeline(input: unknown): input is number[] {
  if (!Array.isArray(input) || input.length > TUG_MAX_EVENTS) return false;
  let last = 0;
  // By index, so that a hole in a sparse array is checked too.
  for (let i = 0; i < input.length; i++) {
    const at: unknown = input[i];
    if (typeof at !== "number" || !Number.isInteger(at)) return false;
    if (at < last || at >= TUG_MATCH_TICKS) return false;
    last = at;
  }
  return true;
}

/**
 * Plays a whole match from the recorded list (even index press, odd release; an odd length leaves the button down).
 * Entries after the end are ignored. `positions[t]` is the rope after tick `t`.
 */
export function tugReplay(args: TugSetup & { input: unknown }): TugReplay {
  const { input, ...setup } = args;
  if (!tugRules(setup.version)) return { ok: false, error: "unknown_rules" };
  if (!isTimeline(input)) return { ok: false, error: "invalid_timeline" };

  let match = createTugMatch(setup);
  const positions: number[] = [];
  let next = 0;
  while (!match.winner) {
    const events: boolean[] = [];
    for (; next < input.length && input[next] === match.tick; next++) events.push(next % 2 === 0);
    match = tugStep(match, events);
    positions.push(match.pos);
  }
  return { ok: true, winner: match.winner, endTick: match.tick, pos: match.pos, positions };
}
