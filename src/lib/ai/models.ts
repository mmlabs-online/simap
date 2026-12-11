import type { AiProvider } from "@/lib/ai-settings";

export type AiModelOption = { id: string; label: string };

const ANTHROPIC_MODEL_RE = /^claude-[a-z0-9][a-z0-9.-]{0,63}$/;
/** Gemini ids are lower-case with a digit-led version (a family regex; unverified against live docs). */
const GEMINI_MODEL_RE = /^gemini-[0-9][a-z0-9.-]{0,62}$/;
const GEMINI_MAJOR_2_PLUS_RE = /^gemini-(?:[2-9]|[1-9][0-9])(?:\.[0-9]+)?-/;
const GEMINI_EXCLUDED = new Set(["embedding", "tts", "image", "live", "aqa", "learnlm"]);
const MAX_MODELS = 50;

/** The id as the provider's API wants it (checked per provider), or null. Makes path injection impossible. */
export function providerModelId(provider: AiProvider, model: string): string | null {
  if (provider === "anthropic") return ANTHROPIC_MODEL_RE.test(model) ? model : null;
  const id = model.startsWith("models/") ? model.slice("models/".length) : model;
  return GEMINI_MODEL_RE.test(id) ? id : null;
}

const asRecord = (v: unknown): Record<string, unknown> | null =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

function collect(
  items: unknown,
  pick: (item: Record<string, unknown>) => AiModelOption | null,
): AiModelOption[] {
  if (!Array.isArray(items)) return [];
  const out: AiModelOption[] = [];
  const seen = new Set<string>();
  for (const raw of items) {
    const item = asRecord(raw);
    const opt = item && pick(item);
    if (!opt || seen.has(opt.id)) continue;
    seen.add(opt.id);
    out.push(opt);
    if (out.length >= MAX_MODELS) break;
  }
  return out;
}

const LABEL_RE = /^[\x20-\x7E]{1,100}$/;
const label = (v: unknown, id: string): string =>
  typeof v === "string" && v.trim() !== "" && LABEL_RE.test(v) ? v : id;

/** One page body of `GET /v1/models`: models whose `capabilities.structured_outputs.supported` is true. */
export function eligibleAnthropicModels(page: unknown): AiModelOption[] {
  return collect(asRecord(page)?.data, (m) => {
    const id = typeof m.id === "string" ? providerModelId("anthropic", m.id) : null;
    const supported = asRecord(asRecord(m.capabilities)?.structured_outputs)?.supported;
    if (!id || supported !== true) return null;
    return { id, label: label(m.display_name, id) };
  });
}

/** One page body of Gemini `GET /v1beta/models` (UNVERIFIED shape): generateContent models of a current family. */
export function eligibleGeminiModels(page: unknown): AiModelOption[] {
  return collect(asRecord(page)?.models, (m) => {
    if (typeof m.name !== "string") return null;
    const id = providerModelId("gemini", m.name);
    const methods = m.supportedGenerationMethods;
    if (!id || !Array.isArray(methods) || !methods.includes("generateContent")) return null;
    if (!GEMINI_MAJOR_2_PLUS_RE.test(id)) return null;
    if (id.split("-").some((t) => GEMINI_EXCLUDED.has(t))) return null;
    if (id.split("-").includes("gemma")) return null;
    return { id, label: label(m.displayName, id) };
  });
}
