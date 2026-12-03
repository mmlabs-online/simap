import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DIRS,
  DIR_COLUMNS,
  FIXED_COLOURS,
  HAIR_MAP,
  SHADOW_COLOUR,
  SHADOW_MAP,
  SHIRT_MAP,
  SKIN_MAP,
  STAND_SRC,
  WALK_SRC,
  deriveSpecs,
  spriteMapEntries,
} from "./metrocity.mjs";

const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));

describe("metrocity generator", () => {
  it("generator output equals the committed derive files and the sprite-map MetroCity entries", () => {
    for (const [name, spec] of Object.entries(deriveSpecs()))
      expect(read(`assets/art/derive/${name}`), name).toEqual(spec);
    const map = read("assets/art/sprite-map.json");
    const { source, sprites } = spriteMapEntries();
    expect(map.sources.derived).toEqual(source);
    for (const [key, entry] of Object.entries(sprites))
      expect(map.sprites[key], key).toEqual(entry);
  });

  it("cell rects are 32x32 cuts of the MetroCity grid, (dir*6+frame)*32", () => {
    const specs = deriveSpecs();
    for (const spec of [specs["metrocity-body.json"], specs["metrocity-shirt.json"]]) {
      expect(spec.cells).toHaveLength(20);
      spec.cells.forEach((c: { rect: number[] }, n: number) => {
        const d = DIRS[Math.floor(n / 5)];
        const frame = [STAND_SRC, ...WALK_SRC][n % 5];
        expect(c.rect.slice(2)).toEqual([32, 32]);
        expect(c.rect[0]).toBe((DIR_COLUMNS[d] + frame) * 32);
      });
    }
    expect(Object.values(DIR_COLUMNS)).toEqual([0, 6, 12, 18]);
  });

  it("one walk frame list: four distinct source frames from 1..5, used by body and shirt; stand is source frame 0", () => {
    expect(STAND_SRC).toBe(0);
    expect(new Set(WALK_SRC).size).toBe(4);
    for (const f of WALK_SRC) expect(f >= 1 && f <= 5).toBe(true);
    const specs = deriveSpecs();
    const xs = (s: { cells: { rect: number[] }[] }) => s.cells.map((c) => c.rect[0]);
    expect(xs(specs["metrocity-body.json"])).toEqual(xs(specs["metrocity-shirt.json"]));
  });

  it("every map target is light/mid/dark or in FIXED_COLOURS; FIXED_COLOURS contains #2a3140 and #202a3a", () => {
    const ok = new Set(["light", "mid", "dark", ...FIXED_COLOURS]);
    for (const m of [SKIN_MAP, HAIR_MAP, SHIRT_MAP])
      for (const [from, to] of Object.entries(m)) expect(ok.has(to), `${from} -> ${to}`).toBe(true);
    expect(FIXED_COLOURS).toContain("#2a3140");
    expect(SHADOW_COLOUR).toBe("#202a3a");
    expect(Object.values(SHADOW_MAP)).toEqual([SHADOW_COLOUR]);
  });
});
