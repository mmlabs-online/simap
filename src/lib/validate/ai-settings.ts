import { AI_MODEL_RE, AI_PROVIDERS, type AiProvider } from "@/lib/ai-settings";
import type { Validated } from "./room";

const API_KEY_RE = /^[\x21-\x7E]{20,512}$/;

/**
 * PUT /api/org/ai-settings body: exactly `{ provider, model, api_key }`. `field: "body"` = malformed (400);
 * `"provider"`, `"model"` and `"api_key"` = 422. The key is used as given (no trimming) and never echoed.
 */
export function validateAiSettingPut(
  body: unknown,
): Validated<{ provider: AiProvider; model: string; apiKey: string }> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, field: "body" };
  }
  const keys = Object.keys(body);
  if (keys.length !== 3 || !["provider", "model", "api_key"].every((k) => keys.includes(k))) {
    return { ok: false, field: "body" };
  }
  const { provider, model, api_key } = body as Record<string, unknown>;
  if (typeof provider !== "string" || !(AI_PROVIDERS as readonly string[]).includes(provider)) {
    return { ok: false, field: "provider" };
  }
  if (typeof model !== "string" || !AI_MODEL_RE.test(model)) return { ok: false, field: "model" };
  if (typeof api_key !== "string" || !API_KEY_RE.test(api_key)) {
    return { ok: false, field: "api_key" };
  }
  return { ok: true, value: { provider: provider as AiProvider, model, apiKey: api_key } };
}
