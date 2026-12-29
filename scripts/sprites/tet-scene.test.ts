import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { drawTetScene, previewSheet } from "./tet-scene.mjs";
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
const art = drawTetScene() as Img;

describe("Tết corner art (SIM-297)", () => {
  it("is 96 x 128 (3 x 4 tiles)", () => {
    expect([art.w, art.h]).toEqual([96, 128]);
  });

  it("leaves the front tile row (rows 96 to 127) fully transparent", () => {
    for (let y = 96; y < 128; y++)
      for (let x = 0; x < 96; x++) expect(opaque(art, x, y), `${x},${y}`).toBe(false);
  });

  it("stands on the back row in all three columns, down to its last row, and rises into the overhang", () => {
    for (let col = 0; col < 3; col++) {
      const xs = [...Array(32).keys()].map((x) => col * 32 + x);
      expect(
        xs.some((x) => opaque(art, x, 95)),
        `column ${col}`,
      ).toBe(true);
      expect(
        xs.some((x) => opaque(art, x, 16)),
        `column ${col}`,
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
