import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { contentTypeFor } from "@/lib/music/format";
import type { MusicLibraryDto, MusicTrackDto } from "@/lib/music/types";
import { apiCall, type MapItemsResult } from "../mapItems/map-items-api";

export type MusicResult<T> = MapItemsResult<T>;

const fail = (code: string): { ok: false; code: string } => ({ ok: false, code });

/** The code of an error body; a 413 with an unreadable body (a proxy cut-off) reads as too large. */
async function errorCode(res: Response): Promise<string> {
  try {
    const code = ((await res.json()) as { error?: { code?: unknown } } | null)?.error?.code;
    if (typeof code === "string") return code;
  } catch {
    // unreadable body
  }
  return res.status === 413 ? "audio_too_large" : "internal";
}

/** Music library calls through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createMusicApi(fetcher: ApiFetch) {
  return {
    load: () =>
      apiCall<MusicLibraryDto>(fetcher, "/api/music/tracks", { method: "GET" }, async (res) => {
        const body = (await res.json()) as Partial<MusicLibraryDto> | null;
        return body &&
          Array.isArray(body.tracks) &&
          typeof body.usedBytes === "number" &&
          typeof body.limitBytes === "number"
          ? { ok: true, value: body as MusicLibraryDto }
          : fail("internal");
      }),

    /** `POST /api/music/tracks?<query>` with the file as the body. An aborted request resolves to `cancelled`. */
    upload: async (
      args: { file: File; query: URLSearchParams },
      signal: AbortSignal,
    ): Promise<MusicResult<MusicTrackDto>> => {
      const contentType = contentTypeFor(args.file.name);
      if (!contentType) return fail("audio_invalid");
      let res: Response;
      try {
        res = await fetcher(`/api/music/tracks?${args.query.toString()}`, {
          method: "POST",
          headers: { "content-type": contentType },
          body: args.file,
          signal,
        });
      } catch (e) {
        if (signal.aborted) return fail("cancelled");
        if (e instanceof ApiAccessError) {
          return fail(e.code === "signed_out" ? "unauthenticated" : e.code);
        }
        return fail("unavailable");
      }
      if (!res.ok) return fail(await errorCode(res));
      try {
        return { ok: true, value: (await res.json()) as MusicTrackDto };
      } catch {
        return fail("internal");
      }
    },
  };
}

export type MusicApi = ReturnType<typeof createMusicApi>;
