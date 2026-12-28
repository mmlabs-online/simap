import { BUNDLED_ITEMS, PET_IDS, type WardrobeSlot } from "@/lib/sprites/wardrobe";
import type { HairMode } from "@/lib/sprites/character";

export type SeedWardrobeItem = {
  builtinKey: string;
  slot: WardrobeSlot;
  name: string;
  hairMode: HairMode | null;
  recolourable: boolean;
  sort: number;
  /** Default price in cookies; null = free. */
  price: number | null;
};

const next: Partial<Record<WardrobeSlot, number>> = {};

/** The starter set `wardrobe_items_seed` inserts per org (migrations 20261204200000 and 20261228100000); a test keeps them equal. */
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
    price: b.price ?? null,
  };
});

/** OQ-256, D218, D223, D224, D230, D234, D235, D237 default names, in `PET_IDS` order; Admins rename them per org. */
export const PET_NAMES: Record<(typeof PET_IDS)[number], string> = {
  cat_orange: "Orange cat",
  cat_black: "Black cat",
  shiba: "Shiba",
  corgi: "Corgi",
  butterfly: "Butterfly",
  snake: "Snake",
  snowman: "Snowman",
  chibi_boy: "Chibi boy",
  coat_boy: "Coat boy",
  snake_white: "White snake",
  chibi_girl: "Chibi girl",
  dress_girl: "Dress girl",
  suit_boy: "Suit boy",
  dino: "Dino",
  bell_cat: "Bell cat",
  bear_kid: "Bear kid",
  kungfu_kid: "Kung fu kid",
  detective_kid: "Detective kid",
  magician: "Magician",
};

/** D208: starter pets cost 500 cookies by default. */
export const PET_SEED_PRICE = 500;

/** The starter pets `wardrobe_pets_seed` inserts per org (migrations 20261216120000, 20261217140000, 20261217180000, 20261218120000, 20261222100000 and 20261223100000); a test keeps them equal. */
export const SEED_PET_ITEMS: readonly (SeedWardrobeItem & { price: number })[] = PET_IDS.map(
  (id, sort) => ({
    builtinKey: id,
    slot: "pet",
    name: PET_NAMES[id],
    hairMode: null,
    recolourable: false,
    sort,
    price: PET_SEED_PRICE,
  }),
);
