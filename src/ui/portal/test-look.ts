import { readFileSync } from "node:fs";
import type { CharacterOptionsDto } from "@/lib/character-options/types";
import type { PixelLookV2 } from "@/lib/character-look/types";
import type { HairMode } from "@/lib/sprites/character";
import type { SpriteManifest } from "@/lib/sprites/types";
import type { WardrobeItemDto, WardrobeSlot } from "@/lib/wardrobe/types";
import { options } from "../characters/test-options";
import type { Atlas } from "../roomlayout/loadAtlas";
import { SHOP_OFF, type ShopState } from "./wardrobe-shop-state";
import {
  initialPicker,
  loaded,
  optionsLoaded,
  type PickerDtos,
  type PickerState,
} from "./pixel-look-state";

const uuids = new Map<string, string>();
/** A stable canonical uuid per fixture name: the resolver only accepts uuid refs, like the real ids. */
export const U = (name: string): string => {
  let v = uuids.get(name);
  if (!v) {
    v = `00000000-0000-4000-8000-${(uuids.size + 1).toString(16).padStart(12, "0")}`;
    uuids.set(name, v);
  }
  return v;
};

/** A wardrobe item as the API returns it (tests only). */
export function item(
  slot: WardrobeSlot,
  key: string | null,
  over: Partial<WardrobeItemDto> = {},
): WardrobeItemDto {
  return {
    id: U(`item-${key ?? "upload"}`),
    slot,
    builtinKey: key,
    name: key ? `${key[0].toUpperCase()}${key.slice(1)}` : "Upload",
    hairMode: slot === "headwear" ? ("trim" as HairMode) : null,
    recolourable: slot === "top" || key === "casual",
    hidden: false,
    imageVersion: key === null ? 1 : null,
    price: null,
    ...over,
  };
}

/** Three colours per kind, styles 1-3, a top, two outfits, a cap and glasses (tests only). */
function withUuids(o: CharacterOptionsDto): CharacterOptionsDto {
  const colours = Object.fromEntries(
    Object.entries(o.colours).map(([k, rows]) => [k, rows.map((r) => ({ ...r, id: U(r.id) }))]),
  ) as CharacterOptionsDto["colours"];
  return { colours, hairStyles: o.hairStyles.map((r) => ({ ...r, id: U(r.id) })) };
}

/** Fixture pets: a free one, a priced one and a hidden one (tests only); use with `lookDtosWithPets`. */
export const petItems = (): WardrobeItemDto[] => [
  item("pet", "cat_orange"),
  item("pet", "shiba", { price: 500 }),
  item("pet", "cat_black", { hidden: true }),
];

/** `lookDtos` with the fixture pets in the pet slot. */
export function lookDtosWithPets(): PickerDtos {
  const d = lookDtos();
  d.items.items.pet = petItems();
  return d;
}

export function lookDtos(over: Partial<PickerDtos> = {}): PickerDtos {
  return {
    options: over.options ?? withUuids(options()),
    items: over.items ?? {
      items: {
        top: [item("top", "tee")],
        outfit: [item("outfit", "casual"), item("outfit", "uniform-red")],
        headwear: [item("headwear", "peaked-cap")],
        face: [item("face", "glasses")],
        pet: [],
      },
    },
  };
}

export const MEMBER = "member-1";
export const refs = (over: Partial<PixelLookV2> = {}): PixelLookV2 => ({
  skin: U("skin-1"),
  hair: U("hair-2"),
  style: U("style-2"),
  shirt: U("shirt-0"),
  pants: U("pants-1"),
  ...over,
});

/** A picker whose look and lists have loaded. */
export function readyPicker(
  saved: PixelLookV2 | null = null,
  dtos: PickerDtos = lookDtos(),
): PickerState {
  return optionsLoaded(loaded(initialPicker(MEMBER), { ok: true, value: saved }), {
    ok: true,
    value: dtos,
  });
}

const manifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;
/** The shipped sprite manifest as an atlas (no image: nothing is drawn in node tests). */
export const realAtlas = { manifest, image: {} as HTMLImageElement } as Atlas;
/** An atlas whose manifest has no frames: every cell is "no preview". */
export const emptyAtlas = {
  manifest: { tile: 32, frames: {}, layers: [] } as unknown as SpriteManifest,
  image: {} as HTMLImageElement,
} as Atlas;

/** A shop state with points on and a loaded balance and owned list (tests only). */
export const shopOn = (over: Partial<ShopState> = {}): ShopState => ({
  ...SHOP_OFF,
  on: true,
  owned: [],
  ownedStatus: "ready",
  spend: 300,
  balanceStatus: "ready",
  ...over,
});
