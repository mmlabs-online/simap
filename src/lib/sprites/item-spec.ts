import type { Rotation } from "./layout";
import { resolveFrameKey } from "./frame-key";
import { PLACEABLE_ENTRIES, REGISTRY } from "./registry";
import { allowedRotations } from "./rotations";
import type { Layer } from "./types";

/**
 * One catalog-driven description of a placeable item (SIM-140.1): the validator, `resolveLayout` and the walk
 * grid read behaviour (size, blocking, rotations, what kind of thing it is) from this and from nothing else, so a
 * catalog row without a library entry (`libraryKey: null`, LAY-07 phase 3) is validated, read and walked like a
 * library row. This is a leaf module: it imports only the registry helpers and types, never `map-items`.
 *
 * Phase 3 "kind (furniture / wall / floor)" maps to `layer` (`furniture` / `wall` / `floor`) plus
 * `kind: "fixture" | "floor"` (`customItemSpec`, SIM-140.3); it never maps to `kind` `"seat"` or `"chair"` (OQ-110, OQ-112). `group` is
 * information only: no rule reads it, and a catalog `group_name` never fills it.
 */

/** The same values as `MapItemKind` (pinned by a type test); kept here so this module stays a leaf. */
export type ItemKind = "seat" | "chair" | "fixture" | "floor";

export type ItemSpec = {
  /** Size in tiles at rotation 0 (90/270 swap w and h). */
  w: number;
  h: number;
  /** null = not placeable (avatar, device, effect keys). */
  kind: ItemKind | null;
  /** Information only; never drives behaviour. */
  group: string;
  directional: boolean;
  /** Rotations the item may take: `[0]` when not directional. */
  rotations: readonly Rotation[];
  blocks: boolean;
  layer: Layer;
  /** The library base key whose art draws it, or null for a custom catalog row. */
  libraryKey: string | null;
};

/** The spec of a base key, or null when it is unknown. */
export type ItemSpecLookup = (baseKey: string) => ItemSpec | null;

export const FIXTURE_GROUPS: readonly string[] = [
  "bin",
  "cabinet",
  "chart",
  "circulation",
  "clock",
  "cooler",
  "counter",
  "decor",
  "door",
  "games",
  "label",
  "lamp",
  "marker",
  "music",
  "partition",
  "picture",
  "plant",
  "prop",
  "rack",
  "rug",
  "screen",
  "seating",
  "shelf",
  "sofa",
  "table",
  "wall",
  "whiteboard",
  "window",
];

type SpriteInfo = { group: string; directional: boolean };

/** Base keys only: a directional sprite is stored without its `.n/.e/.s/.w` suffix (A3). */
const SPRITES: ReadonlyMap<string, SpriteInfo> = (() => {
  const map = new Map<string, SpriteInfo>();
  for (const [key, entry] of PLACEABLE_ENTRIES) {
    if (entry.dir === null) map.set(key, { group: entry.group, directional: false });
  }
  for (const [key, entry] of PLACEABLE_ENTRIES) {
    if (entry.dir !== null) map.set(key.slice(0, -2), { group: entry.group, directional: true });
  }
  return map;
})();

/** Group and directional flag of a base sprite key, or null when the registry has none. */
export function spriteInfo(sprite: string): SpriteInfo | null {
  return SPRITES.get(sprite) ?? null;
}

/** Footprint in tiles for a base key at a rotation, read from the registry (never swapped here). */
export function footprintOf(sprite: string, rotation: Rotation): [number, number] | null {
  const key = resolveFrameKey(sprite, rotation);
  if (key === null) return null;
  return REGISTRY[key].tiles ?? [1, 1];
}

/**
 * Size of a base key at rotation 0 in tiles, or null when unknown. Lives here, not in `map-items`,
 * because `map-items/library.ts` imports the validator (a back-import would be a load-order cycle).
 *
 * @deprecated Legacy size lookup, kept for tests; read an `ItemSpecLookup` instead (SIM-140.2).
 */
export type FootprintLookup = (baseKey: string) => readonly [number, number] | null;

/**
 * The registry's sizes (a partial wall without a rotation-0 frame counts as 1x1, like the library seed).
 *
 * @deprecated Use `registrySpecs`.
 */
export const registryFootprints: FootprintLookup = (k) =>
  spriteInfo(k) ? (footprintOf(k, 0) ?? [1, 1]) : null;

/**
 * Footprint at a rotation from a lookup: null without a frame for the rotation or a size; 90/270 swap w and h.
 *
 * @deprecated Use `footprintAtSpec`.
 */
export function footprintAt(
  sprite: string,
  rotation: Rotation,
  lookup: FootprintLookup,
): [number, number] | null {
  if (resolveFrameKey(sprite, rotation) === null) return null;
  const size = lookup(sprite);
  if (size === null) return null;
  return rotation === 90 || rotation === 270 ? [size[1], size[0]] : [size[0], size[1]];
}

function kindOf(info: SpriteInfo): ItemKind | null {
  if (info.group === "desk") return "seat";
  if (info.group === "chair") return "chair";
  if (FIXTURE_GROUPS.includes(info.group)) return "fixture";
  if (info.group === "floor" && !info.directional) return "floor";
  return null;
}

const REGISTRY_SPECS: ReadonlyMap<string, ItemSpec> = (() => {
  const map = new Map<string, ItemSpec>();
  for (const [key, info] of SPRITES) {
    const rotations: readonly Rotation[] = info.directional ? allowedRotations(key) : [0];
    const frame = resolveFrameKey(key, 0) ?? resolveFrameKey(key, rotations[0]);
    if (frame === null) continue;
    const [w, h] = registryFootprints(key) ?? [1, 1];
    map.set(key, {
      w,
      h,
      kind: kindOf(info),
      group: info.group,
      directional: info.directional,
      rotations,
      blocks: REGISTRY[frame].blocks,
      layer: REGISTRY[frame].layer,
      libraryKey: key,
    });
  }
  return map;
})();

/** Library rows: built from the sprite registry exactly as the validator read it before SIM-140.1. */
export const registrySpecs: ItemSpecLookup = (k) => REGISTRY_SPECS.get(k) ?? null;

export type CustomItemKind = "furniture" | "wall" | "floor";

/** The columns of an Admin-created catalog row that define its behaviour (D151). */
export type CustomSpecInput = { kind: CustomItemKind; blocks: boolean; directional: boolean };

/** A server-made key: `custom.` + 1-9 digits without a leading zero (same as `map_items_custom_key_check`). */
export const CUSTOM_KEY_RE = /^custom\.[1-9][0-9]{0,8}$/;

export function isCustomKey(key: string): boolean {
  return CUSTOM_KEY_RE.test(key);
}

/**
 * The spec of an Admin-created row, built from its columns. Fails closed (null) for a non-custom key, an unknown
 * kind or a non-boolean flag; a floor must be 1x1, non-blocking and non-directional. It never yields kind `seat`
 * or `chair` (OQ-112).
 */
export function customItemSpec(row: {
  builtinKey: string;
  w: number;
  h: number;
  custom?: CustomSpecInput | null;
}): ItemSpec | null {
  const c = row.custom;
  if (!isCustomKey(row.builtinKey) || !c || typeof c !== "object") return null;
  const { kind, blocks, directional } = c;
  if (kind !== "furniture" && kind !== "wall" && kind !== "floor") return null;
  if (typeof blocks !== "boolean" || typeof directional !== "boolean") return null;
  if (kind === "floor" && (blocks || directional || row.w !== 1 || row.h !== 1)) return null;
  return {
    w: row.w,
    h: row.h,
    kind: kind === "floor" ? "floor" : "fixture",
    group: "custom",
    directional,
    rotations: directional ? [0, 90, 180, 270] : [0],
    blocks,
    layer: kind,
    libraryKey: null,
  };
}

/**
 * A lookup over catalog rows: a row of a library key takes its size from the row and everything else from the
 * registry (registry first, so a malformed row never shadows a library key); a `custom.<n>` row with its `custom`
 * columns builds its spec from them (`customItemSpec`), else null; a key without a row goes to `fallback`, else null.
 */
export function catalogSpecs(
  rows: readonly {
    builtinKey: string;
    w: number;
    h: number;
    custom?: CustomSpecInput;
  }[],
  fallback?: ItemSpecLookup,
): ItemSpecLookup {
  const bySize = new Map<string, ItemSpec | null>();
  for (const r of rows) {
    const base = registrySpecs(r.builtinKey);
    bySize.set(r.builtinKey, base ? { ...base, w: r.w, h: r.h } : customItemSpec(r));
  }
  return (key) => (bySize.has(key) ? bySize.get(key)! : (fallback?.(key) ?? null));
}

/**
 * The legacy size lookup as a spec lookup: the base's spec with the lookup's size, null when either is null.
 *
 * @deprecated Build the lookup with `catalogSpecs` instead.
 */
export function specsWithSizes(
  sizes: FootprintLookup,
  base: ItemSpecLookup = registrySpecs,
): ItemSpecLookup {
  return (key) => {
    const spec = base(key);
    const size = spec === null ? null : sizes(key);
    return spec === null || size === null ? null : { ...spec, w: size[0], h: size[1] };
  };
}

/** Footprint at a rotation; 90/270 swap w and h. */
export function footprintOfSpec(spec: ItemSpec, rotation: Rotation): [number, number] {
  return rotation === 90 || rotation === 270 ? [spec.h, spec.w] : [spec.w, spec.h];
}

/**
 * Footprint at a rotation from a spec lookup: null for an unknown key or a rotation a directional item may not
 * take; 90/270 swap w and h. A non-directional spec has a footprint at every rotation, like `footprintAt`.
 */
export function footprintAtSpec(
  sprite: string,
  rotation: Rotation,
  specs: ItemSpecLookup,
): [number, number] | null {
  const spec = specs(sprite);
  if (!spec || (spec.directional && !spec.rotations.includes(rotation))) return null;
  return footprintOfSpec(spec, rotation);
}

/** The next rotation of a directional item (its allowed rotations in order, wrapping); 0 when not directional. */
export function nextRotationOf(spec: ItemSpec, rotation: Rotation): Rotation {
  return spec.rotations[(spec.rotations.indexOf(rotation) + 1) % spec.rotations.length];
}
