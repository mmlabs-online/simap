import { footprintAtSpec, type ItemSpecLookup } from "./item-spec";
import type { Placement } from "./layout";

/** The library key of the pet battle arena fixture (LAY-07 *Pet arena*, GAM-08). */
export const ARENA_KEY = "arena.pet";

/**
 * Where the two fighters' pets stand on the arena: left faces right, right faces left. Footprint px, so `y` is relative
 * to the footprint's top edge; the feet are on the last row of the box. A 32 x 48 pet goes at the box's top-left, a
 * smaller one at the box's bottom centre.
 */
export const ARENA_FIGHTERS = {
  left: { x: 8, y: -3, w: 32, h: 48 },
  right: { x: 56, y: -3, w: 32, h: 48 },
} as const;

/** The arena art has 16 px of headroom above its 3 x 2 footprint (style guide §8). */
export const ARENA_HEADROOM = 16;

/** The placed arena's footprint in tiles (same size rule as the walk grid), or null. */
export function arenaRect(
  fixtures: readonly Placement[],
  specs: ItemSpecLookup,
): { tileX: number; tileY: number; w: number; h: number } | null {
  const f = fixtures.find((x) => x.sprite === ARENA_KEY);
  if (!f) return null;
  const fp = footprintAtSpec(f.sprite, f.rotation, specs);
  return fp ? { tileX: f.x, tileY: f.y, w: fp[0], h: fp[1] } : null;
}
