import "server-only";
import { CURATED_MODELS, type AiProvider } from "@/lib/ai-settings";
import type { AiModelOption } from "@/lib/ai/models";
import type { AiProviderPort } from "./types";

export type FallbackReason = "ai_key_invalid" | "ai_quota" | "ai_unavailable" | "ai_bad_output";

/** The provider's eligible models, or the curated list when listing fails or is empty (never merged). */
export async function listModelsWithFallback(
  port: AiProviderPort,
  o?: { signal?: AbortSignal },
): Promise<{
  provider: AiProvider;
  source: "provider" | "curated";
  models: AiModelOption[];
  reason?: FallbackReason;
}> {
  const r = await port.listModels(o);
  if (r.ok && r.value.length > 0) {
    return { provider: port.provider, source: "provider", models: [...r.value] };
  }
  const reason: FallbackReason = r.ok
    ? "ai_bad_output"
    : r.code === "invalid_model" || r.code === "ai_image_unsupported"
      ? "ai_unavailable"
      : r.code;
  return curatedModels(port.provider, reason);
}

/** The curated fallback list for a provider, labels = ids. */
export function curatedModels(
  provider: AiProvider,
  reason: FallbackReason,
): { provider: AiProvider; source: "curated"; models: AiModelOption[]; reason: FallbackReason } {
  return {
    provider,
    source: "curated",
    models: CURATED_MODELS[provider].map((id) => ({ id, label: id })),
    reason,
  };
}
