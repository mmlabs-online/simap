import { fnv1a } from "@/lib/sprites/avatar";
import type { Tile, WalkGrid } from "@/lib/sprites/walk-path";

/** The 4-connected regions of free tiles (the walk step rule), in row-major order of their first tile. */
function freeRegions({ w, h, free }: Pick<WalkGrid, "w" | "h" | "free">): Set<number>[] {
  const regions: Set<number>[] = [];
  const seen = new Uint8Array(w * h);
  for (let start = 0; start < w * h; start++) {
    if (free[start] !== 1 || seen[start]) continue;
    seen[start] = 1;
    const queue = [start];
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head]!;
      const x = i % w;
      const near = [i - w, i + w, x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1];
      for (const next of near) {
        if (next < 0 || next >= w * h || free[next] !== 1 || seen[next]) continue;
        seen[next] = 1;
        queue.push(next);
      }
    }
    regions.push(new Set(queue));
  }
  return regions;
}

/**
 * PRE-16 / OQ-289: where a character appears in a lobby. Only the largest region of free tiles counts, so nobody
 * appears in a pocket closed off by furniture (BUG-044); between equal regions, one with a door entry, else the first
 * in row-major order. In it, a door entry tile, else any of its tiles (row-major), picked by `fnv1a(memberId)` so a
 * member always gets the same tile; null when there is no free tile.
 */
export function spawnTile(
  grid: Pick<WalkGrid, "w" | "h" | "entries" | "free">,
  memberId: string,
): Tile | null {
  const hasEntry = (r: Set<number>) => grid.entries.some((t) => r.has(t.y * grid.w + t.x));
  // The sort is stable, so regions that still tie keep their row-major order.
  const region = freeRegions(grid).sort(
    (a, b) => b.size - a.size || Number(hasEntry(b)) - Number(hasEntry(a)),
  )[0];
  if (!region) return null;
  let pool = grid.entries.filter((t) => region.has(t.y * grid.w + t.x));
  if (pool.length === 0) {
    pool = [...region]
      .sort((a, b) => a - b)
      .map((i) => ({ x: i % grid.w, y: Math.floor(i / grid.w) }));
  }
  return pool[fnv1a(memberId) % pool.length]!;
}
