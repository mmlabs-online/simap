import { PLAN_IMAGE_LIMITS, PLAN_IMAGE_TYPES, type PlanImageMime } from "@/lib/validate/plan-image";
import { AI_PROMPT_MAX } from "@/lib/layout-ai/api";
import { cleanAiPrompt } from "@/lib/validate/layout-ai-run";

/** Standard padded base64 of a 2 MiB image: `4 * ceil(2_097_152 / 3)`. */
export const PLAN_SUGGEST_IMAGE_B64_MAX = 4 * Math.ceil(PLAN_IMAGE_LIMITS.maxBytes / 3);
/** The base64 image, a prompt of 2,000 code points at up to 12 JSON bytes each (`\uXXXX\uXXXX`), and the wrapper. */
export const PLAN_SUGGEST_BODY_MAX = PLAN_SUGGEST_IMAGE_B64_MAX + AI_PROMPT_MAX * 12 + 1024;

const B64 = /^[A-Za-z0-9+/]+={0,2}$/;

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const hasExactKeys = (o: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));

export type ImageFieldResult =
  | { ok: true; type: PlanImageMime; bytes: Uint8Array }
  | { ok: false; status: 422; code: "image_invalid" | "image_too_large" };
const invalid = { ok: false, status: 422, code: "image_invalid" } as const;
const tooLarge = { ok: false, status: 422, code: "image_too_large" } as const;

/**
 * `{ type: "image/png" | "image/jpeg", data: <standard padded base64> }` exactly. The length is checked before the
 * pattern and before decoding. The decoded size is left to `validateStaticImage`. Shared with SIM-119.7b.
 */
export function parseImageField(v: unknown): ImageFieldResult {
  if (!isObj(v) || !hasExactKeys(v, ["type", "data"])) return invalid;
  const { type, data } = v;
  if (typeof type !== "string" || !(PLAN_IMAGE_TYPES as readonly string[]).includes(type)) {
    return invalid;
  }
  if (typeof data !== "string" || data === "") return invalid;
  if (data.length > PLAN_SUGGEST_IMAGE_B64_MAX) return tooLarge;
  if (data.length % 4 !== 0 || !B64.test(data)) return invalid;
  return {
    ok: true,
    type: type as PlanImageMime,
    bytes: new Uint8Array(Buffer.from(data, "base64")),
  };
}

export type PlanSuggestBody =
  | { ok: true; prompt: string; type: PlanImageMime; bytes: Uint8Array }
  | { ok: false; status: 400; field: "body" | "prompt" }
  | { ok: false; status: 422; code: "image_invalid" | "image_too_large" };

/** `{ prompt, image }` exactly: 400 for the shape and prompt, then 422 for the image field. */
export function parsePlanSuggestBody(body: unknown): PlanSuggestBody {
  if (!isObj(body) || !hasExactKeys(body, ["prompt", "image"])) {
    return { ok: false, status: 400, field: "body" };
  }
  if (!isObj(body.image) || !hasExactKeys(body.image, ["type", "data"])) {
    return { ok: false, status: 400, field: "body" };
  }
  const prompt = cleanAiPrompt(body.prompt);
  if (prompt === null) return { ok: false, status: 400, field: "prompt" };
  const img = parseImageField(body.image);
  if (!img.ok) return img;
  return { ok: true, prompt, type: img.type, bytes: img.bytes };
}
