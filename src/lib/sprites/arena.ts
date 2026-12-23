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
