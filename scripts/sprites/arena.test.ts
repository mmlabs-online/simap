import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ARENA_FIGHTERS } from "../../src/lib/sprites/arena";
import { C, FIGHTER_BOXES, OUTLINE, drawArena, previewSheet } from "./arena.mjs";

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
const art = drawArena() as Img;

describe("pet arena art", () => {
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

  it("the fighter boxes of the art are ARENA_FIGHTERS, 16 px below the canvas top", () => {
    expect(FIGHTER_BOXES).toEqual(
      [ARENA_FIGHTERS.left, ARENA_FIGHTERS.right].map((b) => ({ ...b, y: b.y + 16 })),
    );
  });

  it("the fighter boxes are free", () => {
    const [l, r] = FIGHTER_BOXES as [(typeof FIGHTER_BOXES)[0], (typeof FIGHTER_BOXES)[0]];
    for (const b of [l, r]) {
      expect(b.x >= 0 && b.y >= 0 && b.x + b.w <= art.w && b.y + b.h <= art.h).toBe(true);
    }
    expect(l.x + l.w).toBeLessThanOrEqual(r.x);
    // Nothing above the ring between the corners.
    for (let y = 0; y < 18; y++) {
      for (let x = 8; x <= 87; x++) expect(opaque(art, x, y), `${x},${y}`).toBe(false);
    }
    // No corner post or cushion reaches into the ring.
    const corner: string[] = [
      C.red,
      C.redLight,
      C.redDark,
      C.blue,
      C.blueLight,
      C.blueDark,
      C.post,
      C.postLight,
      C.postDark,
      C.stud,
    ];
    for (let y = 0; y <= 69; y++) {
      for (let x = 8; x <= 87; x++) {
        if (opaque(art, x, y)) expect(corner, `${x},${y}`).not.toContain(hex(art, x, y));
      }
    }
    // The feet stand on the mat: nothing is drawn across them.
    const mat: string[] = [C.mat, C.matShade, C.matLine];
    for (const b of [l, r]) {
      for (let y = b.y + b.h - 3; y < b.y + b.h; y++) {
        for (let x = b.x; x < b.x + b.w; x++) expect(mat, `${x},${y}`).toContain(hex(art, x, y));
      }
    }
  });

  it("the preview sheet is drawn", () => {
    const s = previewSheet() as Img;
    expect(s.w).toBeGreaterThan(96 * 4 * 3);
  });
});
