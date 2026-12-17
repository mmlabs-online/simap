// Cell layout of the wardrobe slot templates (VIS-07, pets VIS-08 phase 2). A deliberate copy of the geometry in
// scripts/sprites/template.mjs (lib cannot import scripts); wardrobe-template.test.ts locks them together.
import type { UploadSlot } from "@/lib/sprites/wardrobe";

const DIRS = ["s", "e", "n", "w"] as const;

type Geometry = {
  cell: number;
  /** Cell offset inside its pitch box. */
  padX: number;
  padY: number;
  pitchX: number;
  pitchY: number;
};

/** Body and head slots: 32 px cells, 40 x 48 pitch (4 px pad, 8 px label row). */
const CHARACTER_GEOMETRY: Geometry = { cell: 32, padX: 4, padY: 12, pitchX: 40, pitchY: 48 };
/** Pets: 16 px cells; the 32 px pitch leaves room for labels such as `walk.s.0` (31 px wide). */
const PET_GEOMETRY: Geometry = { cell: 16, padX: 8, padY: 12, pitchX: 32, pitchY: 32 };

/** Where a pet's feet stand in its 16 x 16 cell: bottom centre, the anchor of the starter pet frames. */
export const PET_SHEET_ANCHOR: [number, number] = [8, 16];

const BODY_ROWS: ((d: string) => string)[] = [
  (d) => `stand.${d}`,
  (d) => `walk.${d}.0`,
  (d) => `walk.${d}.1`,
  (d) => `walk.${d}.2`,
  (d) => `walk.${d}.3`,
  (d) => `sit.${d}`,
  (d) => `type.${d}.1`,
];
const ROWS: Record<Exclude<UploadSlot, "pet">, ((d: string) => string)[]> = {
  top: BODY_ROWS,
  outfit: BODY_ROWS,
  headwear: [(d) => d],
  face: [(d) => d],
};

/** Pet cells in order, four per row: walk s / e / n frames 0-3, then sit s, e, n and sleep (no `w`: mirrored from `e`). */
const PET_GRID: string[][] = [
  ["s", "e", "n"].map((d) => [0, 1, 2, 3].map((n) => `walk.${d}.${n}`)),
  [["sit.s", "sit.e", "sit.n", "sleep"]],
].flat();

export type WardrobeTemplateCell = {
  suffix: string;
  /** Name used in error messages, for example `walk.e.2` or `s`. */
  label: string;
  /** x, y, width, height in sheet pixels. */
  rect: [number, number, number, number];
  required: boolean;
};

/** Required: every s, e, n frame; `w` frames and `trim.*` are optional. */
function isRequired(suffix: string): boolean {
  return !suffix.startsWith("trim.") && !suffix.split(".").includes("w");
}

export function wardrobeTemplate(slot: UploadSlot): {
  width: number;
  height: number;
  cells: WardrobeTemplateCell[];
} {
  const g = slot === "pet" ? PET_GEOMETRY : CHARACTER_GEOMETRY;
  const grid = slot === "pet" ? PET_GRID : ROWS[slot].map((f) => DIRS.map((d) => f(d)));
  const cells: WardrobeTemplateCell[] = [];
  grid.forEach((row, r) =>
    row.forEach((suffix, c) => {
      cells.push({
        suffix,
        label: suffix,
        rect: [c * g.pitchX + g.padX, r * g.pitchY + g.padY, g.cell, g.cell],
        required: isRequired(suffix),
      });
    }),
  );
  return { width: grid[0].length * g.pitchX, height: grid.length * g.pitchY, cells };
}
