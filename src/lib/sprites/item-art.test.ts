import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { libraryItem } from "@/lib/map-items/library";
import {
  imageFits,
  itemArtDir,
  itemBox,
  itemImageId,
  parseItemImageId,
  parseSetImageId,
  placedArtEntries,
  resolveItemArt,
  seatArtBySeat,
  seatChairArtDir,
  setImageId,
  type SeatArtRef,
} from "./item-art";
import type { LayoutItem, RoomLayout } from "./layout";
import { ROTATION_TO_DIR, chairFor } from "./placement";
import type { SpriteFrame, SpriteManifest } from "./types";
import { SEAT_SET_ART_ROLES } from "@/lib/seat-sets/types";
import type { SeatShape } from "@/lib/seat-sets/shape";
import { emptySetArt } from "@/lib/seat-sets/art";

const manifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;

const blank = { sprite: null, hasImage: false, imageVersion: 0 };
const rowOf = (key: string, art: Partial<LayoutItem["art"]> = {}): LayoutItem => {
  const lib = libraryItem(key)!;
  return {
    builtinKey: key,
    name: lib.name,
    group: lib.group,
    w: lib.w,
    h: lib.h,
    kind: lib.kind,
    directional: lib.directional,
    fixedSize: lib.fixedSize,
    art: { n: blank, e: blank, s: blank, w: blank, ...art },
  };
};
const png = (version = 1) => ({ sprite: null, hasImage: true, imageVersion: version });

describe("direction and box", () => {
  it("itemArtDir: directional uses ROTATION_TO_DIR; non-directional and floor use s", () => {
    const desk = rowOf("desk.single");
    for (const r of [0, 90, 180, 270] as const) {
      expect(itemArtDir(desk, r)).toBe(ROTATION_TO_DIR[r]);
      expect(itemArtDir(rowOf("plant.large"), r)).toBe("s");
      expect(itemArtDir(rowOf("floor.wood"), r)).toBe("s");
    }
  });

  it("itemBox swaps w and h at 90/270", () => {
    const row = rowOf("table.meeting");
    expect([row.w, row.h]).toEqual([3, 2]);
    expect(itemBox(row, 0)).toEqual([3, 2]);
    expect(itemBox(row, 90)).toEqual([2, 3]);
    expect(itemBox(row, 180)).toEqual([3, 2]);
    expect(itemBox(row, 270)).toEqual([2, 3]);
  });

  it("imageFits: width exact, height up to 32 px taller, floors exactly 32 x 32", () => {
    const fx = rowOf("plant.large");
    expect(imageFits(fx, [1, 1], { w: 32, h: 32 })).toBe(true);
    expect(imageFits(fx, [1, 1], { w: 32, h: 64 })).toBe(true);
    expect(imageFits(fx, [1, 1], { w: 32, h: 65 })).toBe(false);
    expect(imageFits(fx, [1, 1], { w: 32, h: 31 })).toBe(false);
    expect(imageFits(fx, [1, 1], { w: 64, h: 32 })).toBe(false);
    const floor = rowOf("floor.wood");
    expect(imageFits(floor, [1, 1], { w: 32, h: 32 })).toBe(true);
    expect(imageFits(floor, [1, 1], { w: 32, h: 48 })).toBe(false);
  });
});

describe("resolveItemArt", () => {
  const run = (
    row: LayoutItem,
    size: { w: number; h: number } | null,
    frames = manifest.frames,
    dir: "n" | "e" | "s" | "w" = "s",
  ) => {
    const unknown: string[] = [];
    const art = resolveItemArt({
      item: row,
      dir,
      box: [1, 1],
      libraryKey: "plant.large",
      frames,
      image: () => size,
      unknown,
    });
    return { art, unknown };
  };

  it("a ready image that fits wins", () => {
    const row = rowOf("plant.large", {
      s: { sprite: "plant.small", hasImage: true, imageVersion: 3 },
    });
    expect(run(row, { w: 32, h: 48 }).art).toEqual({
      type: "image",
      src: "item:plant.large|s",
      version: 3,
      w: 32,
      h: 48,
    });
  });

  it("image not ready falls to the package sprite, then the library frame, then the placeholder", () => {
    const withSprite = rowOf("plant.large", {
      s: { sprite: "plant.small", hasImage: true, imageVersion: 1 },
    });
    expect(run(withSprite, null).art).toEqual({
      type: "frame",
      key: "plant.small",
      library: false,
    });
    const noFrame = { ...manifest.frames };
    delete noFrame["plant.small"];
    const missing = run(withSprite, null, noFrame);
    expect(missing.art).toEqual({ type: "frame", key: "plant.large", library: true });
    expect(missing.unknown).toEqual(["plant.small"]);
    delete noFrame["plant.large"];
    const none = run(withSprite, null, noFrame);
    expect(none.art).toEqual({ type: "placeholder" });
    expect(none.unknown).toEqual(["plant.small", "plant.large"]);
  });

  it("a decoded size that does not fit counts as failed", () => {
    const row = rowOf("plant.large", { s: png() });
    for (const size of [
      { w: 31, h: 32 },
      { w: 32, h: 80 },
      { w: 32, h: 16 },
    ]) {
      expect(run(row, size).art).toEqual({ type: "frame", key: "plant.large", library: true });
    }
  });
});

describe("resolveItemArt with libraryKey null (SIM-140.2)", () => {
  const run = (
    row: LayoutItem,
    size: { w: number; h: number } | null,
    frames: Record<string, SpriteFrame> = manifest.frames,
  ) => {
    const unknown: string[] = [];
    const art = resolveItemArt({
      item: row,
      dir: "s",
      box: [1, 1],
      libraryKey: null,
      frames,
      image: () => size,
      unknown,
    });
    return { art, unknown };
  };

  it("A1 an image that fits wins and nothing is reported", () => {
    const row = rowOf("plant.large", { s: png(3) });
    const { art, unknown } = run(row, { w: 32, h: 48 });
    expect(art).toEqual({ type: "image", src: "item:plant.large|s", version: 3, w: 32, h: 48 });
    expect(unknown).toEqual([]);
  });

  it("A2 a package sprite, else the placeholder (only a missing sprite is reported)", () => {
    const withSprite = rowOf("plant.large", { s: { ...blank, sprite: "plant.small" } });
    expect(run(withSprite, null).art).toEqual({
      type: "frame",
      key: "plant.small",
      library: false,
    });
    const missing = rowOf("plant.large", { s: { ...blank, sprite: "nope.sprite" } });
    expect(run(missing, null)).toEqual({ art: { type: "placeholder" }, unknown: ["nope.sprite"] });
    expect(run(rowOf("plant.large"), null)).toEqual({ art: { type: "placeholder" }, unknown: [] });
  });

  it("A3 never reads frames[null]", () => {
    const frames = { ...manifest.frames, null: manifest.frames["plant.large"] };
    expect(run(rowOf("plant.large"), null, frames)).toEqual({
      art: { type: "placeholder" },
      unknown: [],
    });
  });
});

describe("placedArtEntries", () => {
  const layout = (p: Partial<RoomLayout>): RoomLayout => ({
    w: 10,
    h: 10,
    floors: [],
    seats: [],
    fixtures: [],
    ...p,
  });
  const at = (id: string, sprite: string, rotation: 0 | 90 | 180 | 270 = 0) => ({
    id,
    sprite,
    x: 1,
    y: 1,
    rotation,
  });

  it("is empty for an empty layout", () => {
    expect(placedArtEntries(layout({}), [rowOf("plant.large", { s: png() })])).toEqual([]);
  });

  it("lists placed directions that have an image, deduplicated", () => {
    const items = [
      rowOf("plant.large", { s: png(2) }),
      rowOf("floor.wood", { s: png(5) }),
      rowOf("desk.single", { e: png(7) }),
      rowOf("cabinet.filing", { s: png() }),
    ];
    const entries = placedArtEntries(
      layout({
        floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 2, h: 2 }],
        fixtures: [at("a", "plant.large"), at("b", "plant.large"), at("c", "unknown.thing")],
        seats: [
          { ...at("s", "desk.single", 90), code: "A1" },
          { ...at("t", "desk.single"), code: "A2" },
        ],
      }),
      items,
    );
    expect(entries.map((e) => [e.id, e.imageVersion]).sort()).toEqual([
      ["item:desk.single|e", 7],
      ["item:floor.wood|s", 5],
      ["item:plant.large|s", 2],
    ]);
  });

  it("the implied chair uses chair.office at the chair's direction", () => {
    for (const r of [0, 90, 180, 270] as const) {
      const dir = ROTATION_TO_DIR[r];
      const suffix = chairFor({ x: 0, y: 0 }, [2, 1], dir).key.slice(-1) as "n" | "e" | "s" | "w";
      const items = [rowOf("chair.office", { [suffix]: png() })];
      const entries = placedArtEntries(
        layout({ seats: [{ ...at("s", "desk.single", r), code: "A1" }] }),
        items,
      );
      expect(entries.map((e) => e.id)).toEqual([itemImageId("chair.office", suffix)]);
    }
  });
});

describe("image ids", () => {
  it("round-trips key and direction; a uuid is not an item id", () => {
    expect(parseItemImageId(itemImageId("table.meeting", "w"))).toEqual({
      key: "table.meeting",
      dir: "w",
    });
    expect(parseItemImageId("0b6a1e55-2d6b-4a77-9d5b-7c1b3f0e2a11")).toBeNull();
    expect(parseItemImageId("item:x|q")).toBeNull();
  });
});

describe("set image ids", () => {
  it("setImageId / parseSetImageId round trip for desk and chair, every dir", () => {
    for (const role of ["desk", "chair"] as const)
      for (const dir of ["n", "e", "s", "w"] as const)
        expect(parseSetImageId(setImageId("set-1", role, dir))).toEqual({
          setId: "set-1",
          role,
          dir,
        });
    expect(setImageId("a", "desk", "s")).toBe("set:a|desk|s");
  });

  it("parseSetImageId rejects item: ids, a bare uuid, empty id, unknown role or dir, wrong part count", () => {
    for (const id of [
      "item:desk.single|s",
      "0b6a1e55-2d6b-4a77-9d5b-7c1b3f0e2a11",
      "set:|desk|s",
      "set:a|seat|s",
      "set:a|Desk|s",
      "set:a|desk|x",
      "set:a|desk",
      "set:a|desk|s|n",
    ])
      expect(parseSetImageId(id)).toBeNull();
  });

  it("parseItemImageId returns null for a set: id; parseSetImageId returns null for an item: id", () => {
    expect(parseItemImageId(setImageId("a", "desk", "s"))).toBeNull();
    expect(parseSetImageId(itemImageId("desk.single", "s"))).toBeNull();
  });

  it("the inline role list equals SEAT_SET_ART_ROLES", () => {
    for (const role of SEAT_SET_ART_ROLES)
      expect(parseSetImageId(`set:a|${role}|s`)?.role).toBe(role);
    expect(SEAT_SET_ART_ROLES).toHaveLength(2);
  });
});

describe("placedArtEntries per seat shape", () => {
  const L = (sprite: string, rotation: 0 | 90 | 180 | 270 = 0): RoomLayout => ({
    w: 10,
    h: 10,
    floors: [],
    seats: [{ id: "a", code: "A", sprite, x: 1, y: 1, rotation }],
    fixtures: [],
  });
  const items = [
    rowOf("desk.single", { s: { sprite: null, hasImage: true, imageVersion: 1 } }),
    rowOf("chair.office", {
      n: { sprite: null, hasImage: true, imageVersion: 2 },
      e: { sprite: null, hasImage: true, imageVersion: 3 },
    }),
  ];
  const ids = (e: { id: string }[]) => e.map((x) => x.id).sort();

  it("explicit Standard shapes give the same entries", () => {
    const std: SeatShape = { mode: "desk_chair", deskKey: "desk.single", chairKey: "chair.office" };
    expect(placedArtEntries(L("desk.single"), items, { a: std })).toEqual(
      placedArtEntries(L("desk.single"), items),
    );
  });

  it("desk-only: desk art only", () => {
    const shape: SeatShape = { mode: "desk", deskKey: "desk.single", chairKey: null };
    expect(ids(placedArtEntries(L("desk.single"), items, { a: shape }))).toEqual([
      "item:desk.single|s",
    ]);
  });

  it("chair-only: chair art at the rotation's direction, no desk", () => {
    const shape: SeatShape = { mode: "chair", deskKey: null, chairKey: "chair.office" };
    expect(ids(placedArtEntries(L("chair.office", 90), items, { a: shape }))).toEqual([
      "item:chair.office|e",
    ]);
  });
});

describe("resolveItemArt with set art", () => {
  const desk = rowOf("desk.single", { s: png(3) });
  const base = {
    item: desk,
    dir: "s" as const,
    box: [2, 1] as [number, number],
    libraryKey: "desk.single",
    frames: manifest.frames,
  };
  const run = (
    set: { id: string; version: number; size: { w: number; h: number } | null } | undefined,
    item = 64 + 0,
  ) =>
    resolveItemArt({
      ...base,
      image: () => ({ w: item, h: 32 }),
      unknown: [],
      set,
    });
  const id = setImageId("set-1", "desk", "s");

  it("a fitting set image wins over the item image, sprite and library frame", () => {
    expect(run({ id, version: 2, size: { w: 64, h: 32 } })).toEqual({
      type: "image",
      src: id,
      version: 2,
      w: 64,
      h: 32,
    });
  });

  it("without a set image the item chain is unchanged", () => {
    expect(run(undefined)).toMatchObject({ type: "image", src: "item:desk.single|s" });
  });

  it("a wrong-size set image falls through to the item image", () => {
    expect(run({ id, version: 2, size: { w: 64, h: 128 } })).toMatchObject({
      src: "item:desk.single|s",
    });
  });

  it("a set image not decoded yet (size null) falls through to the item image, then the library frame", () => {
    expect(run({ id, version: 2, size: null })).toMatchObject({ src: "item:desk.single|s" });
    expect(
      resolveItemArt({
        ...base,
        item: rowOf("desk.single"),
        libraryKey: "desk.single.s",
        image: () => null,
        unknown: [],
        set: { id, version: 2, size: null },
      }),
    ).toEqual({ type: "frame", key: "desk.single.s", library: true });
  });

  it("a desk set image at rotation 90 fits only as 32 x 64 (up to 32 x 96)", () => {
    const box = itemBox(desk, 90);
    expect(box).toEqual([1, 2]);
    const fits = (w: number, h: number) =>
      resolveItemArt({
        ...base,
        box,
        dir: "e",
        image: () => null,
        unknown: [],
        set: { id, version: 1, size: { w, h } },
      }).type === "image";
    expect(fits(32, 64)).toBe(true);
    expect(fits(32, 96)).toBe(true);
    expect(fits(64, 32)).toBe(false);
  });
});

describe("seatArtBySeat and placedArtEntries with seatArt", () => {
  const art = emptySetArt();
  art.desk.s = { hasImage: true, imageVersion: 5 };
  art.chair.n = { hasImage: true, imageVersion: 6 };
  art.chair.e = { hasImage: true, imageVersion: 7 };
  const layout = (rotation: 0 | 90 | 180 | 270 = 0, sprite = "desk.single"): RoomLayout => ({
    w: 10,
    h: 10,
    floors: [],
    seats: [
      { id: "a", code: "A", sprite, x: 1, y: 1, rotation },
      { id: "b", code: "B", sprite, x: 4, y: 1, rotation },
    ],
    fixtures: [],
  });
  const items = [rowOf("desk.single"), rowOf("chair.office")];
  const refs: Record<string, SeatArtRef> = {
    a: { setId: "set-1", art },
    b: { setId: "set-1", art },
  };

  it("seatArtBySeat maps setId to art; null setId and sets missing from setArt are absent", () => {
    expect(
      seatArtBySeat(
        { a: { setId: "set-1" }, b: { setId: null }, c: { setId: "gone" } },
        { "set-1": art },
      ),
    ).toEqual({ a: { setId: "set-1", art } });
    expect(seatArtBySeat({ a: { setId: "set-1" } }, undefined)).toEqual({});
  });

  it("no set images gives the same entries as before", () => {
    const none: Record<string, SeatArtRef> = { a: { setId: "x", art: emptySetArt() } };
    expect(placedArtEntries(layout(), items, {}, none)).toEqual(placedArtEntries(layout(), items));
    expect(placedArtEntries(layout(), items, {}, {})).toEqual(placedArtEntries(layout(), items));
  });

  it("desk_chair: desk entry at the rotation dir, chair entry at seatChairArtDir, deduped across seats", () => {
    const entries = placedArtEntries(layout(0), items, {}, refs);
    expect(entries.map((e) => e.id).sort()).toEqual([
      setImageId("set-1", "chair", "n"),
      setImageId("set-1", "desk", "s"),
    ]);
    expect(entries.find((e) => e.id === setImageId("set-1", "desk", "s"))).toMatchObject({
      setId: "set-1",
      role: "desk",
      dir: "s",
      imageVersion: 5,
    });
    const r270 = placedArtEntries(layout(270), items, {}, refs).map((e) => e.id);
    expect(r270).toContain(setImageId("set-1", "chair", seatChairArtDir(270)));
    expect(seatChairArtDir(270)).toBe("e");
  });

  it("chair-only uses the chair role at the rotation dir; desk-only does not preload chair art", () => {
    const chair: SeatShape = { mode: "chair", deskKey: null, chairKey: "chair.office" };
    const art2 = emptySetArt();
    art2.chair.s = { hasImage: true, imageVersion: 2 };
    const one = { a: { setId: "set-1", art: art2 } };
    expect(
      placedArtEntries(layout(0, "chair.office"), items, { a: chair }, one).map((e) => e.id),
    ).toEqual([setImageId("set-1", "chair", "s")]);
    const deskOnly: SeatShape = { mode: "desk", deskKey: "desk.single", chairKey: null };
    expect(
      placedArtEntries(layout(0), items, { a: deskOnly, b: deskOnly }, refs).map((e) => e.id),
    ).toEqual([setImageId("set-1", "desk", "s")]);
  });
});
