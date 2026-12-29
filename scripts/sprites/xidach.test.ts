import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { C, OUTLINE, drawXidachTable, previewSheet } from "./xidach.mjs";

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
const art = drawXidachTable() as Img;

describe("xì dách table art", () => {
  it("canvas is 96 x 80: three tiles by two plus headroom", () => {
    expect([art.w, art.h]).toEqual([96, 80]);
  });

  it("every role colour and every pixel is a style guide section 3 colour; alpha is 0 or 255", () => {
    for (const c of Object.values(C)) expect(palette.has(c), c).toBe(true);
    for (let y = 0; y < art.h; y++) {
      for (let x = 0; x < art.w; x++) {
        const a = art.data[(y * art.w + x) * 4 + 3];
        expect(a === 0 || a === 255).toBe(true);
        if (a) expect(palette.has(hex(art, x, y)), `${x},${y}`).toBe(true);
      }
    }
  });

  it("the silhouette edge is the outline colour and the bottom row is painted", () => {
    for (let y = 0; y < art.h; y++) {
      for (let x = 0; x < art.w; x++) {
        if (!opaque(art, x, y)) continue;
        const edge = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([dx, dy]) => !opaque(art, x + dx!, y + dy!));
        if (edge) expect(hex(art, x, y), `${x},${y}`).toBe(OUTLINE);
      }
    }
    expect([...Array(art.w).keys()].some((x) => opaque(art, x, art.h - 1))).toBe(true);
  });

  it("the preview sheet is drawn", () => {
    const s = previewSheet() as Img;
    expect(s.w).toBeGreaterThan(96 * 4);
  });
});
