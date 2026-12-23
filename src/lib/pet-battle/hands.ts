/**
 * The three moves as pixel hands (GAM-11, D245): `attack` is Rock, `guard` is Paper and `special` is Scissors. One
 * drawing for the sheets, the board and the arena. Pure code.
 */
import { PET_MOVES, type PetMove } from "./rules";

export type HandBox = readonly [x: number, y: number, w: number, h: number];

export const HAND_W = 14;
export const HAND_H = 13;

const PIXELS: Record<PetMove, readonly string[]> = {
  attack: [
    "..............",
    "..##.##.##....",
    ".###.##.##.##.",
    ".###.##.##.##.",
    ".###.##.##.##.",
    ".###.##.##.##.",
    "..............",
    "########.####.",
    "########.####.",
    ".####...#####.",
    ".############.",
    "..##########..",
    "...########...",
  ],
  guard: [
    "......##......",
    "...##.##.##...",
    "...##.##.##...",
    "...##.##.##.##",
    "...##.##.##.##",
    "...##.##.##.##",
    "...##.##.##.##",
    "##.###########",
    "##.###########",
    ".#############",
    "..###########.",
    "...#########..",
    "....#######...",
  ],
  special: [
    ".##......##...",
    ".##......##...",
    ".###....###...",
    "..##....##....",
    "..###..###....",
    "...##..##.....",
    "...######.##..",
    "..#######.###.",
    "..###########.",
    "..###########.",
    "...#########..",
    "...########...",
    "....######....",
  ],
};

/** Runs of filled pixels, one box per run; equal runs in consecutive rows are one box. */
function boxesOf(rows: readonly string[]): HandBox[] {
  const out: [number, number, number, number][] = [];
  rows.forEach((row, y) => {
    for (const run of row.matchAll(/#+/g)) {
      const x = run.index;
      const w = run[0].length;
      const above = out.find((b) => b[0] === x && b[2] === w && b[1] + b[3] === y);
      if (above) above[3] += 1;
      else out.push([x, y, w, 1]);
    }
  });
  return out;
}

export const HAND_SHAPES = Object.fromEntries(
  PET_MOVES.map((move) => [move, boxesOf(PIXELS[move])]),
) as unknown as Record<PetMove, readonly HandBox[]>;
