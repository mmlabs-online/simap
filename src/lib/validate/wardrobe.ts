import type { OptionPatchValue } from "@/lib/character-options/types";
import { WARDROBE_SLOTS, type WardrobeOrderValue, type WardrobeSlot } from "@/lib/wardrobe/types";
import { validateOptionPatch, validateOrderIds, type OptionResult } from "./character-options";

const bad = { ok: false, status: 400, code: "invalid_request" } as const;
const badOption = { ok: false, status: 422, code: "invalid_option" } as const;

const isSlot = (v: unknown): v is WardrobeSlot =>
  typeof v === "string" && (WARDROBE_SLOTS as readonly string[]).includes(v);

/** `{ name?, hidden? }`; slot, builtin key, hair mode and recolour flag are immutable here. */
export function validateWardrobeItemPatch(body: unknown): OptionResult<OptionPatchValue> {
  return validateOptionPatch(body);
}

export function validateWardrobeOrder(body: unknown): OptionResult<WardrobeOrderValue> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return bad;
  if (!Object.keys(body).every((k) => k === "slot" || k === "ids")) return bad;
  const b = body as Record<string, unknown>;
  if (!("slot" in b) || !("ids" in b) || typeof b.slot !== "string") return bad;
  if (!Array.isArray(b.ids)) return bad;
  if (!isSlot(b.slot)) return badOption;
  const r = validateOrderIds(b.ids);
  return r.ok ? { ok: true, value: { slot: b.slot, ids: r.value } } : r;
}
