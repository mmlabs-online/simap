import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { characterOfStored } from "@/lib/character-look/resolve";
import { seededOptions } from "@/lib/character-look/test-options";
import { NO_RECOLOUR } from "@/lib/sprites/character";
import { SEED_WARDROBE_ITEMS } from "@/lib/wardrobe/seed";
import { CHARACTER_OPTION_LIMITS } from "@/lib/character-options/types";
import type { SpriteFrame, SpriteManifest } from "@/lib/sprites/types";
import { apiErrorMessage } from "../copy/api";
import { charactersCopy } from "../copy/characters";
import {
  addPlan,
  canManageCharacters,
  counts,
  defaultSelection,
  draftOf,
  errorMessage,
  hexInput,
  canPreviewItem,
  hiddenToggle,
  holdLock,
  isLastVisible,
  itemErrorMessage,
  itemsOf,
  lookWithItem,
  previewItemKey,
  priceErrorMessage,
  pricePlan,
  priceText,
  settleItem,
  listOf,
  moveId,
  renamePlan,
  sampleLook,
  samplePreview,
  settleOption,
} from "./characters-state";
import { U } from "../portal/test-look";
import { colour, options, style } from "./test-options";
import { item, wardrobeItems } from "./test-wardrobe";

describe("canManageCharacters", () => {
  it("admin true; manager, user, null, undefined false", () => {
    expect(canManageCharacters("admin")).toBe(true);
    expect(canManageCharacters("manager")).toBe(false);
    expect(canManageCharacters("user")).toBe(false);
    expect(canManageCharacters(null)).toBe(false);
    expect(canManageCharacters(undefined)).toBe(false);
  });
});

describe("listOf and counts", () => {
  it("returns the list of each kind and the hair styles; counts visible and hidden", () => {
    const o = options({ hairStyles: [style(1), style(2, { hidden: true })] });
    expect(listOf(o, "skin")).toBe(o.colours.skin);
    expect(listOf(o, "pants")).toBe(o.colours.pants);
    expect(listOf(o, "hairStyles")).toBe(o.hairStyles);
    expect(counts(o.hairStyles)).toEqual({ visible: 1, hidden: 1 });
    expect(counts(o.colours.skin)).toEqual({ visible: 3, hidden: 0 });
  });
});

describe("isLastVisible", () => {
  const rows = [
    colour("skin", 0, { hidden: true }),
    colour("skin", 1),
    colour("skin", 2, { hidden: true }),
  ];
  it("is true only for the single visible row", () => {
    expect(isLastVisible(rows, "skin-1")).toBe(true);
    expect(isLastVisible(rows, "skin-0")).toBe(false);
    expect(isLastVisible([colour("skin", 0), colour("skin", 1)], "skin-0")).toBe(false);
  });
});

describe("hiddenToggle", () => {
  it("flips hidden", () => {
    expect(hiddenToggle(colour("skin", 0))).toEqual({ hidden: true });
    expect(hiddenToggle(colour("skin", 0, { hidden: true }))).toEqual({ hidden: false });
  });
});

describe("moveId", () => {
  const ids = ["a", "b", "c"];
  it("moves a middle id up and down", () => {
    expect(moveId(ids, "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveId(ids, "b", 1)).toEqual(["a", "c", "b"]);
  });
  it("returns null at the ends and for an unknown id", () => {
    expect(moveId(ids, "a", -1)).toBeNull();
    expect(moveId(ids, "c", 1)).toBeNull();
    expect(moveId(ids, "x", 1)).toBeNull();
  });
  it("keeps the other ids (hidden ones included) where they are", () => {
    expect(moveId(["a", "h", "c"], "c", -1)).toEqual(["a", "c", "h"]);
  });
});

describe("hexInput", () => {
  it("accepts #rrggbb with or without #, any case, trimmed", () => {
    expect(hexInput("#A1B2C3")).toBe("#a1b2c3");
    expect(hexInput("a1b2c3")).toBe("#a1b2c3");
    expect(hexInput(" #a1b2c3 ")).toBe("#a1b2c3");
  });
  it("rejects the rest", () => {
    for (const bad of ["#abc", "zzzzzz", ""]) expect(hexInput(bad)).toBeNull();
  });
});

describe("renamePlan", () => {
  it("blank or over 40 characters is invalid", () => {
    expect(renamePlan("A", "   ")).toEqual({ kind: "invalid" });
    expect(renamePlan("A", "x".repeat(41))).toEqual({ kind: "invalid" });
  });
  it("the same name after trim and space collapse is a noop", () => {
    expect(renamePlan("Da nâu", "  Da   nâu ")).toEqual({ kind: "noop" });
  });
  it("a new name is patched, NFC and collapsed", () => {
    expect(renamePlan("A", "Da  nâu ")).toEqual({ kind: "patch", body: { name: "Da nâu" } });
    expect(renamePlan("A", "Da nâu".normalize("NFD"))).toEqual({
      kind: "patch",
      body: { name: "Da nâu".normalize("NFC") },
    });
  });
});

describe("addPlan", () => {
  it("bad name and bad hex are invalid", () => {
    expect(addPlan("skin", 1, " ", "#aabbcc")).toEqual({ kind: "invalid", field: "name" });
    expect(addPlan("skin", 1, "Tan", "#abc")).toEqual({ kind: "invalid", field: "hex" });
  });
  it("a full list is a limit", () => {
    expect(addPlan("skin", CHARACTER_OPTION_LIMITS.perList, "Tan", "#aabbcc")).toEqual({
      kind: "limit",
    });
  });
  it("a valid add creates with a lowercase hex", () => {
    expect(addPlan("hair", 3, "Teal", "#AABBCC")).toEqual({
      kind: "create",
      body: { kind: "hair", name: "Teal", hex: "#aabbcc" },
    });
  });
});

describe("errorMessage", () => {
  it("names the list for last_option and option_name_taken", () => {
    expect(errorMessage("last_option", "skin")).toBe(
      charactersCopy.errors.lastOption("skin colour"),
    );
    expect(errorMessage("last_option", "hairStyles")).toContain("hair style");
    expect(errorMessage("option_name_taken", "pants")).toContain("pants and shoes colour");
  });
  it("maps the other codes; an unknown code falls back to the API copy", () => {
    expect(errorMessage("option_limit", "skin")).toBe(charactersCopy.errors.limit);
    expect(errorMessage("invalid_option", "skin")).toBe(charactersCopy.errors.invalidOption);
    expect(errorMessage("invalid_order", "skin")).toBe(charactersCopy.errors.staleOrder);
    expect(errorMessage("forbidden", "skin")).toBe(apiErrorMessage("forbidden"));
  });
});

describe("settleOption", () => {
  it("ok and not_found are done", () => {
    expect(settleOption({ ok: true }, "skin")).toEqual({ kind: "done" });
    expect(settleOption({ ok: false, code: "not_found" }, "skin")).toEqual({ kind: "done" });
  });
  it("last_option: error naming the list, and a reload", () => {
    expect(settleOption({ ok: false, code: "last_option" }, "skin")).toEqual({
      kind: "error",
      message: charactersCopy.errors.lastOption("skin colour"),
      reload: true,
    });
  });
  it("invalid_order reloads; option_name_taken does not", () => {
    expect(settleOption({ ok: false, code: "invalid_order" }, "hair")).toMatchObject({
      reload: true,
    });
    expect(settleOption({ ok: false, code: "option_name_taken" }, "hair")).toMatchObject({
      kind: "error",
      reload: false,
    });
  });
});

describe("defaultSelection", () => {
  it("is the first visible row of each list, skipping a hidden first row", () => {
    const o = options({
      colours: {
        ...options().colours,
        skin: [colour("skin", 0, { hidden: true }), colour("skin", 1)],
      },
      hairStyles: [style(4, { hidden: true }), style(5)],
    });
    const sel = defaultSelection(o);
    expect(sel.skin).toBe("skin-1");
    expect(sel.hair).toBe("hair-0");
    expect(sel.hairStyles).toBe("style-5");
  });
});

describe("sampleLook", () => {
  const o = options();
  const sel = defaultSelection(o);

  it("selected ids drive the hexes and the style", () => {
    const r = sampleLook(o, { ...sel, skin: "skin-2", hairStyles: "style-3" }, null)!;
    expect(r.look.skin).toBe(o.colours.skin[2].hex);
    expect(r.look.hair).toBe(o.colours.hair[0].hex);
    expect(r.look.top).toEqual({ item: null, colour: o.colours.shirt[0].hex });
    expect(r.look.pants).toEqual({ item: null, colour: o.colours.pants[0].hex });
    expect(r.look.style).toBe(3);
    expect(r.parts.map((p) => p.name)).toEqual([
      "Skin 3",
      "Hair 1",
      "Shirt 1",
      "Pants 1",
      "Style 3",
    ]);
  });

  it("an unknown id falls back to the first visible row", () => {
    const r = sampleLook(o, { ...sel, hair: "gone" }, null)!;
    expect(r.look.hair).toBe(o.colours.hair[0].hex);
  });

  it("a hidden selected row is used and marked hidden", () => {
    const h = options({
      colours: { ...o.colours, shirt: [colour("shirt", 0), colour("shirt", 1, { hidden: true })] },
    });
    const r = sampleLook(h, { ...defaultSelection(h), shirt: "shirt-1" }, null)!;
    expect(r.look.top?.colour).toBe(h.colours.shirt[1].hex);
    expect(r.parts[2]).toEqual({ name: "Shirt 2", mark: "hidden" });
  });

  it("a valid draft overrides its kind and is marked draft; an invalid draft is ignored", () => {
    const r = sampleLook(o, sel, { kind: "pants", hex: "#A1B2C3" })!;
    expect(r.look.pants?.colour).toBe("#a1b2c3");
    expect(r.parts[3].mark).toBe("draft");
    const bad = sampleLook(o, sel, { kind: "pants", hex: "#abc" })!;
    expect(bad.look.pants?.colour).toBe(o.colours.pants[0].hex);
    expect(bad.parts[3].mark).toBeNull();
  });

  it("an empty list gives null", () => {
    const e = options({ hairStyles: [] });
    expect(sampleLook(e, defaultSelection(e), null)).toBeNull();
  });

  it("is rebuilt from a reloaded DTO: a renamed row shows its new name", () => {
    const renamed = options({
      colours: {
        ...o.colours,
        skin: [colour("skin", 0, { name: "Tan" }), ...o.colours.skin.slice(1)],
      },
    });
    expect(sampleLook(renamed, defaultSelection(renamed), null)!.parts[0].name).toBe("Tan");
  });
});

describe("samplePreview", () => {
  const f = (w: number, h: number): SpriteFrame => ({
    x: 0,
    y: 0,
    w,
    h,
    anchor: [0, 0],
    tiles: [1, 1],
    blocks: false,
  });
  const base: Record<string, SpriteFrame> = {
    "avatar.body.sit.s": f(10, 20),
    "avatar.shirt.sit.s": f(10, 10),
    "avatar.head.s": f(16, 14),
    "avatar.hair.1.s": f(18, 8),
  };
  const m = (extra: Record<string, SpriteFrame> = {}) =>
    ({ tile: 32, frames: { ...base, ...extra }, layers: [] }) as SpriteManifest;
  const look = sampleLook(options(), defaultSelection(options()), null)!.look;

  it("with pants frames: pantsDrawn and a pants op tinted with the pants hex", () => {
    const r = samplePreview(m({ "avatar.pants.sit.s": f(10, 8) }), look, "front")!;
    expect(r.pantsDrawn).toBe(true);
    expect(r.box.ops.find((o) => o.slot === "pants")?.tint).toBe(look.pants?.colour);
  });

  it("without pants frames: no pants op and pantsDrawn false", () => {
    const r = samplePreview(m(), look, "front")!;
    expect(r.pantsDrawn).toBe(false);
    expect(r.box.ops.some((o) => o.slot === "pants")).toBe(false);
  });

  it("a missing body frame gives null", () => {
    const manifest = m();
    delete manifest.frames["avatar.body.sit.s"];
    expect(samplePreview(manifest, look, "front")).toBeNull();
  });
});

describe("draftOf", () => {
  it("normalises a hex typed without #; null while invalid or closed", () => {
    expect(draftOf({ kind: "hair", hex: " A1B2C3 " })).toEqual({ kind: "hair", hex: "#a1b2c3" });
    expect(draftOf({ kind: "hair", hex: "#" })).toBeNull();
    expect(draftOf(null)).toBeNull();
  });

  it("a hex typed without # is previewed", () => {
    const o = options();
    const draft = draftOf({ kind: "pants", hex: "A1B2C3" });
    const r = sampleLook(o, defaultSelection(o), draft)!;
    expect(r.look.pants?.colour).toBe("#a1b2c3");
    expect(r.parts[3].mark).toBe("draft");
  });
});

describe("holdLock", () => {
  it("releases only after the work (the reload) finishes, and on failure too", async () => {
    let release!: () => void;
    const reload = new Promise<void>((res) => (release = res));
    let locked = true;
    const p = holdLock(
      () => (locked = false),
      async () => {
        await reload;
        return 1;
      },
    );
    await Promise.resolve();
    expect(locked).toBe(true);
    release();
    expect(await p).toBe(1);
    expect(locked).toBe(false);
    locked = true;
    await expect(
      holdLock(
        () => (locked = false),
        async () => {
          throw new Error("x");
        },
      ),
    ).rejects.toThrow("x");
    expect(locked).toBe(false);
  });
});

describe("items", () => {
  const o = options();
  const sel = defaultSelection(o);
  const base = sampleLook(o, sel, null)!.look;
  const shirt = base.top!.colour;
  const pants = base.pants!.colour;

  it("itemsOf: returns the slot list in order; missing slot gives []", () => {
    const w = wardrobeItems();
    expect(itemsOf(w, "face")).toBe(w.items.face);
    expect(itemsOf(w, "top")).toEqual([]);
    expect(itemsOf({ items: {} } as never, "face")).toEqual([]);
  });

  it("canPreviewItem true for an uploaded pet (imageVersion set); sampleLook gives pet.u-<id>-<gen>", () => {
    const up = item("pet", 0, { builtinKey: null, imageVersion: 2 });
    expect(canPreviewItem(up)).toBe(true);
    const s = sampleLook(o, sel, null, up, 3)!;
    expect(s.pet).toBe(`pet.u-${up.id}-3`);
  });

  it("canPreviewItem is true for a builtin pet, false without a builtinKey; sampleLook(pet) keeps the base look and returns the pet key and name; samplePreview with a pet is wider", () => {
    const base = lookWithItem({} as never, item("face", 0));
    expect(canPreviewItem(item("pet", 0))).toBe(true);
    expect(canPreviewItem(item("pet", 0, { builtinKey: null }))).toBe(false);
    expect(lookWithItem(base, item("pet", 0))).toBe(base);
    const pet = item("pet", 0, { builtinKey: "cat_orange" });
    const s = sampleLook(o, sel, null, pet)!;
    expect(s.look).toEqual(sampleLook(o, sel, null)!.look);
    expect(s.pet).toBe("pet.cat_orange");
    expect(s.parts.some((p) => p.name === pet.name)).toBe(true);
    expect(sampleLook(o, sel, null)!.pet).toBeNull();
    const m = JSON.parse(
      readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
    ) as SpriteManifest;
    const alone = samplePreview(m, s.look, "front")!;
    const beside = samplePreview(m, s.look, "front", s.pet)!;
    expect(beside.box.width).toBeGreaterThan(alone.box.width);
    expect(beside.box.ops.some((op) => op.slot === "pet")).toBe(true);
  });

  it("canPreviewItem accepts uploaded rows; uploaded headwear without hairMode is false; builtin results unchanged", () => {
    expect(canPreviewItem(item("face", 0))).toBe(true);
    expect(canPreviewItem(item("face", 0, { builtinKey: null }))).toBe(true);
    expect(canPreviewItem(item("headwear", 0, { builtinKey: null, hairMode: null }))).toBe(false);
    expect(canPreviewItem(item("headwear", 0, { hairMode: null }))).toBe(false);
    expect(canPreviewItem(item("headwear", 0))).toBe(true);
  });

  it("previewItemKey: builtinKey wins; null builtinKey gives u-<id>-<version>", () => {
    expect(previewItemKey(item("top", 0), 3)).toBe("top.0");
    expect(previewItemKey(item("top", 0, { id: U("x"), builtinKey: null }), 3)).toBe(
      `u-${U("x")}-3`,
    );
  });

  it("lookWithItem with an uploaded row uses the uploaded key (top, headwear with hairMode)", () => {
    const up = (slot: "top" | "headwear") => item(slot, 0, { id: U(slot), builtinKey: null });
    expect(lookWithItem(base, up("top"), 2).top).toEqual({
      item: `u-${U("top")}-2`,
      colour: shirt,
    });
    expect(lookWithItem(base, up("headwear")).headwear).toEqual({
      item: `u-${U("headwear")}-0`,
      hairMode: "trim",
    });
  });

  it("lookWithItem: recolour rule per slot; other layers untouched", () => {
    const top = lookWithItem(base, item("top", 0));
    expect(top.top).toEqual({ item: "top.0", colour: shirt });
    expect(top.pants).toEqual(base.pants);
    expect(lookWithItem(base, item("top", 0, { recolourable: false })).top).toEqual({
      item: "top.0",
      colour: NO_RECOLOUR,
    });
    const outfit = lookWithItem(base, item("outfit", 0));
    expect(outfit.top).toEqual({ item: "outfit.0", colour: shirt });
    expect(outfit.pants).toEqual({ item: "outfit.0", colour: pants });
    const plain = lookWithItem(base, item("outfit", 0, { recolourable: false }));
    expect(plain.top?.colour).toBe(NO_RECOLOUR);
    expect(plain.pants).toEqual({ item: "outfit.0", colour: NO_RECOLOUR });
    const head = lookWithItem(base, item("headwear", 0, { hairMode: "hidden" }));
    expect(head.headwear).toEqual({ item: "headwear.0", hairMode: "hidden" });
    expect(head.top).toEqual(base.top);
    expect(lookWithItem(base, item("face", 0)).face).toBe("face.0");
  });

  it("lookWithItem parity: every bundled item equals characterOfStored with that item", () => {
    const { opts, id } = seededOptions();
    const refs = {
      skin: id("skin.0"),
      hair: id("hair.0"),
      style: id("style.1"),
      shirt: id("shirt.0"),
      pants: id("pants.0"),
    };
    const plain = characterOfStored({ v2: refs, v1: null, seed: "s" }, opts);
    expect(SEED_WARDROBE_ITEMS.length).toBeGreaterThan(0);
    for (const s of SEED_WARDROBE_ITEMS) {
      const row = {
        id: id(`item.${s.builtinKey}`),
        slot: s.slot,
        builtinKey: s.builtinKey,
        name: s.name,
        hairMode: s.hairMode,
        recolourable: s.recolourable,
        hidden: false,
        imageVersion: null,
        price: null,
      };
      const key = s.slot === "outfit" ? "top" : s.slot;
      const expected = characterOfStored(
        { v2: { ...refs, [key]: row.id }, v1: null, seed: "s" },
        opts,
      );
      expect(lookWithItem(plain, row)).toEqual(expected);
    }
  });

  it("sampleLook with an uploaded item and version 3 carries u-<id>-3 on top, outfit (top and pants), face, headwear", () => {
    const up = (slot: "top" | "outfit" | "face" | "headwear") =>
      sampleLook(o, sel, null, item(slot, 0, { id: U(slot), builtinKey: null }), 3)!.look;
    const key = (slot: string) => `u-${U(slot)}-3`;
    expect(up("top").top?.item).toBe(key("top"));
    expect(up("outfit").top?.item).toBe(key("outfit"));
    expect(up("outfit").pants?.item).toBe(key("outfit"));
    expect(up("face").face).toBe(key("face"));
    expect(up("headwear").headwear?.item).toBe(key("headwear"));
  });

  it("sampleLook with an item: look and parts; hidden marked; draft tints; null unchanged", () => {
    const r = sampleLook(o, sel, null, item("outfit", 0, { hidden: true }))!;
    expect(r.look.top?.item).toBe("outfit.0");
    expect(r.parts.at(-1)).toEqual({ name: "Outfit 1", mark: "hidden" });
    const tinted = sampleLook(o, sel, { kind: "shirt", hex: "#a1b2c3" }, item("top", 0))!;
    expect(tinted.look.top).toEqual({ item: "top.0", colour: "#a1b2c3" });
    expect(sampleLook(o, sel, null, null)).toEqual(sampleLook(o, sel, null));
  });

  it("itemErrorMessage and settleItem: ok and not_found done; invalid_order reloads; invalid_option does not", () => {
    expect(settleItem({ ok: true })).toEqual({ kind: "done" });
    expect(settleItem({ ok: false, code: "not_found" })).toEqual({ kind: "done" });
    expect(settleItem({ ok: false, code: "invalid_order" })).toEqual({
      kind: "error",
      message: charactersCopy.errors.staleOrder,
      reload: true,
    });
    expect(settleItem({ ok: false, code: "invalid_option" })).toEqual({
      kind: "error",
      message: charactersCopy.errors.invalidOption,
      reload: false,
    });
    expect(itemErrorMessage("internal")).toBe(apiErrorMessage("internal"));
  });

  it("pricePlan: empty clears, numbers set, same as current is a noop, bad input is invalid", () => {
    expect(pricePlan(250, "")).toEqual({ kind: "patch", body: { price: null } });
    expect(pricePlan(250, "  ")).toEqual({ kind: "patch", body: { price: null } });
    expect(pricePlan(null, "  ")).toEqual({ kind: "noop" });
    expect(pricePlan(null, "250")).toEqual({ kind: "patch", body: { price: 250 } });
    expect(pricePlan(null, " 250 ")).toEqual({ kind: "patch", body: { price: 250 } });
    expect(pricePlan(250, "250")).toEqual({ kind: "noop" });
    expect(pricePlan(null, "1")).toEqual({ kind: "patch", body: { price: 1 } });
    expect(pricePlan(null, "10000")).toEqual({ kind: "patch", body: { price: 10000 } });
    for (const bad of ["0", "10001", "-1", "1.5", "1e3", "12a", "２５"]) {
      expect(pricePlan(null, bad)).toEqual({ kind: "invalid" });
    }
  });

  it("priceText shows the price or Free as text", () => {
    expect(priceText(null)).toBe(charactersCopy.items.free);
    expect(priceText(250)).toBe("250 cookies");
    expect(priceText(1250)).toBe(charactersCopy.items.priceTag(1250));
  });

  it("priceErrorMessage maps invalid_option to the price rule; settleItem uses the given mapper", () => {
    expect(priceErrorMessage("invalid_option")).toBe(charactersCopy.row.priceError);
    expect(priceErrorMessage("internal")).toBe(apiErrorMessage("internal"));
    expect(settleItem({ ok: false, code: "invalid_option" }, priceErrorMessage)).toEqual({
      kind: "error",
      message: charactersCopy.row.priceError,
      reload: false,
    });
  });

  it("moveId on item ids keeps hidden items in the full list", () => {
    const ids = [item("face", 0), item("face", 1, { hidden: true }), item("face", 2)].map(
      (i) => i.id,
    );
    expect(moveId(ids, "face-2", -1)).toEqual(["face-0", "face-2", "face-1"]);
  });
});
