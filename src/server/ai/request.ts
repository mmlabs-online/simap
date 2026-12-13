import "server-only";
import type { AiProvider } from "@/lib/ai-settings";
import { checkPortableSchema } from "@/lib/ai/json-schema";
import type { AiFailureCode, AiFailureReason } from "@/lib/ai/failure";
import type { AiDeps, AiJsonRequest, AiLogEntry, AiOp, AiResult } from "./types";

export const DEFAULT_TIMEOUTS: Record<AiOp, number> = {
  list: 15_000,
  test: 20_000,
  generate: 60_000,
};
export const MAX_BYTES: Record<AiOp, number> = {
  generate: 1_000_000,
  list: 512_000,
  test: 64_000,
};
const ERROR_BODY_MAX = 16_000;
export const MAX_TIMEOUT_MS = 120_000;
/** Backstop for one outgoing image (Claude allows 5 MB per image); storage may be stricter. */
export const MAX_IMAGE_BYTES = 5_000_000;

/** Any timeout becomes an integer in 1..MAX_TIMEOUT_MS; NaN or a non-number uses `fallback`. */
export function clampTimeoutMs(v: unknown, fallback: number): number {
  if (typeof v !== "number" || Number.isNaN(v)) return fallback;
  return Math.min(MAX_TIMEOUT_MS, Math.max(1, Math.trunc(v)));
}

/** The timeout of one op: a per-call value, else `deps.timeouts`, else the default; always clamped. */
export function resolveTimeoutMs(deps: AiDeps, op: AiOp, override?: number): number {
  return clampTimeoutMs(override ?? deps.timeouts?.[op], DEFAULT_TIMEOUTS[op]);
}

export type RequestOutcome =
  | { kind: "response"; status: number; json: unknown }
  | { kind: "failed"; reason: "timeout" | "aborted" | "network" | "too_large" };

class TooLarge extends Error {}

async function readCapped(res: Response, max: number): Promise<string> {
  const len = res.headers.get("content-length");
  if (len !== null && /^\d+$/.test(len) && Number(len) > max) {
    await res.body?.cancel();
    throw new TooLarge();
  }
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      throw new TooLarge();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** One fetch, never throws; the result carries no URL, header, body text or error message (R3). */
export async function requestJson(
  doFetch: typeof fetch,
  url: string,
  init: RequestInit,
  o: { timeoutMs: number; signal?: AbortSignal; maxBytes: number },
): Promise<RequestOutcome> {
  let signal: AbortSignal | undefined;
  try {
    signal = AbortSignal.any([
      AbortSignal.timeout(clampTimeoutMs(o.timeoutMs, MAX_TIMEOUT_MS)),
      ...(o.signal ? [o.signal] : []),
    ]);
    const res = await doFetch(url, { ...init, signal, redirect: "error", cache: "no-store" });
    const ok = res.status >= 200 && res.status < 300;
    let text: string;
    try {
      text = await readCapped(res, ok ? o.maxBytes : ERROR_BODY_MAX);
    } catch (e) {
      if (e instanceof TooLarge && !ok)
        return { kind: "response", status: res.status, json: undefined };
      throw e;
    }
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    return { kind: "response", status: res.status, json };
  } catch (e) {
    if (e instanceof TooLarge) return { kind: "failed", reason: "too_large" };
    if (signal?.aborted) {
      const name = (signal.reason as { name?: unknown } | undefined)?.name;
      return { kind: "failed", reason: name === "TimeoutError" ? "timeout" : "aborted" };
    }
    return { kind: "failed", reason: "network" };
  }
}

const defaultLog = (entry: AiLogEntry): void => console.error(JSON.stringify(entry));

export function failure(
  deps: AiDeps,
  provider: AiProvider,
  op: AiOp,
  code: AiFailureCode,
  reason?: AiFailureReason,
  status?: number,
): { ok: false; code: AiFailureCode; reason?: AiFailureReason } {
  const entry: AiLogEntry = { event: "ai_provider", provider, op, code };
  if (status !== undefined) entry.status = status;
  if (reason !== undefined) entry.reason = reason;
  (deps.log ?? defaultLog)(entry);
  return reason === undefined ? { ok: false, code } : { ok: false, code, reason };
}

/** Throws on a programmer error (schema outside the portable subset, bad token limit). */
export function assertGenerateRequest(req: AiJsonRequest): void {
  const errors = checkPortableSchema(req.schema);
  if (errors.length > 0) throw new Error(`AI schema is not portable: ${errors.join("; ")}`);
  if (
    !Number.isInteger(req.maxOutputTokens) ||
    req.maxOutputTokens < 1 ||
    req.maxOutputTokens > 64_000
  ) {
    throw new Error("AI maxOutputTokens must be an integer from 1 to 64000");
  }
  if (req.image !== undefined) {
    const img = req.image as { mediaType?: unknown; bytes?: unknown };
    if (img === null || typeof img !== "object" || Array.isArray(img)) {
      throw new Error("AI image must be a single object");
    }
    if (img.mediaType !== "image/png" && img.mediaType !== "image/jpeg") {
      throw new Error("AI image mediaType must be image/png or image/jpeg");
    }
    if (!(img.bytes instanceof Uint8Array) || img.bytes.byteLength === 0) {
      throw new Error("AI image bytes must be a non-empty Uint8Array");
    }
    if (img.bytes.byteLength > MAX_IMAGE_BYTES) {
      throw new Error(`AI image must be at most ${MAX_IMAGE_BYTES} bytes`);
    }
  }
  if (
    req.timeoutMs !== undefined &&
    (!Number.isInteger(req.timeoutMs) || req.timeoutMs < 1 || req.timeoutMs > MAX_TIMEOUT_MS)
  ) {
    throw new Error(`AI timeoutMs must be an integer from 1 to ${MAX_TIMEOUT_MS}`);
  }
}

export type Classified = { code: AiFailureCode; reason?: AiFailureReason };

const REFUSAL_A =
  /(not support|unsupported|not enabled|does not accept)[^.]{0,80}(image|vision|modalit)/i;
const REFUSAL_B = /(image|vision|modalit)[^.]{0,80}(not (supported|enabled|allowed)|unsupported)/i;

/**
 * UNVERIFIED wording (D202): true for an HTTP 400 whose `error.message` says the model does not take
 * images. The text is only matched, never returned or logged.
 */
export function isImageRefusal(status: number, body: unknown): boolean {
  if (status !== 400) return false;
  const m = asRecord(asRecord(body)?.error)?.message;
  return typeof m === "string" && (REFUSAL_A.test(m) || REFUSAL_B.test(m));
}

/** With an image in the request, a 400 image refusal becomes `ai_image_unsupported`; else `classify`. */
export function imageAwareClassify(
  req: AiJsonRequest,
  classify: (status: number, body: unknown, op: AiOp) => Classified,
): (status: number, body: unknown, op: AiOp) => Classified {
  if (req.image === undefined) return classify;
  return (status, body, op) =>
    isImageRefusal(status, body)
      ? { code: "ai_image_unsupported", reason: "image_unsupported" }
      : classify(status, body, op);
}

/** Runs one provider call and maps every outcome to an `AiResult`; failures are logged once. */
export async function callProvider<T>(a: {
  deps: AiDeps;
  provider: AiProvider;
  op: AiOp;
  url: string;
  init: RequestInit;
  timeoutMs?: number;
  signal?: AbortSignal;
  classify: (status: number, body: unknown, op: AiOp) => Classified;
  onOk: (
    json: unknown,
  ) => AiResult<T> | { ok: false; code: AiFailureCode; reason?: AiFailureReason };
}): Promise<AiResult<T>> {
  const out = await requestJson(a.deps.fetch ?? fetch, a.url, a.init, {
    timeoutMs: resolveTimeoutMs(a.deps, a.op, a.timeoutMs),
    signal: a.signal,
    maxBytes: MAX_BYTES[a.op],
  });
  if (out.kind === "failed") {
    return out.reason === "too_large"
      ? failure(a.deps, a.provider, a.op, "ai_bad_output", "too_large")
      : failure(a.deps, a.provider, a.op, "ai_unavailable", out.reason);
  }
  if (out.status >= 200 && out.status < 300) {
    const r = a.onOk(out.json);
    return r.ok ? r : failure(a.deps, a.provider, a.op, r.code, r.reason, out.status);
  }
  const c = a.classify(out.status, out.json, a.op);
  return failure(a.deps, a.provider, a.op, c.code, c.reason, out.status);
}

export const asRecord = (v: unknown): Record<string, unknown> | null =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** Fixed schema for `testConnection`, so a model or org without structured output fails there. */
export const TEST_SCHEMA = {
  type: "object",
  properties: { ok: { type: "boolean" } },
  required: ["ok"],
  additionalProperties: false,
} as const;
