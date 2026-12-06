import { CHARACTER_OPTION_LIMITS } from "@/lib/character-options/types";
import type { HairMode } from "@/lib/sprites/character";
import type { WardrobeSlot } from "@/lib/sprites/wardrobe";

export type { WardrobeSlot };

export const WARDROBE_SLOTS = [
  "top",
  "outfit",
  "headwear",
  "face",
] as const satisfies readonly WardrobeSlot[];

export const WARDROBE_LIMITS = {
  name: 40,
  /** Items per slot, hidden included: caps the order ids and the upload create (GAME-022). */
  perSlot: CHARACTER_OPTION_LIMITS.perList,
  bodyBytes: 1024,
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
};
export type WardrobeItemsDto = { items: Record<WardrobeSlot, WardrobeItemDto[]> };

export type WardrobeOrderValue = { slot: WardrobeSlot; ids: string[] };
