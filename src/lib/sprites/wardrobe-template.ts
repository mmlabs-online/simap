// Cell layout of the wardrobe slot templates (VIS-07). A deliberate copy of the geometry in
// scripts/sprites/template.mjs (lib cannot import scripts); wardrobe-template.test.ts locks them together.
import type { WardrobeSlot } from "@/lib/sprites/wardrobe";

export const WARDROBE_TEMPLATE_CELL = 32;
export const WARDROBE_TEMPLATE_PAD = 4;
export const WARDROBE_TEMPLATE_LABEL = 8;
const PX = WARDROBE_TEMPLATE_CELL + 2 * WARDROBE_TEMPLATE_PAD;
const PY = WARDROBE_TEMPLATE_LABEL + WARDROBE_TEMPLATE_CELL + 2 * WARDROBE_TEMPLATE_PAD;
const DIRS = ["s", "e", "n", "w"] as const;

const BODY_ROWS: ((d: string) => string)[] = [
  (d) => `stand.${d}`,
  (d) => `walk.${d}.0`,
  (d) => `walk.${d}.1`,
  (d) => `walk.${d}.2`,
  (d) => `walk.${d}.3`,
  (d) => `sit.${d}`,
  (d) => `type.${d}.1`,
];
const ROWS: Record<WardrobeSlot, ((d: string) => string)[]> = {
  top: BODY_ROWS,
  outfit: BODY_ROWS,
  headwear: [(d) => d],
  face: [(d) => d],
};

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

export function wardrobeTemplate(slot: WardrobeSlot): {
  width: number;
  height: number;
  cells: WardrobeTemplateCell[];
} {
  const rows = ROWS[slot];
  const cells: WardrobeTemplateCell[] = [];
  rows.forEach((f, r) =>
    DIRS.forEach((d, c) => {
      const suffix = f(d);
      cells.push({
        suffix,
        label: suffix,
        rect: [
          c * PX + WARDROBE_TEMPLATE_PAD,
          r * PY + WARDROBE_TEMPLATE_LABEL + WARDROBE_TEMPLATE_PAD,
          WARDROBE_TEMPLATE_CELL,
          WARDROBE_TEMPLATE_CELL,
        ],
        required: isRequired(suffix),
      });
    }),
  );
  return { width: DIRS.length * PX, height: rows.length * PY, cells };
}
