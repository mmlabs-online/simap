import { AI_MODEL_RE, AI_PROVIDERS, type AiProvider } from "@/lib/ai-settings";
import { providerModelId } from "@/lib/ai/models";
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

/** Shared by the models and test bodies: the key set must be `required` plus an optional `api_key`. */
function readKeyed(
  body: unknown,
  required: readonly string[],
): { ok: true; r: Record<string, unknown> } | { ok: false; field: "body" } {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, field: "body" };
  }
  const keys = Object.keys(body);
  const allowed = [...required, "api_key"];
  if (!required.every((k) => keys.includes(k)) || !keys.every((k) => allowed.includes(k))) {
    return { ok: false, field: "body" };
  }
  return { ok: true, r: body as Record<string, unknown> };
}

/** Deny-list only: a key prefix that plainly belongs to the other provider is never sent to this one. */
const OTHER_PROVIDER_PREFIX: Record<AiProvider, string> = { gemini: "sk-ant-", anthropic: "AIza" };

function readOptionalKey(
  r: Record<string, unknown>,
  provider: AiProvider,
): { ok: boolean; apiKey?: string } {
  if (!("api_key" in r)) return { ok: true };
  const k = r.api_key;
  return typeof k === "string" &&
    API_KEY_RE.test(k) &&
    !k.startsWith(OTHER_PROVIDER_PREFIX[provider])
    ? { ok: true, apiKey: k }
    : { ok: false };
}

const isProviderName = (v: unknown): v is AiProvider =>
  typeof v === "string" && (AI_PROVIDERS as readonly string[]).includes(v);

/**
 * POST /api/org/ai-settings/models body: exactly `{ provider }` or `{ provider, api_key }`. An absent key means
 * "use the stored key"; `""` and `null` are invalid. The key is never echoed.
 */
export function validateAiModelsRequest(
  body: unknown,
): Validated<{ provider: AiProvider; apiKey?: string }> {
  const b = readKeyed(body, ["provider"]);
  if (!b.ok) return b;
  if (!isProviderName(b.r.provider)) return { ok: false, field: "provider" };
  const key = readOptionalKey(b.r, b.r.provider);
  if (!key.ok) return { ok: false, field: "api_key" };
  return {
    ok: true,
    value: { provider: b.r.provider, ...(key.apiKey !== undefined && { apiKey: key.apiKey }) },
  };
}

/** POST /api/org/ai-settings/test body: exactly `{ provider, model }` plus an optional `api_key`. */
export function validateAiTestRequest(
  body: unknown,
): Validated<{ provider: AiProvider; model: string; apiKey?: string }> {
  const b = readKeyed(body, ["provider", "model"]);
  if (!b.ok) return b;
  const { provider, model } = b.r;
  if (!isProviderName(provider)) return { ok: false, field: "provider" };
  if (
    typeof model !== "string" ||
    !AI_MODEL_RE.test(model) ||
    providerModelId(provider, model) === null
  ) {
    return { ok: false, field: "model" };
  }
  const key = readOptionalKey(b.r, provider);
  if (!key.ok) return { ok: false, field: "api_key" };
  return {
    ok: true,
    value: { provider, model, ...(key.apiKey !== undefined && { apiKey: key.apiKey }) },
  };
}
