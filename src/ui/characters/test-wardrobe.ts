import type { WardrobeItemDto, WardrobeItemsDto, WardrobeSlot } from "@/lib/wardrobe/types";

const NAMES: Record<WardrobeSlot, string> = {
  top: "Top",
  outfit: "Outfit",
  headwear: "Cap",
  face: "Glasses",
  pet: "Pet",
};

/** A wardrobe item as the API returns it, with optional overrides (tests only). */
export function item(
  slot: WardrobeSlot,
  i: number,
  over: Partial<WardrobeItemDto> = {},
): WardrobeItemDto {
  return {
    id: `${slot}-${i}`,
    slot,
    builtinKey: `${slot}.${i}`,
    name: `${NAMES[slot]} ${i + 1}`,
    hairMode: slot === "headwear" ? "trim" : null,
    recolourable: slot === "top" || slot === "outfit",
    hidden: false,
    imageVersion: null,
    price: null,
    ...over,
  };
}

/** Two items in each slot except `top` (empty), with optional overrides (tests only). */
export function wardrobeItems(over: Partial<WardrobeItemsDto["items"]> = {}): WardrobeItemsDto {
  return {
    items: {
      top: [],
      outfit: [item("outfit", 0), item("outfit", 1)],
      headwear: [item("headwear", 0), item("headwear", 1)],
      face: [item("face", 0), item("face", 1)],
      pet: [],
      ...over,
    },
  };
}
