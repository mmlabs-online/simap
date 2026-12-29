/**
 * A made-up server for the tug-of-war demo: the real rules (`tugReplay`), no sign-in, no database and no network. All
 * five opponents are always open and the balance never runs out. `state` shows other sheets for screenshots:
 * `ladder|beaten|poor|event|refused|failed`, and a bad network or an old page: `lost-start` (the first answer of a start
 * is lost), `late-start` (lost, and the next one is too late to play), `lost-result` (two 503s first), `no-result`,
 * `outdated` and `busy` (the last match is not over, on the first read).
 */
import { tugReplay, type TugMode } from "@/lib/tug/match";
import {
  playTimes,
  type TugMyState,
  type TugPlayStatus,
  type TugStartAnswer,
} from "@/lib/tug/play";
import { TUG_FEE, TUG_OPPONENTS, type TugOpponentId } from "@/lib/tug/rules";
import type { BattleResult } from "@/ui/pet-battle/battle-api";
import type { TugPlayApi } from "@/ui/tug/play-flow";

const LATENCY_MS = 300;
const BALANCE = 500;
const BUSY_MS = 8000;

/** A finished match as the server replayed it. */
export type DemoMatch = {
  version: number;
  opponent: TugOpponentId;
  seed: number;
  mode: TugMode;
  input: number[];
};

type Play = {
  answer: TugStartAnswer["play"];
  /** How often its result was asked for. */
  tries: number;
};

const LOST = { ok: false, code: "unavailable", status: null } as const;

export function createDemoTugApi(
  o: {
    /** A function is read at every call. */
    state?: string | (() => string);
    latencyMs?: number;
    /** 0 up to 1. */
    random?: () => number;
    onMatch?: (match: DemoMatch) => void;
  } = {},
): TugPlayApi {
  const given = o.state ?? "open";
  const state = typeof given === "function" ? given : () => given;
  const random = o.random ?? Math.random;
  const plays = new Map<string, Play>();
  /** Request id to play id. */
  const requests = new Map<string, string>();
  let count = 0;
  let busyShown = false;

  const answer = <T>(value: T): BattleResult<T> => {
    const now = performance.now();
    return { ok: true, value: { value, sentAtPerf: now, receivedAtPerf: now } };
  };
  const later = <T>(make: () => BattleResult<T>): Promise<BattleResult<T>> =>
    new Promise((resolve) => setTimeout(() => resolve(make()), o.latencyMs ?? LATENCY_MS));

  const opponents = (): TugMyState["opponents"] =>
    TUG_OPPONENTS.map(({ id, reward }, i) => ({
      id,
      reward,
      state:
        state() === "beaten" || (state() === "ladder" && i === 0)
          ? "beaten"
          : state() !== "ladder" || i === 1
            ? "open"
            : "locked",
    }));

  const make = (opponent: TugOpponentId, rulesVersion: number): TugStartAnswer["play"] => {
    const startedAt = new Date();
    const { matchEndsAt, resultUntil } = playTimes(startedAt);
    const status: TugPlayStatus = "running";
    const play = {
      id: `demo-${++count}`,
      opponent,
      status,
      rulesVersion,
      seed: Math.floor(random() * 0x1_0000_0000),
      startedAt: startedAt.toISOString(),
      matchEndsAt: matchEndsAt.toISOString(),
      resultUntil: resultUntil.toISOString(),
      fee: TUG_FEE,
      reward: TUG_OPPONENTS.find((x) => x.id === opponent)!.reward,
    };
    plays.set(play.id, { answer: play, tries: 0 });
    return play;
  };

  return {
    mine: () =>
      later(() => {
        const busy = state() === "busy" && !busyShown;
        if (busy) busyShown = true;
        return answer<TugMyState>({
          serverNow: new Date().toISOString(),
          enabled: true,
          pointsOn: true,
          eventRunning: state() === "event",
          canPlay: true,
          balance: state() === "poor" ? 20 : BALANCE,
          fee: TUG_FEE,
          busyUntil: busy ? new Date(Date.now() + BUSY_MS).toISOString() : null,
          opponents: opponents(),
        });
      }),
    start: (input) =>
      later<TugStartAnswer>(() => {
        if (state() === "refused") return { ok: false, code: "machine_busy", status: 409 };
        if (state() === "outdated") return { ok: false, code: "tug_rules_changed", status: 409 };
        const known = requests.get(input.requestId);
        const play = known ? plays.get(known)!.answer : make(input.opponent, input.rulesVersion);
        requests.set(input.requestId, play.id);
        if (!known && (state() === "lost-start" || state() === "late-start")) return LOST;
        // `late-start`: the server's time is near the end of the time to send a result.
        const now = state() === "late-start" ? Date.parse(play.resultUntil) - 10_000 : Date.now();
        return answer({ serverNow: new Date(now).toISOString(), play });
      }),
    result: (id, body) =>
      later(() => {
        if (state() === "failed") return { ok: false, code: "play_closed", status: 409 };
        const down = { ok: false, code: "unavailable", status: 503 } as const;
        if (state() === "no-result") return down;
        const play = plays.get(id);
        if (!play) return { ok: false, code: "not_found", status: 404 };
        play.tries += 1;
        if (state() === "lost-result" && play.tries <= 2) return down;
        const { opponent, seed, rulesVersion: version, reward } = play.answer;
        const mode: TugMode = body.hold ? "hold" : "tap";
        const replay = tugReplay({ version, opponent, seed, mode, input: body.input });
        if (!replay.ok) return { ok: false, code: replay.error, status: 422 };
        o.onMatch?.({ version, opponent, seed, mode, input: body.input as number[] });
        const won = replay.winner === "member";
        const beaten = opponents().some((x) => x.id === opponent && x.state === "beaten");
        return answer({
          play: {
            id,
            opponent,
            status: won ? ("won" as const) : ("lost" as const),
            reward: won ? reward : 0,
            rewardPaid: won && !beaten,
          },
        });
      }),
  };
}
