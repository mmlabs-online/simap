/** LAY-08: the org's AI provider setting as the API returns it (never the key; only `last4`). */
export const AI_PROVIDERS = ["anthropic", "gemini"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

/** Format of a model id (format only, not list membership, so models listed by the provider pass). */
export const AI_MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,99}$/;

/** Fallback model list when the provider listing fails (owned by SIM-119.2). */
export const CURATED_MODELS: Record<AiProvider, readonly string[]> = {
  anthropic: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"],
  gemini: ["gemini-2.5-pro", "gemini-2.5-flash"], // G8 unverified
};

export type AiSettingView = {
  provider: AiProvider | null;
  model: string | null;
  configured: boolean;
  last4: string | null;
  needs_reentry: boolean;
};

export const EMPTY_AI_SETTING: AiSettingView = {
  provider: null,
  model: null,
  configured: false,
  last4: null,
  needs_reentry: false,
};

const isProvider = (v: unknown): v is AiProvider =>
  typeof v === "string" && (AI_PROVIDERS as readonly string[]).includes(v);

/** Reads an API body into a view; undefined when the shape is wrong. */
export function readAiSettingView(body: unknown): AiSettingView | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const b = body as Record<string, unknown>;
  const provider = b.provider === null ? null : isProvider(b.provider) ? b.provider : undefined;
  const model = b.model === null || typeof b.model === "string" ? b.model : undefined;
  const last4 = b.last4 === null || typeof b.last4 === "string" ? b.last4 : undefined;
  if (
    provider === undefined ||
    model === undefined ||
    last4 === undefined ||
    typeof b.configured !== "boolean" ||
    typeof b.needs_reentry !== "boolean"
  ) {
    return undefined;
  }
  return { provider, model, configured: b.configured, last4, needs_reentry: b.needs_reentry };
}

export type AiModelList = {
  provider: AiProvider;
  source: "provider" | "curated";
  models: { id: string; label: string }[];
  reason?: string;
};

const MAX_LISTED_MODELS = 50;

/** Reads a models-route body; undefined on any mismatch (the picker is never empty). Keeps the first 50. */
export function readAiModelList(body: unknown): AiModelList | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const b = body as Record<string, unknown>;
  if (!isProvider(b.provider) || (b.source !== "provider" && b.source !== "curated")) {
    return undefined;
  }
  if (!Array.isArray(b.models) || b.models.length === 0) return undefined;
  const models: { id: string; label: string }[] = [];
  for (const m of b.models.slice(0, MAX_LISTED_MODELS)) {
    if (typeof m !== "object" || m === null) return undefined;
    const { id, label } = m as Record<string, unknown>;
    if (
      typeof id !== "string" ||
      !AI_MODEL_RE.test(id) ||
      typeof label !== "string" ||
      label.length < 1 ||
      label.length > 100
    ) {
      return undefined;
    }
    models.push({ id, label });
  }
  if (b.reason !== undefined && typeof b.reason !== "string") return undefined;
  return {
    provider: b.provider,
    source: b.source,
    models,
    ...(b.reason !== undefined && { reason: b.reason }),
  };
}
