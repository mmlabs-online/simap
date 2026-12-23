import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CAUDOI_MARKS, C, OUTLINE, TET_KEYS, previewSheet, previewSheet2 } from "./tet.mjs";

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
const DIRS = ["n", "e", "s", "w"] as const;
const WALL_VIEWS = (["lantern", "caudoi"] as const).flatMap((item) =>
  DIRS.map((d) => `decor.tet.${item}.${d}` as const),
);
/** The bounding box of the opaque pixels. */
const bounds = (img: Img) => {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if (opaque(img, x, y)) {
        xs.push(x);
        ys.push(y);
      }
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};

describe("tet decor", () => {
  it("canvas sizes: mai and dao 64 x 128 (2 x 4 tiles), the wall views 32 x 32, the others 32 x 48", () => {
    for (const k of ["decor.tet.mai", "decor.tet.dao"] as const) {
      expect([draw(k).w, draw(k).h]).toEqual([64, 128]);
    }
    for (const k of [
      "decor.tet.quat",
      "decor.tet.goat",
      "decor.tet.mam",
      "decor.tet.phao",
      "decor.tet.banhchung",
    ] as const) {
      expect([draw(k).w, draw(k).h]).toEqual([32, 48]);
    }
    for (const k of WALL_VIEWS) expect([draw(k).w, draw(k).h], k).toEqual([32, 32]);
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

  it("every floor-standing sprite stands on the bottom row of its canvas (the footprint's bottom edge)", () => {
    for (const key of Object.keys(TET_KEYS) as (keyof typeof TET_KEYS)[]) {
      if ((WALL_VIEWS as string[]).includes(key)) continue;
      const img = draw(key);
      const rowHas = (y: number) => [...Array(img.w).keys()].some((x) => opaque(img, x, y));
      expect(rowHas(img.h - 1), key).toBe(true);
    }
  });

  it("the preview sheet is drawn", () => {
    const s = previewSheet() as Img;
    expect(s.w).toBeGreaterThan(64 * 4);
  });

  it("wall views: w is the mirror of e; s keeps rows 27 to 31 empty; e keeps x < 13 empty; n has nothing below y 17", () => {
    for (const item of ["lantern", "caudoi"] as const) {
      const [n, e, s, w] = DIRS.map((d) => draw(`decor.tet.${item}.${d}`)) as [Img, Img, Img, Img];
      for (let y = 0; y < 32; y++)
        for (let x = 0; x < 32; x++) {
          expect(opaque(w, x, y), `${item} ${x},${y}`).toBe(opaque(e, 31 - x, y));
          if (opaque(w, x, y)) expect(hex(w, x, y)).toBe(hex(e, 31 - x, y));
        }
      expect(bounds(s).y1, item).toBeLessThanOrEqual(26);
      expect(bounds(e).x0, item).toBeGreaterThanOrEqual(13);
      expect(bounds(n).y1, item).toBeLessThanOrEqual(16);
      // The side view reaches the wall (x <= 15), so it does not float in the room.
      expect(bounds(e).x0, item).toBeLessThanOrEqual(15);
    }
  });

  it("câu đối marks: no mark pixel has both a horizontal and a vertical neighbour; the side and back views have no marks", () => {
    for (const [name, mark] of Object.entries(CAUDOI_MARKS)) {
      const on = (x: number, y: number) => (mark[y]?.[x] ?? ".") !== ".";
      mark.forEach((row, y) =>
        [...row].forEach((_, x) => {
          if (!on(x, y)) return;
          const across = on(x - 1, y) || on(x + 1, y);
          const down = on(x, y - 1) || on(x, y + 1);
          expect(across && down, `${name} ${x},${y}`).toBe(false);
        }),
      );
    }
    // The front view carries the marks: 4 per scroll, inside the gold borders.
    const front = draw("decor.tet.caudoi.s");
    const gold = (img: Img, x0: number) => {
      let n = 0;
      for (let y = 4; y < 24; y++)
        for (let x = x0; x < x0 + 7; x++) if (hex(img, x, y) === C.gold) n++;
      return n;
    };
    for (const x0 of [5, 20]) expect(gold(front, x0)).toBe(4 * 5);
    // The back view has no gold under its top rollers.
    const back = draw("decor.tet.caudoi.n");
    for (let y = 5; y < 16; y++)
      for (let x = 0; x < 32; x++)
        if (opaque(back, x, y)) expect([C.red, C.redDark, OUTLINE]).toContain(hex(back, x, y));
  });

  it("the second preview sheet is drawn", () => {
    const s = previewSheet2() as Img;
    expect(s.w).toBeGreaterThan(96 * 3);
    expect(s.h).toBeGreaterThan(96 * 3);
  });
});
