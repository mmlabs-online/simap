import type { HairMode } from "@/lib/sprites/character";
import { wardrobeTemplate } from "@/lib/sprites/wardrobe-template";
import { UPLOAD_SLOTS, WARDROBE_LIMITS, type UploadSlot } from "@/lib/wardrobe/types";
import { text } from "./map-item";

export type WardrobeCreateValue = {
  slot: UploadSlot;
  name: string;
  recolourable: boolean;
  hairMode: HairMode | null;
};

export type WardrobeCreateResult =
  | { ok: true; value: WardrobeCreateValue }
  | { ok: false; status: 400; code: "invalid_request" }
  | { ok: false; status: 422; code: "invalid_option" | "licence_not_confirmed" };

const KEYS = ["slot", "name", "recolourable", "hairMode", "licence"];
const HAIR_MODES: readonly string[] = ["full", "trim", "hidden"];
const bad = { ok: false, status: 400, code: "invalid_request" } as const;
const badOption = { ok: false, status: 422, code: "invalid_option" } as const;

/**
 * Query of `POST /api/wardrobe-items` (VIS-07, D-C): strict (known keys, each once). Value errors are 422
 * `invalid_option`; the licence is checked last, only when the rest is valid.
 */
export function validateWardrobeCreateQuery(params: URLSearchParams): WardrobeCreateResult {
  const keys = [...params.keys()];
  if (keys.some((k) => !KEYS.includes(k)) || new Set(keys).size !== keys.length) return bad;
  const slot = params.get("slot");
  const rawName = params.get("name");
  if (slot === null || rawName === null) return bad;
  const flag = params.get("recolourable");
  if (flag !== null && flag !== "true" && flag !== "false") return bad;
  if (!(UPLOAD_SLOTS as readonly string[]).includes(slot)) return badOption;
  const name = text(rawName, WARDROBE_LIMITS.name);
  if (name === null) return badOption;
  const recolourable = flag === "true";
  if (recolourable && slot !== "top" && slot !== "outfit") return badOption;
  const mode = params.get("hairMode");
  if (slot === "headwear" ? mode === null || !HAIR_MODES.includes(mode) : mode !== null)
    return badOption;
  if (params.get("licence") !== "confirmed") {
    return { ok: false, status: 422, code: "licence_not_confirmed" };
  }
  return {
    ok: true,
    value: { slot: slot as UploadSlot, name, recolourable, hairMode: mode as HairMode | null },
  };
}

/** True when `w` x `h` is the template size of any slot (pets included): a header check that needs no slot. */
export const isWardrobeTemplateSize = (w: number, h: number): boolean =>
  UPLOAD_SLOTS.some((s) => {
    const t = wardrobeTemplate(s);
    return t.width === w && t.height === h;
  });

export type WardrobeReplaceQueryResult =
  | { ok: true }
  | { ok: false; status: 400; code: "invalid_request" }
  | { ok: false; status: 422; code: "licence_not_confirmed" };

/** Query of `PUT /api/wardrobe-items/[id]/sheet` (D-J): only `licence=confirmed`; the slot and flags cannot change. */
export function validateWardrobeReplaceQuery(params: URLSearchParams): WardrobeReplaceQueryResult {
  const keys = [...params.keys()];
  if (keys.some((k) => k !== "licence") || keys.length > 1) return bad;
  if (params.get("licence") !== "confirmed") {
    return { ok: false, status: 422, code: "licence_not_confirmed" };
  }
  return { ok: true };
}
