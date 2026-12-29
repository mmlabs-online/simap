/** The room's tug-of-war read over `apiFetch` (GAM-21). Resolves and never throws. */
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type { TugRoomState } from "@/lib/tug/play";
import { TUG_OPPONENTS } from "@/lib/tug/rules";
import type { BattleFailure, BattleResult } from "../pet-battle/battle-api";

export type RoomTugApi = {
  room: (roomId: string, signal?: AbortSignal) => Promise<BattleResult<TugRoomState>>;
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isStr = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** A machine tile with who and against whom. */
const isEntry = (v: unknown): v is Record<string, unknown> =>
  isObj(v) && isStr(v.memberId) && isStr(v.name) && TUG_OPPONENTS.some((o) => o.id === v.opponent);

const isRoomState = (v: unknown): boolean =>
  isObj(v) &&
  isStr(v.serverNow) &&
  typeof v.enabled === "boolean" &&
  typeof v.pointsOn === "boolean" &&
  typeof v.eventRunning === "boolean" &&
  Array.isArray(v.machines) &&
  v.machines.every((m: unknown) => {
    if (!isObj(m) || !isNum(m.x) || !isNum(m.y)) return false;
    return m.player === null || (isEntry(m.player) && isStr(m.player.until));
  }) &&
  Array.isArray(v.wins) &&
  v.wins.every((w: unknown) => isEntry(w) && isNum(w.x) && isNum(w.y) && isStr(w.at));

const fail = (code: string, status: number | null): BattleFailure => ({ ok: false, code, status });

export function createRoomTugApi(
  fetcher: ApiFetch,
  perfNow: () => number = () => performance.now(),
): RoomTugApi {
  return {
    async room(roomId, signal) {
      const sentAtPerf = perfNow();
      try {
        const res = await fetcher(`/api/tug?roomId=${encodeURIComponent(roomId)}`, {
          method: "GET",
          signal,
        });
        if (!res.ok) return fail("internal", res.status);
        const body: unknown = await res.json();
        return isRoomState(body)
          ? {
              ok: true,
              value: { value: body as TugRoomState, sentAtPerf, receivedAtPerf: perfNow() },
            }
          : fail("internal", res.status);
      } catch (e) {
        return fail(e instanceof ApiAccessError ? e.code : "unavailable", null);
      }
    },
  };
}
