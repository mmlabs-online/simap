import type { ApiErrorCode } from "@/lib/api/error";

/** Domain codes of an AI provider call (LAY-08). All are 422/502, never 401/403 (R7). */
export const AI_FAILURE_CODES = [
  "ai_key_invalid",
  "ai_quota",
  "ai_unavailable",
  "ai_bad_output",
  "invalid_model",
  "ai_image_unsupported",
] as const;
export type AiFailureCode = (typeof AI_FAILURE_CODES)[number];

/** Compile-time check: every AI failure code is an API error code. */
const _codesAreApiCodes: readonly ApiErrorCode[] = AI_FAILURE_CODES;
void _codesAreApiCodes;

/** Fixed allowlist of failure reasons; never provider text. Used in logs and in the port result. */
export const AI_FAILURE_REASONS = [
  "bad_request",
  "timeout",
  "aborted",
  "network",
  "too_large",
  "refusal",
  "max_tokens",
  "stop_other",
  "not_json",
  "no_text",
  "rate_limit",
  "spend_limit",
  "server",
  "overloaded",
  "other",
  "image_unsupported",
] as const;
export type AiFailureReason = (typeof AI_FAILURE_REASONS)[number];

export function aiFailureStatus(code: AiFailureCode): 422 | 502 {
  return code === "ai_unavailable" || code === "ai_bad_output" ? 502 : 422;
}
