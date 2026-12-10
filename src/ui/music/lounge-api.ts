import type { ApiFetch } from "@/lib/api/fetch";
import { contentTypeFor } from "@/lib/music/format";
import type { LoungeUploadDto, MusicStateDto } from "@/lib/music/types";
import { apiCall } from "../mapItems/map-items-api";
import { sendAudio } from "./music-api";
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
    /** `POST .../queue/upload?<query>` with the MP3 as the body. An aborted request resolves to `cancelled`. */
    upload: async (
      roomId: string,
      args: { file: File; query: URLSearchParams },
      signal: AbortSignal,
    ): Promise<RoomMusicResult<LoungeUploadDto>> => {
      if (contentTypeFor(args.file.name) !== "audio/mpeg")
        return { ok: false, code: "audio_invalid" };
      return sendAudio<LoungeUploadDto>(
        fetcher,
        `/api/rooms/${encodeURIComponent(roomId)}/music/queue/upload?${args.query.toString()}`,
        args.file,
        "audio/mpeg",
        signal,
        async (res) => {
          const b = (await res.json()) as {
            track?: { id?: unknown; title?: unknown };
            state?: unknown;
          } | null;
          const okTrack = typeof b?.track?.id === "string" && typeof b.track.title === "string";
          const state = b?.state ?? null;
          return okTrack && (state === null || validState(state))
            ? { ok: true, value: { track: b!.track, state } as LoungeUploadDto }
            : { ok: false, code: "internal" };
        },
      );
    },
  };
}

export type LoungeApi = ReturnType<typeof createLoungeApi>;
