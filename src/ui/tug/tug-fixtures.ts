/** Made-up states of the tug-of-war sheet, for tests. */
import { createTugMatch, type TugMode } from "@/lib/tug/match";
import type { TugMyState } from "@/lib/tug/play";
import { TUG_OPPONENTS, type TugOpponentId } from "@/lib/tug/rules";
import type { TugGame } from "./play-flow";

export const TARGET = { roomId: "22222222-2222-4222-8222-222222222222", x: 3, y: 4 };

export const ME: TugMyState = {
  serverNow: "2026-12-29T00:00:00.000Z",
  enabled: true,
  pointsOn: true,
  eventRunning: false,
  canPlay: true,
  balance: 500,
  fee: 50,
  busyUntil: null,
  opponents: TUG_OPPONENTS.map(({ id, reward }) => ({ id, reward, state: "open" })),
};

export function game(
  o: { opponent?: TugOpponentId; mode?: TugMode; tick?: number; countdown?: number } = {},
): TugGame {
  const opponent = o.opponent ?? "buffalo";
  const mode = o.mode ?? "tap";
  const match = createTugMatch({ version: 1, opponent, seed: 7, mode });
  return {
    play: {
      id: "play-1",
      opponent,
      status: "running",
      rulesVersion: 1,
      seed: 7,
      startedAt: "",
      matchEndsAt: "",
      resultUntil: "",
      fee: 50,
      reward: 100,
    },
    mode,
    beaten: false,
    match: { ...match, tick: o.tick ?? 0 },
    pulls: 0,
    countdown: o.countdown ?? 0,
  };
}
