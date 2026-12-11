import type { RoomFrame } from "./types";

/** Wall thickness per side in tiles: the north wall has a top and a face row (3/4 view, spec LAY-01). */
export const WALL_RING = { n: 2, e: 1, s: 1, w: 1 } as const;

/** The free interior of a room of `w` x `h` tiles; without a perimeter it is the whole grid. */
export function roomFrame(w: number, h: number, perimeter: boolean): RoomFrame {
  if (!perimeter) return { w, h, perimeter, interior: { x: 0, y: 0, w, h } };
  const { n, e, s, w: west } = WALL_RING;
  const interior =
    w < west + e + 1 || h < n + s + 1 ? null : { x: west, y: n, w: w - west - e, h: h - n - s };
  return { w, h, perimeter, interior };
}
