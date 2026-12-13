import "server-only";
import type { AiProvider } from "@/lib/ai-settings";
import type { PortableJsonSchema } from "@/lib/ai/json-schema";
import type { AiFailureCode, AiFailureReason } from "@/lib/ai/failure";
import type { AiModelOption } from "@/lib/ai/models";

/** `reason` is from the fixed allowlist (never provider text); callers may use it, e.g. SIM-119.4b's `{enums:false}` fallback. */
export type AiResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: AiFailureCode; reason?: AiFailureReason };

/** One image for a JSON request; the bytes are sent base64 encoded and never logged. */
export type AiImage = { mediaType: "image/png" | "image/jpeg"; bytes: Uint8Array };

export type AiJsonRequest = {
  /** Checked with `providerModelId`; a bad id gives `{ ok:false, code:"invalid_model" }` and no request. */
  model: string;
  system: string;
  user: string;
  /** Non-portable schema throws (programmer error). */
  schema: PortableJsonSchema;
  /** Integer 1..64000, else throws. */
  maxOutputTokens: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** At most one image (placed before the text); anything else throws (programmer error). */
  image?: AiImage;
};

export interface AiProviderPort {
  readonly provider: AiProvider;
  /** The output is `unknown`: the caller must parse it with a lib validator before use. */
  generateJson(req: AiJsonRequest): Promise<AiResult<unknown>>;
  listModels(o?: { signal?: AbortSignal }): Promise<AiResult<readonly AiModelOption[]>>;
  testConnection(model: string, o?: { signal?: AbortSignal }): Promise<AiResult<null>>;
}

export type AiOp = "generate" | "list" | "test";

export type AiLogEntry = {
  event: "ai_provider";
  provider: AiProvider;
  op: AiOp;
  code: AiFailureCode;
  status?: number;
  reason?: AiFailureReason;
};

export type AiDeps = {
  fetch?: typeof fetch;
  log?: (entry: AiLogEntry) => void;
  timeouts?: Partial<Record<AiOp, number>>;
};
