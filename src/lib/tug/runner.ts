/**
 * Plays a tug-of-war match against the clock (GAM-19) and records the press/release list the server replays (GAM-20).
 * Times are the caller's monotonic milliseconds (`performance.now`); `goAt` is where tick 0 starts. Pure code.
 */
import { createTugMatch, tugStep, type TugMatch, type TugSetup } from "@/lib/tug/match";
import { TUG_MATCH_TICKS, TUG_MAX_EVENTS, TUG_TICK_MS } from "@/lib/tug/rules";

export type TugRunner = {
  /** The button went down or up at `at`. */
  press: (down: boolean, at: number) => void;
  /** Plays every tick that has fully passed by `now`. */
  advance: (now: number) => void;
  match: () => TugMatch;
  /** Pulls counted so far. */
  pulls: () => number;
  /** The recorded list: tick indexes, alternately press and release. */
  input: () => number[];
};

export function createTugRunner(setup: TugSetup, goAt: number): TugRunner {
  let match = createTugMatch(setup);
  const input: number[] = [];
  /** Changes of state that wait for their tick, in order. */
  const queue: { tick: number; down: boolean }[] = [];
  /** The state after everything queued or recorded. */
  let queued = false;
  let lastTick = 0;
  /** Before Go only the state of the button is kept. */
  let heldBeforeGo = false;
  let gone = false;
  let pulls = 0;

  const change = (tick: number, down: boolean) => {
    if (down === queued) return;
    queued = down;
    lastTick = tick;
    queue.push({ tick, down });
  };

  /** A button that is down at Go is a press at tick 0. */
  const go = () => {
    if (gone) return;
    gone = true;
    if (heldBeforeGo) change(0, true);
  };

  return {
    press(down, at) {
      if (match.winner) return;
      if (!gone && at < goAt) {
        heldBeforeGo = down;
        return;
      }
      go();
      // A late event goes to the next unplayed tick, and never before the event before it.
      const tick = Math.max(Math.floor((at - goAt) / TUG_TICK_MS), match.tick, lastTick);
      if (tick < TUG_MATCH_TICKS) change(tick, down);
    },
    advance(now) {
      if (now >= goAt) go();
      // A tick is played only once it has fully passed, so a result is never sent too early.
      while (!match.winner && now >= goAt + (match.tick + 1) * TUG_TICK_MS) {
        const t = match.tick;
        const events: boolean[] = [];
        while (queue.length > 0 && queue[0]!.tick <= t) {
          const next = queue.shift()!;
          // What is not recorded is not played either.
          if (input.length >= TUG_MAX_EVENTS) continue;
          input.push(t);
          events.push(next.down);
        }
        match = tugStep(match, events);
        pulls += match.pulls.filter((at) => at === t).length;
      }
    },
    match: () => match,
    pulls: () => pulls,
    input: () => input.slice(),
  };
}
