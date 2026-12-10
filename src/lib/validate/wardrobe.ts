import {
  WARDROBE_LIMITS,
  WARDROBE_SLOTS,
  type WardrobeItemPatchValue,
  type WardrobeOrderValue,
  type WardrobeSlot,
} from "@/lib/wardrobe/types";
import { validateOptionPatch, validateOrderIds, type OptionResult } from "./character-options";

const bad = { ok: false, status: 400, code: "invalid_request" } as const;
const badOption = { ok: false, status: 422, code: "invalid_option" } as const;

const isSlot = (v: unknown): v is WardrobeSlot =>
  typeof v === "string" && (WARDROBE_SLOTS as readonly string[]).includes(v);

/**
 * `{ name?, hidden?, price? }`; slot, builtin key, hair mode and recolour flag are immutable here. `price: null` clears
 * it. Colours and hair styles are never priced (spec VIS-06), so the shared option patch does not know `price`.
 */
export function validateWardrobeItemPatch(body: unknown): OptionResult<WardrobeItemPatchValue> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return bad;
  const { price, ...rest } = body as Record<string, unknown>;
  const hasPrice = "price" in body;
  let value: WardrobeItemPatchValue = {};
  if (Object.keys(rest).length > 0 || !hasPrice) {
    const r = validateOptionPatch(rest);
    if (!r.ok) return r;
    value = r.value;
  }
  if (hasPrice) {
    if (price === null) value.price = null;
    else if (typeof price !== "number") return bad;
    else if (
      !Number.isInteger(price) ||
      price < WARDROBE_LIMITS.priceMin ||
      price > WARDROBE_LIMITS.priceMax
    )
      return badOption;
    else value.price = price;
  }
  return { ok: true, value };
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
