/**
 * The visible outline of an east-facing pet frame, so two pets on the arena can be moved until their pixels touch
 * (GAM-11 *The fight*, D249). Pure code.
 */
import { ARENA_FIGHTERS } from "./arena";

/**
 * Per row, top to bottom: how far the rightmost opaque pixel reaches past the frame's middle, `x + 1 - w / 2`; null for
 * an empty row. The same value holds for the mirrored pet on the right.
 */
export type Front = readonly (number | null)[];

/** The front of each row of RGBA pixels; a pixel counts from half opaque. */
export function frontProfile(rgba: ArrayLike<number>, w: number, h: number): Front {
  return Array.from({ length: h }, (_, y) => {
    for (let x = w - 1; x >= 0; x--) if (rgba[(y * w + x) * 4 + 3]! >= 128) return x + 1 - w / 2;
    return null;
  });
}

/** Between the middles of the two fighters' boxes. */
const APART = ARENA_FIGHTERS.right.x - ARENA_FIGHTERS.left.x;

/**
 * How far two pets facing each other, `liftA` and `liftB` px above the floor, must close in together for their pixels to
 * overlap by 1 px in the tightest row they share. `rows` counts the shared rows; `frontA` is the left pet's front in that
 * tightest one. Without a shared row each pet's furthest pixel counts, which never brings them too close.
 */
export function reachOf(
  a: Front,
  liftA: number,
  b: Front,
  liftB: number,
): { reach: number; rows: number; frontA: number } {
  let rows = 0;
  let sum = -Infinity;
  let frontA = 0;
  for (const [i, va] of a.entries()) {
    // The same height above the floor in `b`, whose bottom row is its last one.
    const j = b.length - a.length + i + liftB - liftA;
    const vb = b[j];
    if (va === null || vb === null || vb === undefined) continue;
    rows++;
    if (va + vb > sum) {
      sum = va + vb;
      frontA = va;
    }
  }
  if (rows === 0) {
    const furthest = (f: Front) => {
      const all = f.filter((v) => v !== null);
      return all.length > 0 ? Math.max(...all) : 0;
    };
    frontA = furthest(a);
    sum = frontA + furthest(b);
  }
  return { reach: APART - sum + 1, rows, frontA };
}
