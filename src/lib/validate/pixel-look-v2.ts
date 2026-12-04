import { LOOK_V2_KEYS, LOOK_V2_REQUIRED, type PixelLookV2 } from "@/lib/character-look/types";
import type { Validated } from "./room";
import { isCanonicalUuid } from "./uuid";

const KEYS: readonly string[] = LOOK_V2_KEYS;
const REQUIRED: readonly string[] = LOOK_V2_REQUIRED;

/** The body of PUT /api/me/look: known keys only, five required ids, optional ids absent or null; `field` names the first bad key. */
export function validatePixelLookV2(body: unknown): Validated<PixelLookV2> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, field: "body" };
  }
  const o = body as Record<string, unknown>;
  const extra = Object.keys(o).find((k) => !KEYS.includes(k));
  if (extra !== undefined) return { ok: false, field: extra };
  const out: Record<string, string> = {};
  for (const k of LOOK_V2_KEYS) {
    const v = Object.hasOwn(o, k) ? o[k] : undefined;
    if (!REQUIRED.includes(k) && (v === undefined || v === null)) continue;
    if (!isCanonicalUuid(v)) return { ok: false, field: k };
    out[k] = v;
  }
  return { ok: true, value: out as PixelLookV2 };
}
