/**
 * A made-up server for the tug-of-war demo: the real rules (`tugReplay`), no sign-in, no database and no network. All
 * five opponents are always open and the balance never runs out. `state` shows other sheets for screenshots:
 * `ladder|beaten|poor|event|refused|failed`.
 */
import { tugReplay, type TugMode } from "@/lib/tug/match";
import type { TugMyState, TugPlayStatus } from "@/lib/tug/play";
import { playTimes } from "@/lib/tug/play";
import { TUG_FEE, TUG_OPPONENTS, type TugOpponentId } from "@/lib/tug/rules";
import type { BattleResult } from "@/ui/pet-battle/battle-api";
import type { TugPlayApi } from "@/ui/tug/play-flow";

const LATENCY_MS = 300;
const BALANCE = 500;

/** A finished match as the server replayed it. */
export type DemoMatch = {
  version: number;
  opponent: TugOpponentId;
  seed: number;
  mode: TugMode;
  input: number[];
};

type Play = { opponent: TugOpponentId; seed: number; version: number; reward: number };

export function createDemoTugApi(
  o: {
    state?: string;
    latencyMs?: number;
    /** 0 up to 1. */
    random?: () => number;
    onMatch?: (match: DemoMatch) => void;
  } = {},
): TugPlayApi {
  const state = o.state ?? "open";
  const random = o.random ?? Math.random;
  const plays = new Map<string, Play>();
  let count = 0;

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
        state === "beaten" || (state === "ladder" && i === 0)
          ? "beaten"
          : state !== "ladder" || i === 1
            ? "open"
            : "locked",
    }));

  return {
    mine: () =>
      later(() =>
        answer<TugMyState>({
          serverNow: new Date().toISOString(),
          enabled: true,
          pointsOn: true,
          eventRunning: state === "event",
          canPlay: true,
          balance: state === "poor" ? 20 : BALANCE,
          fee: TUG_FEE,
          busyUntil: null,
          opponents: opponents(),
        }),
      ),
    start: (input) =>
      later(() => {
        if (state === "refused") return { ok: false, code: "machine_busy", status: 409 };
        const id = `demo-${++count}`;
        const reward = TUG_OPPONENTS.find((x) => x.id === input.opponent)!.reward;
        const seed = Math.floor(random() * 0x1_0000_0000);
        const version = input.rulesVersion;
        plays.set(id, { opponent: input.opponent, seed, version, reward });
        const startedAt = new Date();
        const { matchEndsAt, resultUntil } = playTimes(startedAt);
        const status: TugPlayStatus = "running";
        return answer({
          serverNow: startedAt.toISOString(),
          play: {
            id,
            opponent: input.opponent,
            status,
            rulesVersion: version,
            seed,
            startedAt: startedAt.toISOString(),
            matchEndsAt: matchEndsAt.toISOString(),
            resultUntil: resultUntil.toISOString(),
            fee: TUG_FEE,
            reward,
          },
        });
      }),
    result: (id, body) =>
      later(() => {
        if (state === "failed") return { ok: false, code: "unavailable", status: 503 };
        const play = plays.get(id);
        if (!play) return { ok: false, code: "not_found", status: 404 };
        const { opponent, seed, version, reward } = play;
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
