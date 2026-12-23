import { chebyshevToRect, KIOSK_REACH } from "@/lib/lottery/near";
import { footprintAtSpec, type ItemSpecLookup } from "./item-spec";
import type { Placement } from "./layout";
import { pathTo, walkTarget, type Tile, type WalkGrid, type WalkWho } from "./walk-path";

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

export type ArenaRect = NonNullable<ReturnType<typeof arenaRect>>;

/**
 * Where a member walks to from across the room (GAM-09, D245): a free tile (never a seat or sit spot) within reach of
 * the arena with the shortest path from `from`, ties row-major. A tile in `avoid` ("x,y": someone rests there) only when
 * no other qualifies. Null when none can be reached.
 */
export function arenaStandTile(
  grid: WalkGrid,
  arena: ArenaRect,
  from: Tile,
  avoid: ReadonlySet<string>,
  who: WalkWho,
): Tile | null {
  const rect = { x: arena.tileX, y: arena.tileY, w: arena.w, h: arena.h };
  let best: { tile: Tile; steps: number; avoided: boolean } | null = null;
  for (let y = 0; y < grid.h; y++) {
    for (let x = 0; x < grid.w; x++) {
      const tile = { x, y };
      if (chebyshevToRect(tile, rect) > KIOSK_REACH) continue;
      const target = walkTarget(grid, tile, who);
      if (!target.ok || target.kind !== "free") continue;
      const path = pathTo(grid, [from], tile, who).path;
      if (!path) continue;
      const avoided = avoid.has(`${x},${y}`);
      if (
        !best ||
        (best.avoided && !avoided) ||
        (best.avoided === avoided && path.length < best.steps)
      )
        best = { tile, steps: path.length, avoided };
    }
  }
  return best?.tile ?? null;
}
