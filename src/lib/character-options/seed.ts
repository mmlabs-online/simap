import { HAIR_RAMP, SHIRT_RAMP, SKIN_RAMP } from "@/lib/sprites/avatar";
import type { PixelLook } from "@/lib/sprites/pixel-look";

// Mirrors the seed in db/migrations/20261204180000_character_options.sql (GAME-013); a drift test keeps them equal.
export const COLOUR_KINDS = ["skin", "hair", "shirt", "pants"] as const;
export type ColourKind = (typeof COLOUR_KINDS)[number];

/** Starter "pants and shoes" list; index 0 is today's jeans colour. */
export const PANTS_STARTER = [
  "#247cc6",
  "#353b45",
  "#8b95a7",
  "#c9a27a",
  "#a5805c",
  "#236e6b",
] as const;

/** Built-in hair style art ids (`avatar.hair.<id>.*`). */
export const BUILTIN_HAIR_STYLES = [1, 2, 3, 4, 5, 6, 7] as const;

export const DEFAULT_PANTS_KEY = "pants.0";

const RAMPS: Record<ColourKind, readonly string[]> = {
  skin: SKIN_RAMP,
  hair: HAIR_RAMP,
  shirt: SHIRT_RAMP,
  pants: PANTS_STARTER,
};
const TITLE: Record<ColourKind, string> = {
  skin: "Skin",
  hair: "Hair",
  shirt: "Shirt",
  pants: "Pants",
};

export type SeedColour = {
  kind: ColourKind;
  builtinKey: string;
  name: string;
  hex: string;
  sort: number;
};
export type SeedHairStyle = { styleKey: number; name: string; sort: number };

export const SEED_COLOURS: readonly SeedColour[] = COLOUR_KINDS.flatMap((kind) =>
  RAMPS[kind].map((hex, i) => ({
    kind,
    builtinKey: `${kind}.${i}`,
    name: `${TITLE[kind]} ${i + 1}`,
    hex,
    sort: i,
  })),
);

export const SEED_HAIR_STYLES: readonly SeedHairStyle[] = BUILTIN_HAIR_STYLES.map(
  (styleKey, i) => ({
    styleKey,
    name: `Style ${styleKey}`,
    sort: i,
  }),
);

/** Seeded rows an index look (`members.pixel_look`) stands for: colours by builtin key, the style by style key. */
export function indexLookKeys(look: PixelLook) {
  return {
    skin: `skin.${look.skin}`,
    hair: `hair.${look.hair}`,
    shirt: `shirt.${look.shirt}`,
    pants: DEFAULT_PANTS_KEY,
    style: look.style as number,
  };
}
