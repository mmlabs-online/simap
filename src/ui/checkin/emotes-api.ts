import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { parseRetryAfter } from "@/lib/chat/composer";
import { isEmote, type Emote, type EmoteDto, type RoomEmotesResponse } from "@/lib/realtime/emotes";

/** `retryAfterS` is set only on a 429 (seconds, from `Retry-After`). */
export type EmotesResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: string; retryAfterS?: number };

const fail = (code: string): { ok: false; code: string; retryAfterS?: number } => ({
  ok: false,
  code,
});
const isObject = (b: unknown): b is Record<string, unknown> => typeof b === "object" && b !== null;

async function failure(res: Response) {
  let code = "internal";
  try {
    const c = ((await res.json()) as { error?: { code?: unknown } } | null)?.error?.code;
    if (typeof c === "string") code = c;
  } catch {
    // keep "internal"
  }
  const out = fail(code);
  if (res.status === 429) out.retryAfterS = parseRetryAfter(res.headers.get("retry-after"));
  return out;
}

const isDto = (e: unknown): e is EmoteDto =>
  isObject(e) &&
  typeof e.memberId === "string" &&
  isEmote(e.emote) &&
  typeof e.seq === "number" &&
  typeof e.remainingMs === "number";

function emotesOf(b: unknown): EmotesResult<RoomEmotesResponse> {
  return isObject(b) &&
    typeof b.roomId === "string" &&
    Array.isArray(b.emotes) &&
    b.emotes.every(isDto)
    ? { ok: true, value: b as unknown as RoomEmotesResponse }
    : fail("internal");
}

const ownOf = (b: unknown): EmotesResult<EmoteDto> =>
  isDto(b) ? { ok: true, value: b } : fail("internal");

/**
 * Room emote calls through the one bearer `apiFetch`. Every method resolves to a result and never throws; none retries
 * itself. The write is safe to re-send once on 401/403 because the route returns auth codes from `withAuth` before any
 * side effect (R7).
 */
export function createEmotesApi(fetcher: ApiFetch) {
  async function call<T>(
    path: string,
    init: RequestInit,
    read: (body: unknown) => EmotesResult<T>,
  ): Promise<EmotesResult<T>> {
    let res: Response;
    try {
      res = await fetcher(path, init);
    } catch (e) {
      if (e instanceof ApiAccessError) {
        return fail(e.code === "signed_out" ? "unauthenticated" : e.code);
      }
      return fail("unavailable");
    }
    if (!res.ok) return failure(res);
    try {
      return read(await res.json());
    } catch {
      return fail("internal");
    }
  }

  return {
    read: (roomId: string) =>
      call(`/api/rooms/${encodeURIComponent(roomId)}/emotes`, { method: "GET" }, emotesOf),
    send: (roomId: string, emote: Emote) =>
      call(
        `/api/rooms/${encodeURIComponent(roomId)}/emote`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ emote }),
        },
        ownOf,
      ),
  };
}

export type EmotesApi = ReturnType<typeof createEmotesApi>;
