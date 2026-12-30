import type { Rotation } from "./layout";
import { ROTATION_TO_DIR } from "./frame-key";
import { isSceneKey, SCENE_TET_BENCH_KEY, SCENE_TET_KEY } from "./scene";
import type { Direction } from "./types";
import { XIDACH_CHAIRS, XIDACH_LARGE_KEY } from "./xidach";

/** How a sittable library item faces: a fixed direction, or the one its rotation gives. */
export type SitRule = { dir: Direction | "rotation"; pose?: "stand" };

/**
 * A tile a person can hold and the way they face there. `pose: "stand"` = a standing spot (PRE-17), `scene` = a place of
 * a scene item, named by the footprint origin `"x,y"` of its placed scene, `chair` = a chair of the large xì dách set (GAM-13 *Chairs*: 0 = banker, 1 to 6 = player seat).
 */
export type SitSpot = {
  x: number;
  y: number;
  dir: Direction;
  pose?: "stand";
  scene?: string;
  chair?: number;
};

/**
 * Sit rules by library key (LAY-07 *Sittable items*). Library metadata, not an Admin setting. `sofa` faces its rotation
 * (s, e or w; north is never allowed, SIM-252), and its seating row or column is the footprint edge on that side (OQ-123).
 * The Tết bamboo bench always faces the viewer, so its spots are its front row. The Tết corner's are standing spots.
 */
export const SIT_RULES: Readonly<Record<string, SitRule>> = {
  "chair.public": { dir: "rotation" },
  sofa: { dir: "rotation" },
  [SCENE_TET_KEY]: { dir: "s", pose: "stand" },
  [SCENE_TET_BENCH_KEY]: { dir: "s" },
};

/**
 * The sit spots of one placed item: one per tile of the footprint edge on the facing side. `fw`/`fh` is the rotated
 * footprint. Other rows stay blocking and are not spots. No rule (or a null key) gives none. The large xì dách set
 * gives its seven chairs, which face different ways; who may sit on one is the server's rule (GAM-16).
 */
export function sitSpotsOf(
  libraryKey: string | null,
  x: number,
  y: number,
  fw: number,
  fh: number,
  rotation: Rotation,
): SitSpot[] {
  if (libraryKey === XIDACH_LARGE_KEY)
    return XIDACH_CHAIRS.map((c, chair) => ({ x: x + c.x, y: y + c.y, dir: c.dir, chair }));
  const rule = libraryKey === null ? undefined : SIT_RULES[libraryKey];
  if (!rule) return [];
  const dir = rule.dir === "rotation" ? ROTATION_TO_DIR[rotation] : rule.dir;
  const spots: SitSpot[] = [];
  const extra = {
    ...(rule.pose ? { pose: rule.pose } : {}),
    ...(isSceneKey(libraryKey!) ? { scene: `${x},${y}` } : {}),
  };
  if (dir === "s" || dir === "n") {
    const row = dir === "s" ? y + fh - 1 : y;
    for (let dx = 0; dx < fw; dx++) spots.push({ x: x + dx, y: row, dir, ...extra });
  } else {
    const col = dir === "e" ? x + fw - 1 : x;
    for (let dy = 0; dy < fh; dy++) spots.push({ x: col, y: y + dy, dir, ...extra });
  }
  return spots;
}
