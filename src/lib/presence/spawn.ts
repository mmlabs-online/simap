import { fnv1a } from "@/lib/sprites/avatar";
import type { Tile, WalkGrid } from "@/lib/sprites/walk-path";

/**
 * PRE-16 / OQ-289: where a character appears in a lobby. A free door entry tile, else any free walkable tile
 * (row-major), picked by `fnv1a(memberId)` so a member always gets the same tile; null when there is none.
 */
export function spawnTile(
  grid: Pick<WalkGrid, "w" | "h" | "entries" | "free">,
  memberId: string,
): Tile | null {
  const entries = grid.entries.filter((t) => grid.free[t.y * grid.w + t.x] === 1);
  let pool = entries;
  if (pool.length === 0) {
    pool = [];
    for (let y = 0; y < grid.h; y++) {
      for (let x = 0; x < grid.w; x++) if (grid.free[y * grid.w + x] === 1) pool.push({ x, y });
    }
  }
  if (pool.length === 0) return null;
  return pool[fnv1a(memberId) % pool.length]!;
}
