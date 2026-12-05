import { describe, expect, it } from "vitest";
import { BUNDLED_ITEMS, hairModeOf, itemKeyPrefix, itemKeys } from "./wardrobe";

const bySlot = (slot: string) => BUNDLED_ITEMS.filter((i) => i.slot === slot);

describe("bundled wardrobe items (GAME-016)", () => {
  it("ids are unique slugs; names are non-empty and at most 40 characters", () => {
    expect(new Set(BUNDLED_ITEMS.map((i) => i.id)).size).toBe(BUNDLED_ITEMS.length);
    for (const i of BUNDLED_ITEMS) {
      expect(i.id).toMatch(/^[a-z][a-z0-9-]{1,31}$/);
      expect(i.name.length).toBeGreaterThan(0);
      expect(i.name.length).toBeLessThanOrEqual(40);
    }
  });

  it("every headwear item has a hairMode, no other slot has one; both brimmed caps are trim", () => {
    for (const i of BUNDLED_ITEMS) {
      if (i.slot === "headwear") expect(i.hairMode, i.id).toBeDefined();
      else expect(i.hairMode, i.id).toBeUndefined();
    }
    expect(hairModeOf("peaked-cap")).toBe("trim");
    expect(hairModeOf("baseball-cap")).toBe("trim");
    expect(hairModeOf("casual")).toBeNull();
    expect(hairModeOf("nope")).toBeNull();
  });

  it("headwear and face items are not recolourable; the starter set has at least one recolourable outfit", () => {
    for (const i of [...bySlot("headwear"), ...bySlot("face")])
      expect(i.recolourable, i.id).toBe(false);
    expect(bySlot("outfit").filter((i) => i.recolourable).length).toBeGreaterThanOrEqual(1);
  });

  it("itemKeyPrefix and itemKeys follow the character.ts key names", () => {
    const outfit = bySlot("outfit")[0];
    expect(itemKeyPrefix(outfit)).toBe(`avatar.top.${outfit.id}`);
    const keys = itemKeys(outfit);
    expect(keys).toHaveLength(32);
    expect(keys).toContain(`avatar.top.${outfit.id}.walk.w.3`);
    expect(keys).toContain(`avatar.top.${outfit.id}.type.n.1`);
    expect(keys).toContain(`avatar.top.${outfit.id}.trans.e`);
    const hat = bySlot("headwear")[0];
    expect(itemKeys(hat)).toEqual([
      `avatar.headwear.${hat.id}.s`,
      `avatar.headwear.${hat.id}.e`,
      `avatar.headwear.${hat.id}.n`,
    ]);
    const face = bySlot("face")[0];
    expect(itemKeys(face)).toEqual(["s", "e", "n", "w"].map((d) => `avatar.face.${face.id}.${d}`));
  });
});
