import { fnv1a } from "./avatar";

/** How long the hearts of one click show (GAME-042). */
export const HEART_MS = 1500;

/** The hearts of one pet: when its latest click started and a counter that tells a restart from the same burst. */
export type Burst = { start: number; n: number };
export type Bursts = ReadonlyMap<string, Burst>;

/** A click on the pet of `seatId`; a second click restarts that burst. Immutable. */
export function startBurst(prev: Bursts, seatId: string, now: number): Bursts {
  const next = new Map(prev);
  next.set(seatId, { start: now, n: (prev.get(seatId)?.n ?? 0) + 1 });
  return next;
}

/** The bursts still showing at `now`: one that started `HEART_MS` ago or more is gone. */
export function liveBursts(prev: Bursts, now: number): Bursts {
  return new Map([...prev].filter(([, b]) => now - b.start < HEART_MS));
}

export type HeartSpec = { dx: number; delay: number };

/** Three hearts: a horizontal offset in -8..8 px and a start delay of 0, 80 and 160 ms, from the seed and burst counter. No randomness. */
export function heartSpecs(seed: string, n: number): HeartSpec[] {
  return [0, 1, 2].map((i) => {
    const h = fnv1a(`${seed}:${n}:${i}`);
    return { dx: (h % 17) - 8, delay: i * 80 };
  });
}

export type HeartsEnv = {
  now: () => number;
  setTimer: (fn: () => void, ms: number) => number;
  clearTimer: (id: number) => void;
};

/** Slack so a timer that fires a hair early still drops its burst. */
const TIMER_SLACK_MS = 20;

/**
 * The click-to-hearts state without React or a DOM: `click` starts or restarts the burst of a seat's pet and sets one
 * timer to its end; `dispose` clears every timer. Nothing is sent or stored (D78).
 */
export function createHearts(env: HeartsEnv, onChange: (b: Bursts) => void) {
  let bursts: Bursts = new Map();
  const timers = new Map<string, number>();
  return {
    click(seatId: string) {
      bursts = startBurst(bursts, seatId, env.now());
      onChange(bursts);
      const old = timers.get(seatId);
      if (old !== undefined) env.clearTimer(old);
      timers.set(
        seatId,
        env.setTimer(() => {
          timers.delete(seatId);
          bursts = liveBursts(bursts, env.now() + TIMER_SLACK_MS);
          onChange(bursts);
        }, HEART_MS),
      );
    },
    dispose() {
      for (const id of timers.values()) env.clearTimer(id);
      timers.clear();
    },
  };
}
