import type { ColourKind } from "@/lib/character-options/types";
import type { HairMode } from "@/lib/sprites/character";
import type { WardrobeSlot } from "@/lib/wardrobe/types";

/** A member's look in reference form (VIS-06, D143): ids of the org's option and item rows. */
export type PixelLookV2 = {
  skin: string;
  hair: string;
  style: string;
  shirt: string;
  pants: string;
  /** A `top` or an `outfit` item. */
  top?: string;
  headwear?: string;
  face?: string;
  /** A `pet` item; one pet at a time, absent = no pet (VIS-08). */
  pet?: string;
};

/** Canonical key order of a stored look. */
export const LOOK_V2_KEYS = [
  "skin",
  "hair",
  "style",
  "shirt",
  "pants",
  "top",
  "headwear",
  "face",
  "pet",
] as const;
export type LookV2Key = (typeof LOOK_V2_KEYS)[number];

export const LOOK_V2_REQUIRED = [
  "skin",
  "hair",
  "style",
  "shirt",
  "pants",
] as const satisfies readonly LookV2Key[];

export const LOOK_V2_LIMITS = { bodyBytes: 1024 } as const;

/** The org's rows a look can point at; a structural subset of the option and wardrobe DTOs, hidden rows included. */
export type LookOptions = {
  colours: Record<
    ColourKind,
    { id: string; builtinKey: string | null; hex: string; hidden: boolean }[]
  >;
  hairStyles: { id: string; styleKey: number; hidden: boolean }[];
  items: {
    id: string;
    slot: WardrobeSlot;
    builtinKey: string | null;
    hairMode: HairMode | null;
    recolourable: boolean;
    hidden: boolean;
    /** Sheet version of an uploaded item; null for a builtin item. */
    imageVersion: number | null;
  }[];
};
