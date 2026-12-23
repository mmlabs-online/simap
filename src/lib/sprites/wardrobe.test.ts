import { describe, expect, it } from "vitest";
import { SEED_WARDROBE_ITEMS } from "@/lib/wardrobe/seed";
import {
  BUNDLED_ITEMS,
  DRAFT_SHEET_ID,
  hairModeOf,
  itemKeyPrefix,
  itemKeys,
  PET_IDS,
  parseUploadedItemKey,
  uploadedItemKey,
} from "./wardrobe";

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

  it("itemKeys for slot pet: 16 keys, prefix pet.<id>; other slots unchanged", () => {
    expect(itemKeyPrefix({ id: "shiba", slot: "pet" })).toBe("pet.shiba");
    expect(itemKeys({ id: "shiba", slot: "pet" })).toEqual([
      ...["s", "e", "n"].flatMap((d) => [0, 1, 2, 3].map((i) => `pet.shiba.walk.${d}.${i}`)),
      "pet.shiba.sit.s",
      "pet.shiba.sit.e",
      "pet.shiba.sit.n",
      "pet.shiba.sleep",
    ]);
    expect(itemKeys({ id: "x", slot: "outfit" })).toHaveLength(32);
    expect(itemKeys({ id: "x", slot: "headwear" })).toHaveLength(3);
    expect(itemKeys({ id: "x", slot: "face" })).toHaveLength(4);
    expect(PET_IDS).toEqual([
      "cat_orange",
      "cat_black",
      "shiba",
      "corgi",
      "butterfly",
      "snake",
      "snowman",
      "chibi_boy",
      "coat_boy",
      "snake_white",
      "chibi_girl",
      "dress_girl",
      "suit_boy",
      "dino",
      "bell_cat",
      "bear_kid",
      "kungfu_kid",
      "detective_kid",
      "magician",
    ]);
  });
});

describe("uploaded item keys (GAME-023)", () => {
  const id = "aaaaaaaa-2222-4333-8444-bbbbbbbbbbbb";

  it("uploadedItemKey/parseUploadedItemKey round-trip (version 0 and 123456789)", () => {
    for (const version of [0, 123456789]) {
      const key = uploadedItemKey(id, version);
      expect(key).toBe(`u-${id}-${version}`);
      expect(parseUploadedItemKey(key)).toEqual({ id, version });
    }
  });

  it("parseUploadedItemKey rejects: uppercase uuid, non-uuid, missing version, negative, leading zero, extra segment, builtin ids, the draft", () => {
    for (const bad of [
      `u-${id.toUpperCase()}-1`,
      "u-not-a-uuid-at-all-1",
      `u-${id}`,
      `u-${id}--1`,
      `u-${id}-01`,
      `u-${id}-1-2`,
      `u-${id}-1234567890`,
      "peaked-cap",
      uploadedItemKey(DRAFT_SHEET_ID, 0),
    ]) {
      expect(parseUploadedItemKey(bad), bad).toBeNull();
    }
  });

  it("no bundled id or seed builtinKey parses as an uploaded key; keys match the wire pattern", () => {
    const wire = /^[a-z0-9][a-z0-9_-]{0,63}$/;
    for (const k of [
      ...BUNDLED_ITEMS.map((i) => i.id),
      ...SEED_WARDROBE_ITEMS.map((i) => i.builtinKey),
    ]) {
      expect(parseUploadedItemKey(k), k).toBeNull();
    }
    expect(uploadedItemKey(id, 999999999)).toMatch(wire);
    expect(uploadedItemKey(DRAFT_SHEET_ID, 0)).toMatch(wire);
  });
});
