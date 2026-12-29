/**
 * One member's tug-of-war sheet (GAM-20, GAM-21): choosing, paying, the live match, sending the input and the result.
 * A plain object, so that it runs in tests without a browser; `useTug` gives it the timer and the DOM input.
 */
import { clockFrom, msUntil } from "@/lib/lottery/clock";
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
import type { BattleFailure, BattleResult, Timed } from "../pet-battle/battle-api";
import type { ResultSender, SendJob } from "./result-sender";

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
  /** `retrying`: no answer yet and another try is coming. `stuck`: the start waits for the member to try again. */
  net: "ok" | "retrying" | "stuck";
  /** "Leave this match?" is asked. */
  leaving: boolean;
  /** "Leave" works: not at once. */
  leaveReady: boolean;
  /** Seconds until the member's last match is over. */
  busySeconds: number | null;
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
  net: "ok",
  leaving: false,
  leaveReady: false,
  busySeconds: null,
  error: null,
  game: null,
  result: null,
  failure: null,
  ready: false,
};

export const RESULT_GUARD_MS = 1000;
export const LEAVE_GUARD_MS = 1000;
/** The waits before a start with a lost answer is sent again; after the last one the member decides. */
const START_WAITS_MS = [1000, 2000, 4000];
/** A start confirmed with less than this left to send the result is not played: countdown, match and a margin. */
export const LATE_START_MS = 28_000;

/** The server may have taken the start: no answer, a server error or an answer that cannot be read. */
const answerLost = (res: BattleFailure): boolean =>
  res.status === null
    ? res.code === "unavailable"
    : res.status >= 500 || (res.status >= 200 && res.status < 300);

/** After a lost answer only these say that no match was started. */
const SETTLES: readonly (number | null)[] = [400, 404, 409, 422];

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
  /** Who plays: one organization's member. */
  owner: string;
  sender: ResultSender;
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
  /** The start that is being sent; `run` changes when it is dropped. */
  let starting: { run: number; body: StartPlayInput; mode: TugMode; beaten: boolean } | null = null;
  let run = 0;
  let retryAt: number | null = null;
  let tries = 0;
  let askedAt = 0;
  let busyAt = 0;
  /** When the last try to send the result is, on `perfNow`. */
  let deadline = 0;
  let unwatch = () => {};

  const set = (patch: Partial<TugState>) => {
    state = { ...state, ...patch };
    o.onChange(state);
  };

  /** Reads `mine` and, where the last match is not over, counts down to its end. */
  const read = async (wanted: TugOpponentId | null) => {
    const mine = ++reading;
    const res = await o.api.mine();
    if (mine !== reading || state.phase !== "choosing") return;
    if (!res.ok) return set({ me: null, loadFailed: true, busySeconds: null });
    const me = res.value.value;
    const clock = clockFrom({ ...res.value, serverNow: me.serverNow });
    // The same test as `payBlock`, so a block always counts down and is read again, at least a second later.
    const busy = me.busyUntil !== null && Date.parse(me.busyUntil) > Date.parse(me.serverNow);
    const left =
      busy && clock ? Math.max(1000, msUntil(me.busyUntil!, clock, o.perfNow()) || 0) : 0;
    busyAt = o.perfNow() + left;
    set({
      me,
      selected: preselect(me.opponents, wanted),
      busySeconds: left > 0 ? Math.ceil(left / 1000) : null,
    });
  };

  const load = (wanted: TugOpponentId | null) => {
    set({ ...CLOSED_TUG, phase: "choosing", selected: wanted, hold: readHoldPref(o.storage) });
    void read(wanted);
  };

  const settle = (patch: Partial<TugState>) => {
    settledAt = o.perfNow();
    set({ ...patch, net: "ok", leaving: false, ready: false });
  };

  const onJob = (job: SendJob) => {
    const { outcome } = job;
    if (!outcome) return set({ net: job.retrying ? "retrying" : "ok" });
    if (outcome.ok) settle({ phase: "result", result: outcome.play });
    else settle({ phase: "failed", failure: outcome.code });
  };

  /** Shows a job of the sender: its match, and its answer or that it is on the way. */
  const watch = (job: SendJob) => {
    unwatch();
    unwatch = o.sender.subscribe(o.owner, onJob);
    settledAt = o.perfNow();
    set({
      ...CLOSED_TUG,
      hold: job.game.mode === "hold",
      phase: "sending",
      game: job.game,
    });
    onJob(job);
  };

  const send = () => {
    const game = state.game!;
    const { play, mode } = game;
    const body: PlayResultInput = { hold: mode === "hold", input: runner!.input() };
    settledAt = o.perfNow();
    set({ phase: "sending", net: "ok", leaving: false, ready: false });
    o.sender.start({ owner: o.owner, game, deadline, send: () => o.api.result(play.id, body) });
    unwatch();
    unwatch = o.sender.subscribe(o.owner, onJob);
  };

  const started = (answer: Timed<TugStartAnswer>, mode: TugMode, beaten: boolean) => {
    const { play, serverNow } = answer.value;
    if (!tugRules(play.rulesVersion))
      return set({ phase: "choosing", net: "ok", leaving: false, error: "tug_rules_changed" });
    const clock = clockFrom({ ...answer, serverNow });
    const left = clock ? msUntil(play.resultUntil, clock, o.perfNow()) : NaN;
    // The server's time has run since the first try.
    if (play.status !== "running" || !(left >= LATE_START_MS))
      return settle({ phase: "failed", failure: "late_start" });
    deadline = o.perfNow() + left;
    goAt = answer.receivedAtPerf + TUG_COUNTDOWN_MS;
    runner = createTugRunner(
      { version: play.rulesVersion, opponent: play.opponent, seed: play.seed, mode },
      goAt,
    );
    set({
      phase: "playing",
      net: "ok",
      game: { play, mode, beaten, match: runner.match(), pulls: 0, countdown: 3 },
    });
  };

  const sendStart = async () => {
    const sent = starting!;
    retryAt = null;
    const res = await o.api.start(sent.body);
    if (sent.run !== run) return;
    if (res.ok) {
      starting = null;
      return started(res.value, sent.mode, sent.beaten);
    }
    const unconfirmed = state.net !== "ok" || tries > 0;
    if (unconfirmed ? SETTLES.includes(res.status) : !answerLost(res)) {
      starting = null;
      set({ phase: "choosing", net: "ok", leaving: false, error: res.code });
      if (res.code === "already_playing" || res.code === "opponent_locked")
        void read(state.selected);
      return;
    }
    const wait = START_WAITS_MS[tries];
    if (wait === undefined) return set({ net: "stuck" });
    tries += 1;
    retryAt = o.perfNow() + wait;
    set({ net: "retrying" });
  };

  /** Ends what the sheet itself runs; a result being sent goes on in the sender. */
  const shut = () => {
    reading += 1;
    run += 1;
    starting = null;
    retryAt = null;
    runner = null;
    unwatch();
    unwatch = () => {};
    set({ ...CLOSED_TUG, hold: state.hold });
  };

  /** A match or a start that may be running: leaving it is asked. */
  const atStake = () =>
    state.phase === "playing" || (state.phase === "paying" && state.net !== "ok");

  const ask = () => {
    if (!atStake() || state.leaving) return;
    askedAt = o.perfNow();
    // The big button goes away with its pointer still down.
    runner?.press(false, askedAt);
    set({ leaving: true, leaveReady: false });
  };

  const stay = () => {
    if (state.leaving) set({ leaving: false, leaveReady: false });
  };

  return {
    state: () => state,

    open(next: TugTarget) {
      if (state.phase !== "closed") return;
      target = next;
      // A result of this member that was not seen comes first: no new start while it is sent.
      const job = o.sender.job(o.owner);
      if (job) watch(job);
      else load(next.opponent ?? null);
    },

    /**
     * Close and Escape. A match that runs is never left by them: they ask, and on the question they keep playing. A
     * result can be closed after the guard, also while it is still being sent.
     */
    close() {
      const done = state.phase === "result" || state.phase === "failed";
      if (state.leaving) return stay();
      if (atStake()) return ask();
      if (state.phase !== "choosing" && !((done || state.phase === "sending") && state.ready))
        return;
      if (done) o.sender.clear(o.owner);
      shut();
    },

    ask,
    stay,

    /** The member gives the match up: nothing is sent. */
    leave() {
      if (state.leaving && state.leaveReady) shut();
    },

    /** The page of the sheet goes away. */
    drop() {
      if (state.phase !== "closed") shut();
    },

    /** "Try again" after a start that nothing answered. */
    retry() {
      if (state.phase !== "paying" || state.net !== "stuck") return;
      set({ net: "retrying" });
      void sendStart();
    },

    /** "Play again", and "Try again" after a failed read. */
    again() {
      const done = state.phase === "result" || state.phase === "failed";
      if (done ? !state.ready : state.phase !== "choosing" || !state.loadFailed) return;
      if (done) o.sender.clear(o.owner);
      unwatch();
      load(state.selected);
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
      // Another sheet of this member is still sending a result (D261).
      const unsent = o.sender.job(o.owner);
      if (unsent && !unsent.outcome) return;
      const mode: TugMode = state.hold ? "hold" : "tap";
      starting = {
        run: ++run,
        // Built once: every re-send is this body, so the server takes the fee once.
        body: {
          requestId: o.newId(),
          roomId: target.roomId,
          x: target.x,
          y: target.y,
          opponent: selected,
          rulesVersion: TUG_RULES_VERSION,
        },
        mode,
        beaten: me.opponents.some((x) => x.id === selected && x.state === "beaten"),
      };
      tries = 0;
      reading += 1;
      set({ phase: "paying", net: "ok", error: null });
      await sendStart();
    },

    /** The big button went down or up at `at`. */
    press(down: boolean, at: number) {
      if (state.phase === "playing") runner?.press(down, at);
    },

    /** Called every 25 ms or so while something of the sheet waits for the clock. */
    tick() {
      const now = o.perfNow();
      if (state.leaving && !state.leaveReady && now - askedAt >= LEAVE_GUARD_MS)
        set({ leaveReady: true });
      if (state.phase === "choosing" && state.busySeconds !== null) {
        const seconds = Math.ceil((busyAt - now) / 1000);
        if (seconds === state.busySeconds) return;
        if (seconds > 0) return set({ busySeconds: seconds });
        set({
          busySeconds: null,
          error: state.error === "already_playing" ? null : state.error,
        });
        void read(state.selected);
        return;
      }
      if (state.phase === "sending" || state.phase === "result" || state.phase === "failed") {
        if (!state.ready && now - settledAt >= RESULT_GUARD_MS) set({ ready: true });
        return;
      }
      if (state.phase === "paying" && retryAt !== null && now >= retryAt) void sendStart();
      if (state.phase !== "playing" || !runner) return;
      runner.advance(now);
      const match = runner.match();
      const countdown = Math.max(0, Math.min(3, Math.ceil((goAt - now) / 1000)));
      const game = state.game!;
      // The screen changes 20 times a second at most.
      if (match.tick === game.match.tick && countdown === game.countdown) return;
      set({ game: { ...game, match, pulls: runner.pulls(), countdown } });
      if (match.winner) send();
    },
  };
}

export type TugFlow = ReturnType<typeof createTugFlow>;
