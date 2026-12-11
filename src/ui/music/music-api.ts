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

/**
 * `POST` of a raw audio file. An aborted request resolves to `cancelled`, an access error to its code, a network
 * failure to `unavailable`, a refusal to its error code; `read` turns a 2xx body into the value (a throw is `internal`).
 */
export async function sendAudio<T>(
  fetcher: ApiFetch,
  path: string,
  file: File,
  contentType: string,
  signal: AbortSignal,
  read: (res: Response) => Promise<MusicResult<T>>,
): Promise<MusicResult<T>> {
  let res: Response;
  try {
    res = await fetcher(path, {
      method: "POST",
      headers: { "content-type": contentType },
      body: file,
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
    return await read(res);
  } catch {
    return fail("internal");
  }
}

/** Music library calls through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createMusicApi(fetcher: ApiFetch) {
  const readTrack = async (res: Response): Promise<MusicResult<MusicTrackDto>> => {
    const body = (await res.json()) as Partial<MusicTrackDto> | null;
    return body &&
      typeof body.id === "string" &&
      typeof body.title === "string" &&
      typeof body.hidden === "boolean"
      ? { ok: true, value: body as MusicTrackDto }
      : fail("internal");
  };
  const sendJson = (path: string, method: "PATCH" | "PUT", body: unknown) =>
    apiCall<MusicTrackDto>(
      fetcher,
      path,
      { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
      readTrack,
    );
  const trackPath = (id: string) => `/api/music/tracks/${encodeURIComponent(id)}`;

  return {
    /** `PATCH /api/music/tracks/<id>` with only the changed fields (artist `""` clears it). */
    rename: (id: string, patch: { title?: string; artist?: string }) =>
      sendJson(trackPath(id), "PATCH", patch),

    /** `DELETE /api/music/tracks/<id>`: permanent; the body is not required, only a 2xx. */
    remove: (id: string) =>
      apiCall<{ id: string }>(fetcher, trackPath(id), { method: "DELETE" }, async (res) => {
        const body = (await res.json().catch(() => null)) as { id?: unknown } | null;
        return { ok: true, value: { id: typeof body?.id === "string" ? body.id : id } };
      }),

    /** `PUT /api/music/tracks/<id>/hidden`. */
    setHidden: (id: string, hidden: boolean) =>
      sendJson(`${trackPath(id)}/hidden`, "PUT", { hidden }),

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
      return sendAudio(
        fetcher,
        `/api/music/tracks?${args.query.toString()}`,
        args.file,
        contentType,
        signal,
        async (res) => ({ ok: true, value: (await res.json()) as MusicTrackDto }),
      );
    },
  };
}

export type MusicApi = ReturnType<typeof createMusicApi>;
