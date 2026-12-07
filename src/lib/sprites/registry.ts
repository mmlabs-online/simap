import keys from "./keys.json";
import type { Layer, RegistryEntry } from "./types";

export const REGISTRY: Readonly<Record<string, RegistryEntry>> = keys as unknown as Record<
  string,
  RegistryEntry
>;

/** Every registry frame key, sorted. */
export const FRAME_KEYS: readonly string[] = Object.keys(REGISTRY).sort();

/** Frame keys the manifest must contain (every registry key not marked `optional` or `artOf`), sorted. */
export const REQUIRED_FRAME_KEYS: readonly string[] = FRAME_KEYS.filter(
  (k) => !REGISTRY[k].optional && !REGISTRY[k].artOf,
);

/** Draw layers, bottom to top. */
export const LAYERS: readonly Layer[] = [
  "floor",
  "wall",
  "shadow",
  "furniture",
  "avatar",
  "overlay",
];

export function isFrameKey(key: string): boolean {
  return Object.hasOwn(REGISTRY, key);
}

/** A key a layout, palette or library may use: a registry key that is not a variant of another key. */
export function isPlaceableKey(key: string): boolean {
  return isFrameKey(key) && REGISTRY[key].variantOf === undefined;
}

/** `[key, entry]` of every placeable registry key. */
export const PLACEABLE_ENTRIES: readonly (readonly [string, RegistryEntry])[] = Object.entries(
  REGISTRY,
).filter(([, e]) => e.variantOf === undefined);
