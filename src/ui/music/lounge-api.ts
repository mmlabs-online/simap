import type { ApiFetch } from "@/lib/api/fetch";
import type { MusicStateDto } from "@/lib/music/types";
import { apiCall } from "../mapItems/map-items-api";
import { validState, type RoomMusicResult } from "./room-music-api";

/** Queue calls of a lounge (PRE-15). Each resolves to the new state and never throws. */
export function createLoungeApi(fetcher: ApiFetch) {
  const call = (
    roomId: string,
    path: string,
    method: "POST" | "DELETE",
    body?: unknown,
  ): Promise<RoomMusicResult<MusicStateDto>> =>
    apiCall<MusicStateDto>(
      fetcher,
      `/api/rooms/${encodeURIComponent(roomId)}/music/queue${path}`,
      body === undefined
        ? { method }
        : { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
      async (res) => {
        const b: unknown = await res.json();
        return validState(b) ? { ok: true, value: b } : { ok: false, code: "internal" };
      },
    );

  return {
    add: (roomId: string, trackId: string) => call(roomId, "", "POST", { trackId }),
    remove: (roomId: string, itemId: string) =>
      call(roomId, `/${encodeURIComponent(itemId)}`, "DELETE"),
  };
}

export type LoungeApi = ReturnType<typeof createLoungeApi>;
