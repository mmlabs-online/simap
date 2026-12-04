import { describe, expect, it } from "vitest";
import { BUNDLED_ITEMS } from "@/lib/sprites/wardrobe";
import { SEED_WARDROBE_ITEMS } from "./seed";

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
      });
    });
  });

  it("satisfies every DB check", () => {
    for (const s of SEED_WARDROBE_ITEMS) {
      expect(s.hairMode !== null).toBe(s.slot === "headwear");
      if (s.recolourable) expect(["top", "outfit"]).toContain(s.slot);
      expect(s.name.trim()).not.toBe("");
      expect(s.name.length).toBeLessThanOrEqual(40);
      expect(s.builtinKey).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
    expect(new Set(SEED_WARDROBE_ITEMS.map((s) => s.builtinKey)).size).toBe(
      SEED_WARDROBE_ITEMS.length,
    );
  });
});
