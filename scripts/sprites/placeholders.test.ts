import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REGISTRY } from "../../src/lib/sprites/registry";
import { drawPlaceholder } from "./placeholders.mjs";

const OUTLINE = "#2a3140";
const SPEC = readFileSync("docs/art/style-guide.md", "utf8");
const palette = new Set(
  SPEC.slice(SPEC.indexOf("## 3. Palette"), SPEC.indexOf("## 4. Drawing rules")).match(
    /#[0-9a-f]{6}/g,
  ),
);

const hex = (d: Uint8Array | Uint8ClampedArray, p: number) =>
  "#" + [0, 1, 2].map((i) => d[p + i].toString(16).padStart(2, "0")).join("");

const frames: [string, number, number, [number, number]][] = [
  ["rug", 64, 32, [0, 0]],
  ["picture.wall.s", 18, 14, [7, 18]],
  ["picture.wall.n", 18, 14, [7, 18]],
  ["picture.wall.e", 8, 14, [12, 18]],
  ["picture.wall.w", 8, 14, [12, 18]],
  ["plant.cactus", 32, 48, [0, -16]],
  ["plant.tall", 32, 48, [0, -16]],
  ["counter.coffee", 32, 48, [0, -16]],
  ["kiosk.lottery", 64, 48, [0, -16]],
  ["arena.pet", 96, 80, [0, -16]],
  ["table.xidach", 96, 80, [0, -16]],
  ["table.xidach.large", 224, 176, [0, -16]],
  ["machine.tug", 64, 48, [0, -16]],
  ["decor.tet.dao", 64, 128, [0, -64]],
  ["decor.tet.goat", 32, 48, [0, -16]],
  ["decor.tet.mai", 64, 128, [0, -64]],
  ["decor.tet.mam", 32, 48, [0, -16]],
  ["decor.tet.phao", 32, 48, [0, -16]],
  ["decor.tet.quat", 32, 48, [0, -16]],
  ["decor.tet.banhchung", 32, 48, [0, -16]],
  ["decor.tet.caudoi.e", 32, 32, [0, 0]],
  ["decor.tet.caudoi.n", 32, 32, [0, 0]],
  ["decor.tet.caudoi.s", 32, 32, [0, 0]],
  ["decor.tet.caudoi.w", 32, 32, [0, 0]],
  ["decor.tet.lantern.e", 32, 32, [0, 0]],
  ["decor.tet.lantern.n", 32, 32, [0, 0]],
  ["decor.tet.lantern.s", 32, 32, [0, 0]],
  ["decor.tet.lantern.w", 32, 32, [0, 0]],
  ["decor.xmas.santa", 32, 48, [0, -16]],
  ["decor.xmas.snowman", 32, 48, [0, -16]],
  ["decor.xmas.snowqueen", 32, 48, [0, -16]],
  ["decor.xmas.tree", 64, 128, [0, -64]],
  ["scene.tet", 96, 128, [0, -64]],
  ["scene.tet.bench", 96, 128, [0, -64]],
];

describe("SIM-178 and SIM-218 drawers", () => {
  it.each(frames)("%s is non-empty with canvas %ix%i and anchor %j", (key, w, h, anchor) => {
    const { img, anchor: a } = drawPlaceholder(key, REGISTRY[key]);
    expect([img.w, img.h]).toEqual([w, h]);
    expect(a.map((n) => n + 0)).toEqual(anchor);
    let solid = 0;
    for (let p = 0; p < img.data.length; p += 4) {
      if (img.data[p + 3] === 0) continue;
      solid++;
      const c = hex(img.data, p);
      expect(palette.has(c) || c === OUTLINE, `${key} ${c}`).toBe(true);
    }
    expect(solid).toBeGreaterThan(40);
  });

  it("pet placeholders (GAME-038): 16x16 at anchor [8, 16], palette only, non-empty", () => {
    for (const key of ["pet.cat_orange.walk.s.0", "pet.shadow"]) {
      const { img, anchor } = drawPlaceholder(key, REGISTRY[key]);
      expect([img.w, img.h, ...anchor]).toEqual([16, 16, 8, 16]);
      let solid = 0;
      for (let p = 0; p < img.data.length; p += 4) {
        if (img.data[p + 3] === 0) continue;
        solid++;
        const c = hex(img.data, p);
        expect(palette.has(c) || c === OUTLINE, `${key} ${c}`).toBe(true);
      }
      expect(solid, key).toBeGreaterThan(10);
    }
  });

  it("the rug has no outline (floor layer)", () => {
    const { img } = drawPlaceholder("rug", REGISTRY.rug);
    for (let p = 0; p < img.data.length; p += 4) {
      if (img.data[p + 3] !== 0) expect(hex(img.data, p)).not.toBe(OUTLINE);
    }
  });
});
