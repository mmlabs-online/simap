import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { XIDACH_LARGE_PARTS, type XidachPart } from "../../src/lib/sprites/xidach";
import { blit, create } from "./raster.mjs";
import {
  C,
  OUTLINE,
  drawXidachLargeSet,
  drawXidachParts,
  drawXidachTable,
  previewSheet,
} from "./xidach.mjs";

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
/** The row a part sorts by: the top is three rows deep, a backrest is in front of its chair. */
const bottom = (p: XidachPart) => p.y + (p.frame.endsWith(".top") ? 2 : 0) + (p.front ? 0.5 : 0);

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

describe("the 7 x 5 set in parts (SIM-302.1)", () => {
  const parts = drawXidachParts() as Record<string, Img>;
  const set = drawXidachLargeSet() as Img;

  it("each part has its size, palette colours and a hard alpha", () => {
    expect([parts.top!.w, parts.top!.h]).toEqual([160, 112]);
    for (const [name, img] of Object.entries(parts)) {
      if (name !== "top") expect([img.w, img.h], name).toEqual([32, 48]);
      for (let y = 0; y < img.h; y++) {
        for (let x = 0; x < img.w; x++) {
          const a = img.data[(y * img.w + x) * 4 + 3];
          expect(a === 0 || a === 255).toBe(true);
          if (a) expect(palette.has(hex(img, x, y)), `${name} ${x},${y}`).toBe(true);
        }
      }
    }
  });

  it("the composite is the parts put together on their tiles", () => {
    const img = create(224, 176) as Img;
    for (const p of [...XIDACH_LARGE_PARTS].sort((a, b) => bottom(a) - bottom(b))) {
      blit(img, parts[p.frame.replace("table.xidach.large.", "")]!, p.x * 32, p.y * 32);
    }
    expect([set.w, set.h]).toEqual([224, 176]);
    expect([...set.data]).toEqual([...img.data]);
  });
});
