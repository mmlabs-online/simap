import type { Direction } from "./types";
import { pathTo, walkTarget, type Tile, type WalkGrid } from "./walk-path";

const NEIGHBOURS: ReadonlyArray<{ dir: Direction; dx: number; dy: number }> = [
  { dir: "n", dx: 0, dy: -1 },
  { dir: "e", dx: 1, dy: 0 },
  { dir: "s", dx: 0, dy: 1 },
  { dir: "w", dx: -1, dy: 0 },
];

/**
 * The tile a refused sitter stands on instead (PRE-09 *Sit spot occupancy*): the free 4-neighbour of the spot that is
 * closest by walking path from `from`. A tie goes to the tile the spot faces, then n, e, s, w. Blocked, seat, sit-spot
 * and out-of-room tiles and unreachable neighbours are skipped; null when none is left.
 */
export function fallbackTile(
  grid: WalkGrid,
  spot: Tile,
  from: Tile,
  taken: ReadonlySet<string> = new Set(),
): Tile | null {
  const facing = grid.sitSpots[`${spot.x},${spot.y}`]?.dir;
  const order = [...NEIGHBOURS].sort((a, b) => Number(b.dir === facing) - Number(a.dir === facing));
  let best: { tile: Tile; len: number } | null = null;
  for (const n of order) {
    const tile = { x: spot.x + n.dx, y: spot.y + n.dy };
    const t = walkTarget(grid, tile, { takenSitSpots: taken });
    if (!t.ok || t.kind !== "free") continue;
    const same = tile.x === from.x && tile.y === from.y;
    const len = same
      ? 0
      : (pathTo(grid, [from], tile, { takenSitSpots: taken }).path?.length ?? -1);
    if (len < 0) continue;
    if (best === null || len < best.len) best = { tile, len };
  }
  return best?.tile ?? null;
}
