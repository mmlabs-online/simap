import { describe, expect, it } from "vitest";
import { REGISTRY } from "../../src/lib/sprites/registry";
import { SEASONAL_FLOORS, drawFloorTile } from "./floors.mjs";
import { drawPlaceholder } from "./placeholders.mjs";
import { FURNITURE_PALETTE } from "./recolour.mjs";
import { create } from "./raster.mjs";

const PASTELS = ["floor.mint", "floor.sky", "floor.sand", "floor.peach", "floor.grey"];
const TET_FLOORS = ["floor.tet.red", "floor.tet.blossom"];
const NEW_FLOORS = [
  ...PASTELS,
  ...Object.keys(SEASONAL_FLOORS).filter((k) => !TET_FLOORS.includes(k)),
];

const tile = (key: string) => drawPlaceholder(key, REGISTRY[key]).img;
const hex = (img: { w: number; data: Uint8Array }, x: number, y: number) => {
  const i = (y * img.w + x) * 4;
  return "#" + [0, 1, 2].map((j) => img.data[i + j].toString(16).padStart(2, "0")).join("");
};

describe("SIM-135 floors", () => {
  it("has 18 new floor keys, 13 of them seasonal", () => {
    expect(NEW_FLOORS).toHaveLength(18);
    expect(Object.keys(SEASONAL_FLOORS)).toHaveLength(13 + TET_FLOORS.length);
  });

  it("every SIM-135 floor draws a 32 x 32 fully opaque tile via drawPlaceholder", () => {
    for (const key of NEW_FLOORS) {
      const img = tile(key);
      expect([img.w, img.h], key).toEqual([32, 32]);
      for (let i = 3; i < img.data.length; i += 4) expect(img.data[i], key).toBe(255);
    }
  });

  it("every SIM-135 floor uses only FURNITURE_PALETTE colours (no State colour)", () => {
    for (const key of NEW_FLOORS) {
      const img = tile(key);
      const used = new Set<string>();
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) used.add(hex(img, x, y));
      for (const c of used) expect(FURNITURE_PALETTE.has(c), `${key} ${c}`).toBe(true);
    }
  });

  it("recipe spot pixels match the approved drafts", () => {
    const at = (key: string, x: number, y: number) => hex(tile(key), x, y);
    expect(at("floor.xmas.plaid", 12, 12)).toBe("#5f9068");
    expect(at("floor.xmas.plaid", 25, 0)).toBe("#f3e6d0");
    expect(at("floor.xmas.plaid", 0, 0)).toBe("#d9837a");
    expect(at("floor.xmas.candycane", 0, 0)).toBe("#e58a80");
    expect(at("floor.xmas.candycane", 7, 0)).toBe("#9cc4a2");
    expect(at("floor.xmas.candycane", 10, 0)).toBe("#f6efe6");
    expect(at("floor.newyear.gold2027", 8, 13)).toBe("#d4b46a");
    expect(at("floor.newyear.gold2027", 0, 0)).toBe("#f1dfae");
    expect(at("floor.newyear.gold2027", 31, 5)).toBe("#e3cc8f");
    // The draft's State teal is swapped for the chair highlight teal.
    expect(at("floor.newyear.confetti", 22, 6)).toBe("#4fb3ac");
    expect(at("floor.xmas.gingerbread.house", 0, 0)).toBe("#b98450");
    expect(at("floor.xmas.gingerbread.house", 5, 1)).toBe("#ffffff");
    expect(at("floor.xmas.gingerbread.house", 15, 15)).toBe("#d64a52");
    expect(at("floor.mint", 0, 0)).toBe("#d3ebdf");
    expect(at("floor.mint", 31, 31)).toBe("#b4d5c5");
    expect(at("floor.grey", 31, 0)).toBe("#c9c6c0");
  });

  it("drawing is deterministic (two draws equal byte for byte)", () => {
    for (const key of NEW_FLOORS) expect(tile(key).data, key).toEqual(tile(key).data);
  });

  it("the 4 existing floors still come from FLOORS unchanged", () => {
    const img = create(32, 32);
    expect(drawFloorTile(img, "floor.lavender")).toBe(false);
    expect(hex(tile("floor.lavender"), 0, 0)).toBe("#d3cdea");
    expect(hex(tile("floor.lavender"), 31, 0)).toBe("#bcb3db");
    expect(hex(tile("floor.wood"), 5, 5)).toBe("#eadfca");
    expect(hex(tile("floor.carpet"), 5, 5)).toBe("#d9dee5");
    expect(hex(tile("floor.carpet.alt"), 31, 31)).toBe("#c6cdd7");
  });
});

describe("SIM-255.1 floors", () => {
  it("32x32, opaque, FURNITURE_PALETTE only, deterministic, spot pixels", () => {
    for (const key of TET_FLOORS) {
      const img = tile(key);
      expect([img.w, img.h], key).toEqual([32, 32]);
      for (let y = 0; y < 32; y++)
        for (let x = 0; x < 32; x++) {
          expect(img.data[(y * 32 + x) * 4 + 3], key).toBe(255);
          expect(FURNITURE_PALETTE.has(hex(img, x, y)), `${key} ${x},${y}`).toBe(true);
        }
      expect(tile(key).data, key).toEqual(img.data);
    }
    const at = (key: string, x: number, y: number) => hex(tile(key), x, y);
    expect(at("floor.tet.red", 0, 0)).toBe("#d9837a");
    expect(at("floor.tet.red", 31, 5)).toBe("#a8343c");
    expect(at("floor.tet.red", 3, 3)).toBe("#d4b46a");
    expect(at("floor.tet.red", 15, 15)).toBe("#f2c14e");
    expect(at("floor.tet.red", 10, 10)).toBe("#c96f66");
    expect(at("floor.tet.blossom", 16, 2)).toBe("#fbf7f0");
    expect(at("floor.tet.blossom", 7, 8)).toBe("#d64a52");
    // The petal at (31,30) wraps to the left and top edges, so the tile joins its neighbour.
    expect(at("floor.tet.blossom", 0, 30)).toBe("#f2c14e");
  });
});
