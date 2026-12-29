import type { Rotation } from "./layout";
import { ROTATION_TO_DIR } from "./frame-key";
import { SCENE_TET_BENCH_KEY } from "./scene";
import type { Direction } from "./types";

/** How a sittable library item faces: a fixed direction, or the one its rotation gives. */
export type SitRule = { dir: Direction | "rotation" };

/** A tile a person can sit on and the way they face there. */
export type SitSpot = { x: number; y: number; dir: Direction };

/**
 * Sit rules by library key (LAY-07 *Sittable items*). Library metadata, not an Admin setting. `sofa` faces its rotation
 * (s, e or w; north is never allowed, SIM-252), and its seating row or column is the footprint edge on that side (OQ-123).
 * The Tết bamboo bench always faces the viewer, so its spots are its front row.
 */
export const SIT_RULES: Readonly<Record<string, SitRule>> = {
  "chair.public": { dir: "rotation" },
  sofa: { dir: "rotation" },
  [SCENE_TET_BENCH_KEY]: { dir: "s" },
};

/**
 * The sit spots of one placed item: one per tile of the footprint edge on the facing side. `fw`/`fh` is the rotated
 * footprint. Other rows stay blocking and are not spots. No rule (or a null key) gives none.
 */
export function sitSpotsOf(
  libraryKey: string | null,
  x: number,
  y: number,
  fw: number,
  fh: number,
  rotation: Rotation,
): SitSpot[] {
  const rule = libraryKey === null ? undefined : SIT_RULES[libraryKey];
  if (!rule) return [];
  const dir = rule.dir === "rotation" ? ROTATION_TO_DIR[rotation] : rule.dir;
  const spots: SitSpot[] = [];
  if (dir === "s" || dir === "n") {
    const row = dir === "s" ? y + fh - 1 : y;
    for (let dx = 0; dx < fw; dx++) spots.push({ x: x + dx, y: row, dir });
  } else {
    const col = dir === "e" ? x + fw - 1 : x;
    for (let dy = 0; dy < fh; dy++) spots.push({ x: col, y: y + dy, dir });
  }
  return spots;
}
