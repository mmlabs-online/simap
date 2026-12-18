import type { Rotation } from "./layout";
import type { Direction } from "./types";

/** SIM-049: these directional items face north or south only (rotation 0 or 180). */
const NS_ONLY: ReadonlySet<string> = new Set(["clock.wall", "screen.projector"]);

/** SIM-252: the sofa has south art (plain `sofa`) and vertical e/w art, no north art. */
const ESW_ONLY: ReadonlySet<string> = new Set(["sofa"]);

const ALL_ROTATIONS: readonly Rotation[] = [0, 90, 180, 270];
const ALL_DIRS: readonly Direction[] = ["n", "e", "s", "w"];

/** Rotations a directional base key may take. */
export const allowedRotations = (base: string): readonly Rotation[] =>
  NS_ONLY.has(base) ? [0, 180] : ESW_ONLY.has(base) ? [0, 90, 270] : ALL_ROTATIONS;

/** Art directions a directional base key has. */
export const allowedDirs = (base: string): readonly Direction[] =>
  NS_ONLY.has(base) ? ["n", "s"] : ESW_ONLY.has(base) ? ["s", "e", "w"] : ALL_DIRS;

export const rotationAllowed = (base: string, rotation: number): boolean =>
  (allowedRotations(base) as readonly number[]).includes(rotation);

/** The next rotation in the editor's turn order. */
export function nextRotation(base: string, rotation: Rotation): Rotation {
  const list = allowedRotations(base);
  const i = list.indexOf(rotation);
  return i < 0 ? list[0] : list[(i + 1) % list.length];
}
