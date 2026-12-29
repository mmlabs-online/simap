/**
 * Tug-of-war rules (GAM-19, D256, D257): constants, the five opponents and the versioned tuning numbers. Times are in
 * ticks of 50 ms, forces and positions are whole numbers. Pure code.
 */

export const TUG_TICK_MS = 50;
/** A match plays ticks 0..299 (15 s). */
export const TUG_MATCH_TICKS = 300;
/** The 3-2-1 before tick 0; not simulated. */
export const TUG_COUNTDOWN_MS = 3000;
/** The rope starts at 0; positive is towards the member. Reaching +line or -line ends the match. */
export const TUG_LINE = 1000;
/** Most entries a press/release list may have. */
export const TUG_MAX_EVENTS = 1000;
/** Cookie price of one play. */
export const TUG_FEE = 50;

export type TugOpponentId = "cat" | "buffalo" | "monkey" | "elephant" | "dragon";

/** In ladder order. */
export const TUG_OPPONENTS: readonly { id: TugOpponentId; no: number; reward: number }[] = [
  { id: "cat", no: 1, reward: 50 },
  { id: "buffalo", no: 2, reward: 100 },
  { id: "monkey", no: 3, reward: 200 },
  { id: "elephant", no: 4, reward: 300 },
  { id: "dragon", no: 5, reward: 500 },
];

export type TugEventKind = "nap" | "yank" | "burst" | "heavier";

/** Inclusive. */
export type TugRange = readonly [number, number];

export type TugAct = { kind: TugEventKind; ticks: number | TugRange; force: number };

export type TugOpponentTuning = { base: number; warn: number } & (
  | {
      /** `warnAt` of the first event. */
      first: TugRange;
      /** From the previous event's end to the next warning. */
      gap: TugRange;
      acts: readonly TugAct[];
      /** This many first events are `acts[0]`; later kinds are drawn. */
      opening: number;
    }
  | {
      /** One `heavier` event per force, starting at `actAt` plus or minus `jitter`, lasting until the next one. */
      steps: { actAt: readonly number[]; jitter: number; forces: readonly number[] };
    }
);

export type TugRules = {
  tapPull: number;
  /** A button down for this many ticks is a hold, not a tap. */
  braceAfter: number;
  /** Bracing divides the force by this, rounded up. */
  braceDiv: number;
  /** At most `tapLimit` pulls count in any `tapWindow` ticks. */
  tapLimit: number;
  tapWindow: number;
  /** Hold to play: pulls per `tapWindow` ticks while the button is down. */
  holdRate: number;
  opponents: Record<TugOpponentId, TugOpponentTuning>;
};

export const TUG_RULES_VERSION = 1;

/**
 * After release, a change of behaviour or numbers adds `RULES[2]` (keeping the version 1 behaviour, by branching in
 * code if needed), so a match that runs across a deploy is replayed with the rules it started with. Version 1's golden
 * tests stay.
 */
const RULES: Record<number, TugRules> = {
  1: {
    tapPull: 40,
    braceAfter: 4,
    braceDiv: 10,
    tapLimit: 10,
    tapWindow: 20,
    holdRate: 6,
    opponents: {
      cat: {
        base: 6,
        warn: 14,
        first: [24, 40],
        gap: [30, 50],
        acts: [{ kind: "nap", ticks: [20, 32], force: 0 }],
        opening: 0,
      },
      buffalo: {
        base: 5,
        warn: 16,
        first: [16, 28],
        gap: [32, 48],
        acts: [{ kind: "yank", ticks: 10, force: 140 }],
        opening: 0,
      },
      monkey: {
        base: 3,
        warn: 14,
        first: [12, 24],
        gap: [16, 32],
        acts: [{ kind: "burst", ticks: [10, 14], force: 80 }],
        opening: 0,
      },
      elephant: {
        base: 4,
        warn: 14,
        steps: { actAt: [80, 140, 200, 250], jitter: 6, forces: [8, 11, 14, 18] },
      },
      dragon: {
        base: 6,
        warn: 16,
        first: [24, 32],
        gap: [32, 40],
        acts: [
          { kind: "yank", ticks: 10, force: 150 },
          { kind: "nap", ticks: [20, 30], force: 0 },
          { kind: "burst", ticks: [10, 14], force: 70 },
        ],
        opening: 2,
      },
    },
  },
};

export function tugRules(version: number): TugRules | null {
  return Object.hasOwn(RULES, version) ? RULES[version]! : null;
}
