/**
 * One member's tug-of-war sheet (GAM-20, GAM-21): choosing, paying, the live match, sending the input and the result.
 * A plain object, so that it runs in tests without a browser; `useTug` gives it the timer and the DOM input.
 */
import { readHoldPref, writeHoldPref } from "@/lib/tug/hold-pref";
import type { TugMatch, TugMode } from "@/lib/tug/match";
import type { TugMyState, TugResultAnswer, TugStartAnswer } from "@/lib/tug/play";
import {
  TUG_COUNTDOWN_MS,
  TUG_OPPONENTS,
  TUG_RULES_VERSION,
  tugRules,
  type TugOpponentId,
} from "@/lib/tug/rules";
import { createTugRunner, type TugRunner } from "@/lib/tug/runner";
import type { PlayResultInput, StartPlayInput } from "@/lib/validate/tug";
import type { BattleResult } from "../pet-battle/battle-api";

/** The three routes of a play. Every method resolves and never throws. */
export type TugPlayApi = {
  mine: () => Promise<BattleResult<TugMyState>>;
  start: (input: StartPlayInput) => Promise<BattleResult<TugStartAnswer>>;
  result: (id: string, input: PlayResultInput) => Promise<BattleResult<TugResultAnswer>>;
};

export type TugPhase =
  | "closed"
  | "choosing"
  | "paying"
  | "playing"
  | "sending"
  | "result"
  | "failed";

/** The machine the sheet was opened at; `opponent` preselects one. */
export type TugTarget = { roomId: string; x: number; y: number; opponent?: TugOpponentId };

export type TugGame = {
  play: TugStartAnswer["play"];
  mode: TugMode;
  /** The opponent was beaten this week when the member paid: the play pays nothing, whatever `play.reward` says. */
  beaten: boolean;
  match: TugMatch;
  /** Pulls counted so far. */
  pulls: number;
  /** 3, 2, 1 before Go and 0 from then on. */
  countdown: number;
};

export type TugState = {
  phase: TugPhase;
  /** Hold to play, as the switch shows it. */
  hold: boolean;
  me: TugMyState | null;
  loadFailed: boolean;
  selected: TugOpponentId | null;
  /** Why the last start was refused. */
  error: string | null;
  game: TugGame | null;
  result: TugResultAnswer["play"] | null;
  /** Why the result did not count. */
  failure: string | null;
  /** The buttons of a result work: not at once, so a player who is still tapping cannot use them. */
  ready: boolean;
};

export const CLOSED_TUG: TugState = {
  phase: "closed",
  hold: false,
  me: null,
  loadFailed: false,
  selected: null,
  error: null,
  game: null,
  result: null,
  failure: null,
  ready: false,
};

export const RESULT_GUARD_MS = 1000;

/** Why Pay is off, as an error code, or null. */
export function payBlock(me: TugMyState): string | null {
  if (!me.pointsOn) return "points_off";
  if (!me.enabled) return "tug_off";
  if (me.eventRunning) return "event_running";
  if (!me.canPlay) return "not_allowed";
  if (me.balance === null || me.balance < me.fee) return "not_enough_points";
  if (me.busyUntil !== null && Date.parse(me.busyUntil) > Date.parse(me.serverNow))
    return "already_playing";
  return null;
}

/** The wanted opponent while it is open, else the highest open one; never a beaten one on its own. */
export function preselect(
  opponents: TugMyState["opponents"],
  wanted: TugOpponentId | null,
): TugOpponentId | null {
  const open = (id: TugOpponentId) => opponents.some((o) => o.id === id && o.state === "open");
  if (wanted && open(wanted)) return wanted;
  return [...TUG_OPPONENTS].reverse().find((o) => open(o.id))?.id ?? null;
}

export function createTugFlow(o: {
  api: TugPlayApi;
  /** A new request id for every start. */
  newId: () => string;
  perfNow: () => number;
  storage: () => Pick<Storage, "getItem" | "setItem">;
  onChange: (state: TugState) => void;
}) {
  let state = CLOSED_TUG;
  let target: TugTarget | null = null;
  let runner: TugRunner | null = null;
  let goAt = 0;
  let settledAt = 0;
  /** An answer of an older read is dropped. */
  let reading = 0;

  const set = (patch: Partial<TugState>) => {
    state = { ...state, ...patch };
    o.onChange(state);
  };

  const load = async (wanted: TugOpponentId | null) => {
    const mine = ++reading;
    set({
      phase: "choosing",
      me: null,
      loadFailed: false,
      selected: wanted,
      error: null,
      game: null,
      result: null,
      failure: null,
      ready: false,
      hold: readHoldPref(o.storage),
    });
    const res = await o.api.mine();
    if (mine !== reading || state.phase !== "choosing") return;
    if (!res.ok) return set({ loadFailed: true });
    const me = res.value.value;
    set({ me, selected: preselect(me.opponents, wanted) });
  };

  const settle = (patch: Partial<TugState>) => {
    settledAt = o.perfNow();
    set({ ...patch, ready: false });
  };

  const send = async () => {
    const { play, mode } = state.game!;
    const res = await o.api.result(play.id, { hold: mode === "hold", input: runner!.input() });
    if (res.ok) settle({ phase: "result", result: res.value.value.play });
    else settle({ phase: "failed", failure: res.code });
  };

  return {
    state: () => state,

    open(next: TugTarget) {
      if (state.phase !== "closed") return;
      target = next;
      void load(next.opponent ?? null);
    },

    /** Nothing closes the sheet from Pay until the answer; a result only after the guard. */
    close() {
      const done = state.phase === "result" || state.phase === "failed";
      if (state.phase !== "choosing" && !(done && state.ready)) return;
      reading += 1;
      set({ ...CLOSED_TUG, hold: state.hold });
    },

    /** "Play again", and "Try again" after a failed read. */
    again() {
      const done = state.phase === "result" || state.phase === "failed";
      if (done ? !state.ready : state.phase !== "choosing" || !state.loadFailed) return;
      void load(state.selected);
    },

    select(id: TugOpponentId) {
      if (state.phase !== "choosing") return;
      const rung = state.me?.opponents.find((x) => x.id === id)?.state;
      if (rung === "open" || rung === "beaten") set({ selected: id, error: null });
    },

    setHold(on: boolean) {
      if (state.phase !== "choosing") return;
      writeHoldPref(o.storage, on);
      set({ hold: on });
    },

    async pay() {
      const { me, selected, phase } = state;
      if (phase !== "choosing" || !me || !selected || !target || payBlock(me)) return;
      const mode: TugMode = state.hold ? "hold" : "tap";
      const body: StartPlayInput = {
        requestId: o.newId(),
        roomId: target.roomId,
        x: target.x,
        y: target.y,
        opponent: selected,
        rulesVersion: TUG_RULES_VERSION,
      };
      const beaten = me.opponents.some((x) => x.id === selected && x.state === "beaten");
      set({ phase: "paying", error: null });
      const res = await o.api.start(body);
      if (!res.ok) return set({ phase: "choosing", error: res.code });
      const { play } = res.value.value;
      if (!tugRules(play.rulesVersion))
        return set({ phase: "choosing", error: "tug_rules_changed" });
      goAt = res.value.receivedAtPerf + TUG_COUNTDOWN_MS;
      runner = createTugRunner(
        { version: play.rulesVersion, opponent: play.opponent, seed: play.seed, mode },
        goAt,
      );
      set({
        phase: "playing",
        game: { play, mode, beaten, match: runner.match(), pulls: 0, countdown: 3 },
      });
    },

    /** The big button went down or up at `at`. */
    press(down: boolean, at: number) {
      if (state.phase === "playing") runner?.press(down, at);
    },

    /** Called every 25 ms or so while a match runs or a result is guarded. */
    tick() {
      const now = o.perfNow();
      if (state.phase === "result" || state.phase === "failed") {
        if (!state.ready && now - settledAt >= RESULT_GUARD_MS) set({ ready: true });
        return;
      }
      if (state.phase !== "playing" || !runner) return;
      runner.advance(now);
      const match = runner.match();
      const countdown = Math.max(0, Math.min(3, Math.ceil((goAt - now) / 1000)));
      const game = state.game!;
      // The screen changes 20 times a second at most.
      if (match.tick === game.match.tick && countdown === game.countdown) return;
      set({ game: { ...game, match, pulls: runner.pulls(), countdown } });
      if (!match.winner) return;
      set({ phase: "sending" });
      void send();
    },
  };
}

export type TugFlow = ReturnType<typeof createTugFlow>;
