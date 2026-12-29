import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { parseRetryAfter } from "@/lib/chat/composer";
import type { PositionWrite } from "@/lib/realtime/position-queue";
import type { RoomPositionsResponse } from "@/lib/realtime/positions";

/** `retryAfterS` is set only on a 429 (seconds, from `Retry-After`). */
export type PositionsResult<T> =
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

function positionsOf(b: unknown): PositionsResult<RoomPositionsResponse> {
  return isObject(b) &&
    typeof b.roomId === "string" &&
    Array.isArray(b.positions) &&
    b.positions.every(
      (p) =>
        isObject(p) &&
        typeof p.memberId === "string" &&
        typeof p.x === "number" &&
        typeof p.y === "number" &&
        typeof p.sit === "boolean",
    )
    ? { ok: true, value: b as unknown as RoomPositionsResponse }
    : fail("internal");
}

type Stored = { x: number; y: number } | null;

/** The stored tile of a write's answer. A write that asked for a place needs one. */
function storedOf(b: unknown, asked: boolean): PositionsResult<Stored> {
  const p = isObject(b) ? b.position : undefined;
  if (isObject(p) && typeof p.x === "number" && typeof p.y === "number") {
    return { ok: true, value: { x: p.x, y: p.y } };
  }
  return asked ? fail("internal") : { ok: true, value: null };
}

/**
 * Room position calls through the one bearer `apiFetch`. Every method resolves to a result and never throws; none
 * retries itself. The write is not idempotent; the single `apiFetch` re-send on 401/403 is safe only because the
 * position routes return auth codes from `withAuth` before any side effect, and domain refusals as 409/422/429 (R7).
 */
export function createPositionsApi(fetcher: ApiFetch) {
  async function call<T>(
    path: string,
    init: RequestInit,
    read: (body: unknown) => PositionsResult<T>,
  ): Promise<PositionsResult<T>> {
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
      call(`/api/rooms/${encodeURIComponent(roomId)}/positions`, { method: "GET" }, positionsOf),
    write: (roomId: string, w: PositionWrite) =>
      call<Stored>(
        `/api/rooms/${encodeURIComponent(roomId)}/position`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(
            w.kind === "reset"
              ? { reset: true }
              : { x: w.x, y: w.y, sit: w.sit, ...(w.ask === "any" ? { anySpot: true } : {}) },
          ),
        },
        (body) => storedOf(body, w.kind === "move" && w.ask !== undefined),
      ),
  };
}

export type PositionsApi = ReturnType<typeof createPositionsApi>;
