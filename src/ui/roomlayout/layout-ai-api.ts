import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import {
  readAiGenerateResponse,
  readAiSizeResponse,
  readAiSizeSaveResponse,
  type AiGenerateResponse,
  type AiSizeResponse,
  type AiSizeSaveResponse,
} from "@/lib/layout-ai/api";
import { plainText, type AiFailure } from "@/lib/layout-editor/ai-dialog";
import { AI_TRIED_MAX } from "@/lib/validate/layout-ai-run";

export type LayoutAiResult<T> = { ok: true; value: T } | ({ ok: false } & AiFailure);

/** Client waits: the size call and Draw (server total deadline 120 s plus a margin). */
export const AI_SIZE_WAIT_MS = 75_000;
export const AI_GENERATE_WAIT_MS = 135_000;

const fail = (code: string, extra: Omit<AiFailure, "code"> = {}): { ok: false } & AiFailure => ({
  ok: false,
  code,
  ...extra,
});

const isDim = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 1;

/** Safe defaults for anything the error body does not hold; model text goes through `plainText`. */
export async function readErrorBody(res: Response): Promise<{ ok: false } & AiFailure> {
  let e: Record<string, unknown>;
  try {
    const body = (await res.json()) as { error?: unknown } | null;
    if (typeof body?.error !== "object" || body.error === null) return fail("internal");
    e = body.error as Record<string, unknown>;
  } catch {
    return fail("internal");
  }
  if (typeof e.code !== "string") return fail("internal");
  const min = e.min as { w?: unknown; h?: unknown } | null | undefined;
  return fail(e.code, {
    ...(typeof e.reason === "string" ? { reason: plainText(e.reason) } : {}),
    ...(typeof e.runId === "string" ? { runId: e.runId } : {}),
    ...(typeof e.field === "string" ? { field: e.field } : {}),
    ...(min && isDim(min.w) && isDim(min.h) ? { min: { w: min.w, h: min.h } } : {}),
  });
}

/** One JSON call through the bearer `apiFetch`: a result, never a throw. `signal` (the caller's abort) joins the wait timeout. */
export async function aiCall<T>(
  fetcher: ApiFetch,
  path: string,
  method: "POST" | "PUT",
  body: unknown,
  waitMs: number,
  signal: AbortSignal | undefined,
  read: (raw: unknown) => T | null,
  unreadable: "bad_response" | "size_unknown",
): Promise<LayoutAiResult<T>> {
  const timeout = AbortSignal.timeout(waitMs);
  let res: Response;
  try {
    res = await fetcher(path, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (e) {
    if (e instanceof ApiAccessError) return fail(e.code);
    if (signal?.aborted) return fail("aborted");
    return fail(timeout.aborted ? "timeout" : "network");
  }
  if (!res.ok) return readErrorBody(res);
  try {
    const value = read(await res.json());
    return value === null ? fail(unreadable) : { ok: true, value };
  } catch {
    return fail(signal?.aborted ? "aborted" : timeout.aborted ? "timeout" : unreadable);
  }
}

/** The three AI layout calls through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createLayoutAiApi(
  fetcher: ApiFetch,
  waits: { size: number; generate: number } = {
    size: AI_SIZE_WAIT_MS,
    generate: AI_GENERATE_WAIT_MS,
  },
) {
  const call = <T>(
    p: string,
    method: "POST" | "PUT",
    body: unknown,
    waitMs: number,
    signal: AbortSignal | undefined,
    read: (raw: unknown) => T | null,
    unreadable: "bad_response" | "size_unknown",
  ) => aiCall(fetcher, p, method, body, waitMs, signal, read, unreadable);

  const path = (roomId: string, tail: string) =>
    `/api/rooms/${encodeURIComponent(roomId)}/layout/ai/${tail}`;

  return {
    suggestSize: (
      roomId: string,
      prompt: string,
      signal?: AbortSignal,
      imageVersion?: number | null,
    ) =>
      call<AiSizeResponse>(
        path(roomId, "size"),
        "POST",
        typeof imageVersion === "number" ? { prompt, imageVersion } : { prompt },
        waits.size,
        signal,
        readAiSizeResponse,
        "bad_response",
      ),
    /** An unreadable 2xx is `size_unknown`: the write may have happened. */
    saveSize: (
      roomId: string,
      size: { w: number; h: number; baseVersion: number },
      signal?: AbortSignal,
    ) =>
      call<AiSizeSaveResponse>(
        path(roomId, "size"),
        "PUT",
        { w: size.w, h: size.h, baseVersion: size.baseVersion },
        waits.size,
        signal,
        readAiSizeSaveResponse,
        "size_unknown",
      ),
    generate: (
      roomId: string,
      req: { runId: string; tried: readonly string[]; imageVersion?: number | null },
      signal?: AbortSignal,
    ) =>
      call<AiGenerateResponse>(
        path(roomId, "generate"),
        "POST",
        {
          runId: req.runId,
          tried: req.tried.slice(-AI_TRIED_MAX),
          ...(typeof req.imageVersion === "number" ? { imageVersion: req.imageVersion } : {}),
        },
        waits.generate,
        signal,
        readAiGenerateResponse,
        "bad_response",
      ),
  };
}

export type LayoutAiApi = ReturnType<typeof createLayoutAiApi>;
