import { BUNDLED_ITEMS, type WardrobeSlot } from "@/lib/sprites/wardrobe";
import type { HairMode } from "@/lib/sprites/character";

export type SeedWardrobeItem = {
  builtinKey: string;
  slot: WardrobeSlot;
  name: string;
  hairMode: HairMode | null;
  recolourable: boolean;
  sort: number;
};

const next: Partial<Record<WardrobeSlot, number>> = {};

/** The starter set `wardrobe_items_seed` inserts per org (migration 20261204200000); a test keeps them equal. */
export const SEED_WARDROBE_ITEMS: readonly SeedWardrobeItem[] = BUNDLED_ITEMS.map((b) => {
  const sort = next[b.slot] ?? 0;
  next[b.slot] = sort + 1;
  return {
    builtinKey: b.id,
    slot: b.slot,
    name: b.name,
    hairMode: b.hairMode ?? null,
    recolourable: b.recolourable,
    sort,
  };
});
