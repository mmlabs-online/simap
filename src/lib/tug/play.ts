/** GAM-20: the times of a tug-of-war play and the answers of its API. Pure code. */
import {
  TUG_COUNTDOWN_MS,
  TUG_MATCH_TICKS,
  TUG_OPPONENTS,
  TUG_TICK_MS,
  type TugOpponentId,
} from "@/lib/tug/rules";
import type { TugRung } from "@/lib/tug/ladder";

/** The countdown and the longest match. From here the machine and the member are free. */
export const TUG_MATCH_MS = TUG_COUNTDOWN_MS + TUG_MATCH_TICKS * TUG_TICK_MS;
/** How long after the match a result is still accepted. */
export const TUG_RESULT_MS = 120_000;
/** How long a win shows on the map. */
export const TUG_WIN_SHOW_MS = 5000;

export function playTimes(start: Date): { matchEndsAt: Date; resultUntil: Date } {
  const end = start.getTime() + TUG_MATCH_MS;
  return { matchEndsAt: new Date(end), resultUntil: new Date(end + TUG_RESULT_MS) };
}

/** Whether a match of `endTick` ticks could not yet have been played at `now`. */
export function sentTooEarly(startedAt: Date, endTick: number, now: Date): boolean {
  return now.getTime() < startedAt.getTime() + TUG_COUNTDOWN_MS + endTick * TUG_TICK_MS;
}

export function opponentByNo(no: number): (typeof TUG_OPPONENTS)[number] | null {
  return TUG_OPPONENTS.find((o) => o.no === no) ?? null;
}

export type TugPlayStatus = "running" | "won" | "lost" | "unfinished";

/** The answer of `POST /api/tug/plays`; only the start's own request id gets the seed. */
export type TugStartAnswer = {
  serverNow: string;
  play: {
    id: string;
    opponent: TugOpponentId;
    status: TugPlayStatus;
    rulesVersion: number;
    seed: number;
    startedAt: string;
    matchEndsAt: string;
    resultUntil: string;
    fee: number;
    reward: number;
  };
};

/** The answer of `POST /api/tug/plays/[id]/result`. */
export type TugResultAnswer = {
  play: {
    id: string;
    opponent: TugOpponentId;
    status: "won" | "lost";
    reward: number;
    rewardPaid: boolean;
  };
};

/** The answer of `GET /api/tug?roomId=`: no play id, seed, input or loss (GAM-21, GAM-22). */
export type TugRoomState = {
  serverNow: string;
  enabled: boolean;
  pointsOn: boolean;
  eventRunning: boolean;
  machines: {
    x: number;
    y: number;
    player: { memberId: string; name: string; opponent: TugOpponentId; until: string } | null;
  }[];
  wins: {
    x: number;
    y: number;
    memberId: string;
    name: string;
    opponent: TugOpponentId;
    at: string;
  }[];
};

/** The answer of `GET /api/tug/me`. */
export type TugMyState = {
  serverNow: string;
  enabled: boolean;
  pointsOn: boolean;
  eventRunning: boolean;
  canPlay: boolean;
  /** Null with cookies off or without a member row. */
  balance: number | null;
  fee: number;
  busyUntil: string | null;
  opponents: { id: TugOpponentId; reward: number; state: TugRung }[];
};
