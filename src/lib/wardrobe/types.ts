import { CHARACTER_OPTION_LIMITS, type OptionPatchValue } from "@/lib/character-options/types";
import type { HairMode } from "@/lib/sprites/character";
import type { UploadSlot, WardrobeSlot } from "@/lib/sprites/wardrobe";

export type { UploadSlot, WardrobeSlot };

export const WARDROBE_SLOTS = [
  "top",
  "outfit",
  "headwear",
  "face",
  "pet",
] as const satisfies readonly WardrobeSlot[];

/** The slots an upload can fill (VIS-07; pets VIS-08 phase 2): every slot. */
export const UPLOAD_SLOTS = [
  "top",
  "outfit",
  "headwear",
  "face",
  "pet",
] as const satisfies readonly UploadSlot[];

export function isUploadSlot(slot: WardrobeSlot): slot is UploadSlot {
  return (UPLOAD_SLOTS as readonly string[]).includes(slot);
}

export const WARDROBE_LIMITS = {
  name: 40,
  /** Items per slot, hidden included: caps the order ids and the upload create (GAME-022). */
  perSlot: CHARACTER_OPTION_LIMITS.perList,
  bodyBytes: 1024,
  /** Whole points; an empty price is free (PTS-09). */
  priceMin: 1,
  priceMax: 10000,
  orderBodyBytes: 8192,
  /** Largest uploaded wardrobe sheet PNG (VIS-07). */
  sheetBytes: 65536,
} as const;

/**
 * Recolour rule (OQ-98, D143): a `recolourable` top takes the member's shirt colour; a `recolourable` outfit takes the
 * shirt colour and, for its pants part, the pants colour. Headwear and face items are never recolourable and are drawn
 * as uploaded. No colour is stored on an item.
 */
export type WardrobeItemDto = {
  id: string;
  slot: WardrobeSlot;
  builtinKey: string | null;
  name: string;
  hairMode: HairMode | null;
  recolourable: boolean;
  hidden: boolean;
  /** Sheet version of an uploaded item (part of its draw key); null for a builtin item. */
  imageVersion: number | null;
  /** Whole points to unlock (PTS-09); null = free. */
  price: number | null;
};
export type WardrobeItemsDto = { items: Record<WardrobeSlot, WardrobeItemDto[]> };

/** PATCH body of an item: rename, hide or show, set (number) or clear (null) the price. */
export type WardrobeItemPatchValue = OptionPatchValue & { price?: number | null };

export type WardrobeOrderValue = { slot: WardrobeSlot; ids: string[] };
