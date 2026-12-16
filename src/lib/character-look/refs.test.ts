import { describe, expect, it } from "vitest";
import { lookOptionsOf, parseStoredLookV2, refusedKey, v1Refs, wornRefs } from "./refs";
import { hide, seededOptions } from "./test-options";
import type { WardrobeItemsDto } from "@/lib/wardrobe/types";

const { opts, id } = seededOptions();
const full = {
  skin: id("skin.1"),
  hair: id("hair.2"),
  style: id("style.2"),
  shirt: id("shirt.3"),
  pants: id("pants.0"),
};
const ALL = ["skin", "hair", "style", "shirt", "pants", "top", "headwear", "face", "pet"] as const;
const fresh = () => structuredClone(opts);

describe("parseStoredLookV2", () => {
  it("valid -> value; bad uuid, array, null -> null", () => {
    expect(parseStoredLookV2(full)).toEqual(full);
    expect(parseStoredLookV2({ ...full, skin: "x" })).toBeNull();
    expect(parseStoredLookV2([])).toBeNull();
    expect(parseStoredLookV2(null)).toBeNull();
  });
  it("ignores unknown keys and keeps canonical order", () => {
    const withItems = {
      face: id("item.glasses"),
      top: id("item.casual"),
      ...full,
    };
    const expected = parseStoredLookV2(withItems);
    expect(parseStoredLookV2({ ...withItems, extra: id("skin.0"), more: 1 })).toEqual(expected);
    expect(Object.keys(parseStoredLookV2({ ...full, wings: id("skin.0") })!)).toEqual(
      Object.keys(parseStoredLookV2(full)!),
    );
  });
  it("still null for a missing required key or a bad known value", () => {
    const { skin: _skin, ...noSkin } = full;
    expect(parseStoredLookV2({ ...noSkin, extra: id("skin.0") })).toBeNull();
    expect(parseStoredLookV2({ ...full, face: "x", extra: 1 })).toBeNull();
  });
});

describe("v1Refs", () => {
  it("maps a seeded index look to row ids incl. pants.0; null when a row is missing", () => {
    expect(v1Refs({ skin: 1, hair: 2, style: 2, shirt: 3 }, opts)).toEqual(full);
    const o = fresh();
    o.colours.shirt = o.colours.shirt.filter((c) => c.builtinKey !== "shirt.3");
    expect(v1Refs({ skin: 1, hair: 2, style: 2, shirt: 3 }, o)).toBeNull();
  });
});

describe("wornRefs", () => {
  it("stored v2 wins; v1 mapped when v2 is null or malformed; none -> {}", () => {
    const v1 = { skin: 0, hair: 0, style: 1 as const, shirt: 0 };
    expect(wornRefs(full, v1, opts)).toEqual(full);
    expect(wornRefs(null, v1, opts)).toEqual(v1Refs(v1, opts));
    expect(wornRefs({ skin: "x" }, v1, opts)).toEqual(v1Refs(v1, opts));
    expect(wornRefs(null, null, opts)).toEqual({});
  });
  it("an extra key in the stored v2 look still uses the v2 look", () => {
    const v1 = { skin: 0, hair: 0, style: 1 as const, shirt: 0 };
    expect(wornRefs({ ...full, wings: id("skin.0") }, v1, opts)).toEqual(full);
  });
});

describe("refusedKey", () => {
  it("visible refs -> null", () => {
    expect(refusedKey(full, {}, opts, ALL)).toBeNull();
    const withItems = {
      ...full,
      top: id("item.casual"),
      headwear: id("item.peaked-cap"),
      face: id("item.glasses"),
    };
    expect(refusedKey(withItems, {}, opts, ALL)).toBeNull();
  });
  it("hidden ref not worn -> that key; hidden ref worn in the same key -> null", () => {
    const o = fresh();
    hide(o.colours.skin, full.skin);
    expect(refusedKey(full, {}, o, ALL)).toBe("skin");
    expect(refusedKey(full, { skin: full.skin }, o, ALL)).toBeNull();
  });
  it("hidden id worn under another key is still refused", () => {
    const o = fresh();
    hide(o.colours.skin, full.skin);
    expect(refusedKey(full, { hair: full.skin }, o, ALL)).toBe("skin");
  });
  it("id absent from the org options (foreign or unknown) -> refused", () => {
    expect(
      refusedKey({ ...full, skin: "00000000-0000-4000-8000-ffffffffffff" }, {}, opts, ALL),
    ).toBe("skin");
    expect(
      refusedKey({ ...full, face: "00000000-0000-4000-8000-ffffffffffff" }, {}, opts, ALL),
    ).toBe("face");
  });
  it("wrong kind and wrong slot -> refused; top accepts slot top and outfit", () => {
    expect(refusedKey({ ...full, skin: full.hair }, {}, opts, ALL)).toBe("skin");
    expect(refusedKey({ ...full, shirt: full.pants }, {}, opts, ALL)).toBe("shirt");
    expect(refusedKey({ ...full, top: id("item.peaked-cap") }, {}, opts, ALL)).toBe("top");
    expect(refusedKey({ ...full, headwear: id("item.glasses") }, {}, opts, ALL)).toBe("headwear");
    expect(refusedKey({ ...full, face: id("item.casual") }, {}, opts, ALL)).toBe("face");
    expect(refusedKey({ ...full, style: full.skin }, {}, opts, ALL)).toBe("style");
    expect(refusedKey({ ...full, top: id("item.casual") }, {}, opts, ALL)).toBeNull();
    const o = fresh();
    o.items.push({
      id: "t1",
      slot: "top",
      builtinKey: "t",
      hairMode: null,
      recolourable: true,
      hidden: false,
      imageVersion: null,
    });
    expect(refusedKey({ ...full, top: "t1" }, {}, o, ALL)).toBeNull();
  });
});

describe("lookOptionsOf", () => {
  it("flattens items of every slot and keeps hidden rows", () => {
    const item = (slot: "top" | "outfit" | "headwear" | "face", hidden: boolean) => ({
      id: slot,
      slot,
      builtinKey: slot,
      name: slot,
      hairMode: null,
      recolourable: false,
      hidden,
      imageVersion: null,
      price: null,
    });
    const dto: WardrobeItemsDto = {
      items: {
        top: [item("top", true)],
        outfit: [item("outfit", false)],
        headwear: [item("headwear", false)],
        face: [item("face", false)],
        pet: [],
      },
    };
    const o = lookOptionsOf({ colours: opts.colours, hairStyles: opts.hairStyles } as never, dto);
    expect(o.items.map((i) => i.id)).toEqual(["top", "outfit", "headwear", "face"]);
    expect(o.items[0].hidden).toBe(true);
    expect(o.hairStyles).toHaveLength(7);
  });
});

const PET_ROW = {
  id: "00000000-0000-4000-8000-0000000000aa",
  slot: "pet" as const,
  builtinKey: "cat_orange",
  hairMode: null,
  recolourable: false,
  hidden: false,
  imageVersion: null,
};

describe("pet refs", () => {
  const pet = PET_ROW.id;
  const opts = { ...seededOptions().opts, items: [...seededOptions().opts.items, PET_ROW] };
  const fresh = () => structuredClone(opts);
  const tee = id("item.casual");
  it("parseStoredLookV2 keeps pet last in canonical order", () => {
    const v = parseStoredLookV2({ pet, face: id("item.glasses"), ...full })!;
    expect(Object.keys(v).at(-1)).toBe("pet");
    expect(v.pet).toBe(pet);
  });
  it("refusedKey: pet id ok; top id in pet, pet id in top/headwear/face refused; hidden pet worn ok, not worn refused", () => {
    expect(refusedKey({ ...full, pet }, {}, opts, ALL)).toBeNull();
    expect(refusedKey({ ...full, pet: tee }, {}, opts, ALL)).toBe("pet");
    for (const k of ["top", "headwear", "face"] as const) {
      expect(refusedKey({ ...full, [k]: pet }, {}, opts, ALL)).toBe(k);
    }
    const o = fresh();
    hide(o.items, pet);
    expect(refusedKey({ ...full, pet }, {}, o, ALL)).toBe("pet");
    expect(refusedKey({ ...full, pet }, { pet }, o, ALL)).toBeNull();
  });
});
