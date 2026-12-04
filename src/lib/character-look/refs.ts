import type { CharacterOptionsDto, ColourKind } from "@/lib/character-options/types";
import { indexLookKeys } from "@/lib/character-options/seed";
import { parsePixelLook, type PixelLook } from "@/lib/sprites/pixel-look";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { WARDROBE_SLOTS, type WardrobeItemsDto } from "@/lib/wardrobe/types";
import {
  LOOK_V2_KEYS,
  LOOK_V2_REQUIRED,
  type LookOptions,
  type LookV2Key,
  type PixelLookV2,
} from "./types";

/** Tolerant read of a stored or received value: a valid look in canonical key order, else null. */
export function parseStoredLookV2(v: unknown): PixelLookV2 | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const keys: readonly string[] = LOOK_V2_KEYS;
  if (Object.keys(o).some((k) => !keys.includes(k))) return null;
  const out: Record<string, string> = {};
  for (const k of LOOK_V2_KEYS) {
    const x = Object.hasOwn(o, k) ? o[k] : undefined;
    if (!(LOOK_V2_REQUIRED as readonly string[]).includes(k) && (x === undefined || x === null)) {
      continue;
    }
    if (!isCanonicalUuid(x)) return null;
    out[k] = x;
  }
  return out as PixelLookV2;
}

/** The seeded rows an index look stands for (pants = `pants.0`); null when one of them is missing. */
export function v1Refs(look: PixelLook, opts: LookOptions): PixelLookV2 | null {
  const k = indexLookKeys(look);
  const colour = (kind: ColourKind, key: string) =>
    opts.colours[kind].find((c) => c.builtinKey === key)?.id;
  const skin = colour("skin", k.skin);
  const hair = colour("hair", k.hair);
  const shirt = colour("shirt", k.shirt);
  const pants = colour("pants", k.pants);
  const style = opts.hairStyles.find((s) => s.styleKey === k.style)?.id;
  if (!skin || !hair || !shirt || !pants || !style) return null;
  return { skin, hair, style, shirt, pants };
}

/** What the member wears now, per key: the stored v2 look, else the mapped index look, else nothing. */
export function wornRefs(
  storedV2: unknown,
  storedV1: unknown,
  opts: LookOptions,
): Partial<PixelLookV2> {
  const v2 = parseStoredLookV2(storedV2);
  if (v2) return v2;
  const v1 = parsePixelLook(storedV1);
  return (v1 && v1Refs(v1, opts)) ?? {};
}

type Row = { hidden: boolean };

function rowOf(opts: LookOptions, key: LookV2Key, id: string): Row | undefined {
  switch (key) {
    case "skin":
    case "hair":
    case "shirt":
    case "pants":
      return opts.colours[key].find((c) => c.id === id);
    case "style":
      return opts.hairStyles.find((s) => s.id === id);
    case "top":
      return opts.items.find((i) => i.id === id && (i.slot === "top" || i.slot === "outfit"));
    case "headwear":
    case "face":
      return opts.items.find((i) => i.id === id && i.slot === key);
  }
}

/**
 * The first of `keys` whose ref is refused, else null. A ref is allowed when it names a row of this org (the options
 * come from org-scoped reads only) of the right kind or slot that is visible, or hidden but worn in the same key.
 */
export function refusedKey(
  refs: Partial<PixelLookV2>,
  worn: Partial<PixelLookV2>,
  opts: LookOptions,
  keys: readonly LookV2Key[],
): LookV2Key | null {
  for (const key of keys) {
    const id = refs[key];
    if (id === undefined) continue;
    const row = rowOf(opts, key, id);
    if (!row) return key;
    if (row.hidden && worn[key] !== id) return key;
  }
  return null;
}

/** The two member-readable DTOs as one `LookOptions` (hidden rows kept). */
export function lookOptionsOf(options: CharacterOptionsDto, items: WardrobeItemsDto): LookOptions {
  return {
    colours: options.colours,
    hairStyles: options.hairStyles,
    items: WARDROBE_SLOTS.flatMap((s) => items.items[s] ?? []),
  };
}
