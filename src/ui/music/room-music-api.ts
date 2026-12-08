import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type { MusicStateDto } from "@/lib/music/types";
import { apiCall, type MapItemsResult } from "../mapItems/map-items-api";

export type RoomMusicResult<T> = MapItemsResult<T>;

/** A state read with the local (perf) times that bracket the request, for the offset maths (`anchorFrom`). */
export type TimedMusicState = { state: MusicStateDto; sentAtPerf: number; receivedAtPerf: number };

const fail = (code: string): { ok: false; code: string } => ({ ok: false, code });

const isTrack = (t: unknown): boolean =>
  typeof t === "object" &&
  t !== null &&
  typeof (t as { id?: unknown }).id === "string" &&
  typeof (t as { durationMs?: unknown }).durationMs === "number";

export function validState(b: unknown): b is MusicStateDto {
  if (typeof b !== "object" || b === null) return false;
  const s = b as Record<string, unknown>;
  return (
    typeof s.roomId === "string" &&
    (s.status === "stopped" || s.status === "playing" || s.status === "paused") &&
    typeof s.serverTimeMs === "number" &&
    (s.track === null || isTrack(s.track)) &&
    (s.source !== "lounge" || Array.isArray(s.queue))
  );
}

/** The room music state and the bearer audio fetch of the listening client (PRE-13). Every method resolves and never throws. */
export function createRoomMusicApi(fetcher: ApiFetch, now: () => number = () => performance.now()) {
  return {
    /** `source` may be any string (a later source type must not fail the read). */
    read: async (roomId: string): Promise<RoomMusicResult<TimedMusicState>> => {
      const sentAtPerf = now();
      return apiCall<TimedMusicState>(
        fetcher,
        `/api/rooms/${encodeURIComponent(roomId)}/music`,
        { method: "GET" },
        async (res) => {
          const body: unknown = await res.json();
          const receivedAtPerf = now();
          return validState(body)
            ? { ok: true, value: { state: body, sentAtPerf, receivedAtPerf } }
            : fail("internal");
        },
      );
    },

    /** The whole track file as a blob. An aborted request resolves to `cancelled`. */
    audio: async (trackId: string, signal: AbortSignal): Promise<RoomMusicResult<Blob>> => {
      let res: Response;
      try {
        res = await fetcher(`/api/music/tracks/${encodeURIComponent(trackId)}/audio`, { signal });
      } catch (e) {
        if (signal.aborted) return fail("cancelled");
        if (e instanceof ApiAccessError) {
          return fail(e.code === "signed_out" ? "unauthenticated" : e.code);
        }
        return fail("unavailable");
      }
      if (!res.ok) {
        try {
          const code = ((await res.json()) as { error?: { code?: unknown } } | null)?.error?.code;
          return fail(typeof code === "string" ? code : "internal");
        } catch {
          return fail("internal");
        }
      }
      try {
        return { ok: true, value: await res.blob() };
      } catch {
        return fail(signal.aborted ? "cancelled" : "internal");
      }
    },
  };
}

export type RoomMusicApi = ReturnType<typeof createRoomMusicApi>;
