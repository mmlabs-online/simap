import keys from "./keys.json";
import type { Layer, RegistryEntry } from "./types";

export const REGISTRY: Readonly<Record<string, RegistryEntry>> = keys as unknown as Record<
  string,
  RegistryEntry
>;

/** Every registry frame key, sorted. */
export const FRAME_KEYS: readonly string[] = Object.keys(REGISTRY).sort();

/** Frame keys the manifest must contain (every registry key not marked `optional`), sorted. */
export const REQUIRED_FRAME_KEYS: readonly string[] = FRAME_KEYS.filter(
  (k) => !REGISTRY[k].optional,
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
