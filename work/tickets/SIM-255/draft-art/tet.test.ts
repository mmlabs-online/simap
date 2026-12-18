import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { C, OUTLINE, TET_KEYS, previewSheet } from "./tet.mjs";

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
const draw = (key: keyof typeof TET_KEYS) => TET_KEYS[key]() as Img;

describe("tet decor", () => {
  it("canvas sizes: mai and dao 64 x 128 (2 x 4 tiles), the others 32 x 48", () => {
    for (const k of ["decor.tet.mai", "decor.tet.dao"] as const) {
      expect([draw(k).w, draw(k).h]).toEqual([64, 128]);
    }
    for (const k of [
      "decor.tet.quat",
      "decor.tet.goat",
      "decor.tet.mam",
      "decor.tet.phao",
    ] as const) {
      expect([draw(k).w, draw(k).h]).toEqual([32, 48]);
    }
  });

  it("every role colour and every pixel is a style guide section 3 colour; alpha is 0 or 255", () => {
    for (const c of Object.values(C)) expect(palette.has(c), c).toBe(true);
    for (const key of Object.keys(TET_KEYS) as (keyof typeof TET_KEYS)[]) {
      const img = draw(key);
      for (let y = 0; y < img.h; y++) {
        for (let x = 0; x < img.w; x++) {
          const a = img.data[(y * img.w + x) * 4 + 3];
          expect(a === 0 || a === 255).toBe(true);
          if (a) expect(palette.has(hex(img, x, y)), `${key} ${x},${y}`).toBe(true);
        }
      }
    }
  });

  it("the silhouette edge is the outline colour (every opaque pixel next to a transparent one)", () => {
    for (const key of Object.keys(TET_KEYS) as (keyof typeof TET_KEYS)[]) {
      const img = draw(key);
      for (let y = 0; y < img.h; y++) {
        for (let x = 0; x < img.w; x++) {
          if (!opaque(img, x, y)) continue;
          const edge = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ].some(([dx, dy]) => !opaque(img, x + dx!, y + dy!));
          if (edge) expect(hex(img, x, y), `${key} ${x},${y}`).toBe(OUTLINE);
        }
      }
    }
  });

  it("every sprite stands on the bottom row of its canvas (the footprint's bottom edge)", () => {
    for (const key of Object.keys(TET_KEYS) as (keyof typeof TET_KEYS)[]) {
      const img = draw(key);
      const rowHas = (y: number) => [...Array(img.w).keys()].some((x) => opaque(img, x, y));
      expect(rowHas(img.h - 1), key).toBe(true);
    }
  });

  it("the preview sheet is drawn", () => {
    const s = previewSheet() as Img;
    expect(s.w).toBeGreaterThan(64 * 4);
  });
});
