import type { Rotation } from "./layout";
import { REGISTRY } from "./registry";
import type { Direction } from "./types";

export const ROTATION_TO_DIR: Record<Rotation, Direction> = { 0: "s", 90: "e", 180: "n", 270: "w" };

/** Frame key for a sprite and rotation: a real directional key, else the plain key, else null. */
export function resolveFrameKey(sprite: string, rotation: Rotation): string | null {
  const dir = ROTATION_TO_DIR[rotation];
  const directional = `${sprite}.${dir}`;
  if (Object.hasOwn(REGISTRY, directional) && REGISTRY[directional].dir === dir) return directional;
  return Object.hasOwn(REGISTRY, sprite) ? sprite : null;
}
