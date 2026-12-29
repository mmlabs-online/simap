/** Simulated players for the tug-of-war balance test (GAM-19). Deterministic; not used by the game. Pure code. */
import {
  createTugMatch,
  tugStep,
  type TugMatch,
  type TugMode,
  type TugSetup,
  type TugWinner,
} from "@/lib/tug/match";
import type { TugEvent } from "@/lib/tug/schedule";

/** Reaction time to a warning, and to the end of the act: 400 ms. */
const REACTION = 8;

export type TugBot = {
  name: string;
  mode: TugMode;
  /** The presses (true) and releases (false) of the next tick. */
  choose: (match: TugMatch) => boolean[];
};

/** Spreads `rate` taps a second over ticks of 50 ms. */
function isTapTick(t: number, rate: number): boolean {
  return t > 0 && (((t * rate) / 20) | 0) > ((((t - 1) * rate) / 20) | 0);
}

/** Whether a player who has seen a yank or burst warning is bracing at `t`. */
function bracing(schedule: readonly TugEvent[], t: number): boolean {
  return schedule.some(
    (e) =>
      (e.kind === "yank" || e.kind === "burst") &&
      t >= e.warnAt + REACTION &&
      t < e.endAt + REACTION,
  );
}

function tapper(rate: number): TugBot {
  return {
    name: `tap ${rate}/s`,
    mode: "tap",
    choose: (m) => (isTapTick(m.tick, rate) ? [true, false] : []),
  };
}

const react6: TugBot = {
  name: "react 6/s",
  mode: "tap",
  choose: (m) => {
    if (bracing(m.schedule, m.tick)) return m.down ? [] : [true];
    const release = m.down ? [false] : [];
    return isTapTick(m.tick, 6) ? [...release, true, false] : release;
  },
};

const hold: TugBot = {
  name: "hold",
  mode: "hold",
  choose: (m) => {
    const want = !bracing(m.schedule, m.tick);
    return want === m.down ? [] : [want];
  },
};

const idle: TugBot = { name: "idle", mode: "tap", choose: () => [] };

const braceAlways: TugBot = {
  name: "brace always",
  mode: "tap",
  choose: (m) => (m.down ? [] : [true]),
};

export const TUG_BOTS = {
  react6,
  hold,
  tap4: tapper(4),
  tap6: tapper(6),
  tap10: tapper(10),
  tap20: tapper(20),
  idle,
  braceAlways,
};

export function playTugBot(
  bot: TugBot,
  setup: Omit<TugSetup, "mode">,
): { winner: TugWinner; endTick: number; input: number[] } {
  let match = createTugMatch({ ...setup, mode: bot.mode });
  const input: number[] = [];
  while (!match.winner) {
    const events = bot.choose(match);
    for (let i = 0; i < events.length; i++) input.push(match.tick);
    match = tugStep(match, events);
  }
  return { winner: match.winner, endTick: match.tick, input };
}
