import type { ApiFetch } from "@/lib/api/fetch";
import type { MusicStateDto } from "@/lib/music/types";
import { apiCall } from "../mapItems/map-items-api";
import { validState, type RoomMusicResult } from "./room-music-api";

/** Admin control and playlist calls of one room's jukebox (PRE-14). Each resolves to the new state and never throws. */
export function createJukeboxApi(fetcher: ApiFetch) {
  const call = (
    roomId: string,
    path: string,
    method: "POST" | "PUT" | "DELETE",
    body?: unknown,
  ): Promise<RoomMusicResult<MusicStateDto>> =>
    apiCall<MusicStateDto>(
      fetcher,
      `/api/rooms/${encodeURIComponent(roomId)}/music${path}`,
      body === undefined
        ? { method }
        : { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
      async (res) => {
        const b: unknown = await res.json();
        return validState(b) ? { ok: true, value: b } : { ok: false, code: "internal" };
      },
    );

  return {
    play: (roomId: string) => call(roomId, "/play", "POST"),
    pause: (roomId: string) => call(roomId, "/pause", "POST"),
    /** `trackId` is the track the Admin saw as current. */
    skip: (roomId: string, trackId: string) => call(roomId, "/skip", "POST", { trackId }),
    pick: (roomId: string, currentTrackId: string | null, trackId: string) =>
      call(roomId, "/pick", "POST", { currentTrackId, trackId }),
    add: (roomId: string, trackId: string) => call(roomId, "/playlist", "POST", { trackId }),
    remove: (roomId: string, trackId: string) =>
      call(roomId, `/playlist/${encodeURIComponent(trackId)}`, "DELETE"),
    reorder: (roomId: string, trackIds: string[]) =>
      call(roomId, "/playlist/order", "PUT", { trackIds }),
  };
}

export type JukeboxApi = ReturnType<typeof createJukeboxApi>;
