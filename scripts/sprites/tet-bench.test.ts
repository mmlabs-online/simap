import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { drawTetBench, previewSheet } from "./tet-bench.mjs";
import { OUTLINE } from "./tet.mjs";

const SPEC = readFileSync("docs/art/style-guide.md", "utf8");
const palette = new Set(
  SPEC.slice(SPEC.indexOf("## 3. Palette"), SPEC.indexOf("## 4. Drawing rules")).match(
    /#[0-9a-f]{6}/g,
  ),
);
type Img = { w: number; h: number; data: Uint8Array };
const hex = (img: Img, x: number, y: number) => {
  const p = (y * img.w + x) * 4;
  return "#" + [0, 1, 2].map((i) => img.data[p + i]!.toString(16).padStart(2, "0")).join("");
};
const opaque = (img: Img, x: number, y: number) =>
  x >= 0 && y >= 0 && x < img.w && y < img.h && img.data[(y * img.w + x) * 4 + 3] !== 0;
const art = drawTetBench() as Img;

describe("Tết bamboo bench art (SIM-300)", () => {
  it("is 96 x 128 (3 x 4 tiles)", () => {
    expect([art.w, art.h]).toEqual([96, 128]);
  });

  it("fills the front row in all three columns (the bench) and rises into the overhang", () => {
    for (let col = 0; col < 3; col++) {
      const xs = [...Array(32).keys()].map((x) => col * 32 + x);
      // Row 115 is where the seated hips are; rows 16 and 96 to 127 are the backdrop and the bench.
      for (const y of [16, 96, 115, 121])
        expect(
          xs.some((x) => opaque(art, x, y)),
          `column ${col}, row ${y}`,
        ).toBe(true);
    }
  });

  it("uses only style guide section 3 colours with alpha 0 or 255, and its silhouette edge is the outline", () => {
    for (let y = 0; y < art.h; y++) {
      for (let x = 0; x < art.w; x++) {
        const a = art.data[(y * art.w + x) * 4 + 3];
        expect(a === 0 || a === 255).toBe(true);
        if (!a) continue;
        expect(palette.has(hex(art, x, y)), `${x},${y} ${hex(art, x, y)}`).toBe(true);
        const edge = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([dx, dy]) => !opaque(art, x + dx!, y + dy!));
        if (edge) expect(hex(art, x, y), `${x},${y}`).toBe(OUTLINE);
      }
    }
  });

  it("the review sheet is drawn", () => {
    expect((previewSheet() as Img).w).toBeGreaterThan(96 * 4);
  });
});
