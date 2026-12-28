import { describe, expect, it } from "vitest";
import { BUNDLED_ITEMS, PET_IDS } from "@/lib/sprites/wardrobe";
import { SEED_PET_ITEMS, SEED_WARDROBE_ITEMS } from "./seed";

const KEY = /^[a-z0-9]+([-_][a-z0-9]+)*$/;

describe("SEED_WARDROBE_ITEMS", () => {
  it("equals BUNDLED_ITEMS with sort 0.. per slot", () => {
    expect(SEED_WARDROBE_ITEMS).toHaveLength(BUNDLED_ITEMS.length);
    const count: Record<string, number> = {};
    BUNDLED_ITEMS.forEach((b, i) => {
      const sort = count[b.slot] ?? 0;
      count[b.slot] = sort + 1;
      expect(SEED_WARDROBE_ITEMS[i]).toEqual({
        builtinKey: b.id,
        slot: b.slot,
        name: b.name,
        recolourable: b.recolourable,
        hairMode: b.hairMode ?? null,
        sort,
        price: b.price ?? null,
      });
    });
  });

  it("GAME-058: the five Tết items follow the free starter items of their slot at 200 cookies", () => {
    const paid = SEED_WARDROBE_ITEMS.filter((s) => s.price !== null);
    expect(paid.map((s) => [s.slot, s.builtinKey, s.name, s.sort, s.price])).toEqual([
      ["outfit", "ao-dai-red", "Red áo dài", 3, 200],
      ["outfit", "ao-dai-men", "Men's áo dài", 4, 200],
      ["outfit", "ao-dai-colour", "My colour áo dài", 5, 200],
      ["headwear", "khan-dong", "Khăn đóng", 2, 200],
      ["headwear", "khan-man", "Mấn", 3, 200],
    ]);
    expect(SEED_WARDROBE_ITEMS).toHaveLength(12);
  });

  it("satisfies every DB check", () => {
    for (const s of SEED_WARDROBE_ITEMS) {
      expect(s.hairMode !== null).toBe(s.slot === "headwear");
      if (s.recolourable) expect(["top", "outfit"]).toContain(s.slot);
      expect(s.name.trim()).not.toBe("");
      expect(s.name.length).toBeLessThanOrEqual(40);
      expect(s.builtinKey).toMatch(KEY);
    }
    expect(new Set(SEED_WARDROBE_ITEMS.map((s) => s.builtinKey)).size).toBe(
      SEED_WARDROBE_ITEMS.length,
    );
  });
});

describe("SEED_PET_ITEMS", () => {
  it("equals PET_IDS in order with OQ-256/D218/D223/D224/D230/D234/D235/D237 names, sort 0..18, price 500, hairMode null, not recolourable", () => {
    expect(SEED_PET_ITEMS.map((p) => p.builtinKey)).toEqual([...PET_IDS]);
    expect(SEED_PET_ITEMS.map((p) => p.name)).toEqual([
      "Orange cat",
      "Black cat",
      "Shiba",
      "Corgi",
      "Butterfly",
      "Snake",
      "Snowman",
      "Chibi boy",
      "Coat boy",
      "White snake",
      "Chibi girl",
      "Dress girl",
      "Suit boy",
      "Dino",
      "Bell cat",
      "Bear kid",
      "Kung fu kid",
      "Detective kid",
      "Magician",
    ]);
    SEED_PET_ITEMS.forEach((p, i) => {
      expect(p).toMatchObject({
        slot: "pet",
        sort: i,
        price: 500,
        hairMode: null,
        recolourable: false,
      });
    });
  });

  it("satisfies every DB check (key regex, name 1-40, price 1-10000, unique keys incl. clothing)", () => {
    for (const s of SEED_PET_ITEMS) {
      expect(s.builtinKey).toMatch(KEY);
      expect(s.name.trim()).not.toBe("");
      expect(s.name.length).toBeLessThanOrEqual(40);
      expect(s.price).toBeGreaterThanOrEqual(1);
      expect(s.price).toBeLessThanOrEqual(10000);
    }
    const keys = [...SEED_WARDROBE_ITEMS, ...SEED_PET_ITEMS].map((s) => s.builtinKey);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
