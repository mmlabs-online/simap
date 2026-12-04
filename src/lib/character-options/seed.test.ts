import { describe, expect, it } from "vitest";
import { HAIR_RAMP, SHIRT_RAMP, SKIN_RAMP } from "@/lib/sprites/avatar";
import {
  DEFAULT_PANTS_KEY,
  SEED_COLOURS,
  SEED_HAIR_STYLES,
  indexLookKeys,
  type ColourKind,
} from "./seed";

const of = (k: ColourKind) => SEED_COLOURS.filter((c) => c.kind === k);

describe("character options seed", () => {
  it("SEED_COLOURS has 4 skin, 6 hair, 7 shirt, 6 pants rows in ramp order with keys, names, sort, hex", () => {
    expect(["skin", "hair", "shirt", "pants"].map((k) => of(k as ColourKind).length)).toEqual([
      4, 6, 7, 6,
    ]);
    for (const c of SEED_COLOURS) {
      const i = of(c.kind).indexOf(c);
      expect(c.builtinKey).toBe(`${c.kind}.${i}`);
      expect(c.name).toBe(`${c.kind[0]!.toUpperCase()}${c.kind.slice(1)} ${i + 1}`);
      expect(c.sort).toBe(i);
      expect(c.hex).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("skin/hair/shirt hex equal the ramps; names are short and unique per kind", () => {
    expect(of("skin").map((c) => c.hex)).toEqual([...SKIN_RAMP]);
    expect(of("hair").map((c) => c.hex)).toEqual([...HAIR_RAMP]);
    expect(of("shirt").map((c) => c.hex)).toEqual([...SHIRT_RAMP]);
    for (const k of ["skin", "hair", "shirt", "pants"] as const) {
      const names = of(k).map((c) => c.name.toLowerCase());
      expect(new Set(names).size).toBe(names.length);
      expect(names.every((n) => n.length <= 40)).toBe(true);
    }
  });

  it("SEED_HAIR_STYLES is 1..7, names Style 1..7, sort 0..6", () => {
    expect(SEED_HAIR_STYLES.map((s) => [s.styleKey, s.name, s.sort])).toEqual(
      [1, 2, 3, 4, 5, 6, 7].map((n) => [n, `Style ${n}`, n - 1]),
    );
  });

  it("indexLookKeys maps all index looks to distinct seeded keys; pants is the default", () => {
    const colourKeys = new Set(SEED_COLOURS.map((c) => c.builtinKey));
    const styles = new Set(SEED_HAIR_STYLES.map((s) => s.styleKey));
    const seen = new Set<string>();
    for (let skin = 0; skin < 4; skin++)
      for (let hair = 0; hair < 6; hair++)
        for (const style of [1, 2, 3] as const)
          for (let shirt = 0; shirt < 7; shirt++) {
            const k = indexLookKeys({ skin, hair, style, shirt });
            expect(
              colourKeys.has(k.skin) && colourKeys.has(k.hair) && colourKeys.has(k.shirt),
            ).toBe(true);
            expect(styles.has(k.style)).toBe(true);
            expect(k.pants).toBe(DEFAULT_PANTS_KEY);
            seen.add(JSON.stringify(k));
          }
    expect(seen.size).toBe(4 * 6 * 3 * 7);
  });
});
