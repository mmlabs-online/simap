import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { registrySpecs, type ItemSpec, type ItemSpecLookup } from "./item-spec";
import type { LayoutItem, RoomLayout, Rotation } from "./layout";
import { TILE, buildDrawList, type DrawOp } from "./placement";
import type { Direction, SpriteManifest } from "./types";

/**
 * SIM-140.2: a catalog row without a library frame (`libraryKey: null`) is drawn by the LAY-06 rules. Nothing in
 * production produces such a spec until SIM-140.3, so the lookup is injected here.
 */
const manifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;

const spec = (over: Partial<ItemSpec>): ItemSpec => ({
  w: 1,
  h: 1,
  kind: "fixture",
  group: "custom",
  directional: false,
  rotations: [0],
  blocks: true,
  layer: "furniture",
  libraryKey: null,
  ...over,
});
const SPECS: Record<string, ItemSpec> = {
  "custom.1": spec({ w: 2, h: 1 }),
  "custom.2": spec({ w: 2, h: 1, directional: true, rotations: [0, 90, 180, 270] }),
  "custom.3": spec({ blocks: false, layer: "wall" }),
  "custom.4": spec({ kind: "floor", blocks: false, layer: "floor" }),
  "custom.5": spec({ blocks: false }),
};
const lookup = (table: Record<string, ItemSpec> = SPECS): ItemSpecLookup => {
  return (k) => table[k] ?? registrySpecs(k);
};

type Art = { sprite: string | null; hasImage: boolean; imageVersion: number };
const blank: Art = { sprite: null, hasImage: false, imageVersion: 0 };
const row = (key: string, s: ItemSpec, art: Partial<Record<Direction, Partial<Art>>> = {}) =>
  ({
    builtinKey: key,
    name: key,
    group: "custom",
    w: s.w,
    h: s.h,
    kind: s.kind === "floor" ? "floor" : "fixture",
    directional: s.directional,
    fixedSize: false,
    art: {
      n: { ...blank, ...art.n },
      e: { ...blank, ...art.e },
      s: { ...blank, ...art.s },
      w: { ...blank, ...art.w },
    },
  }) satisfies LayoutItem;
const img = { hasImage: true, imageVersion: 2 };

const room = (p: Partial<RoomLayout> = {}): RoomLayout => ({
  w: 12,
  h: 8,
  floors: [],
  seats: [],
  fixtures: [],
  ...p,
});
const fx = (id: string, sprite: string, x: number, y: number, rotation: Rotation = 0) => ({
  id,
  sprite,
  x,
  y,
  rotation,
});
const draw = (
  layout: RoomLayout,
  items: LayoutItem[],
  image?: (key: string, dir: Direction, version: number) => { w: number; h: number } | null,
  table?: Record<string, ItemSpec>,
) => buildDrawList(layout, {}, manifest, {}, undefined, { items, specs: lookup(table), image });
const only = (ops: DrawOp[], type: DrawOp["type"]) => ops.filter((o) => o.type === type);

describe("custom catalog items in the draw list (LAY-06)", () => {
  it("R1 an image draws 1:1, bottom-left in the footprint", () => {
    const items = [row("custom.1", SPECS["custom.1"], { s: img })];
    const list = draw(room({ fixtures: [fx("a", "custom.1", 3, 2)] }), items, () => ({
      w: 64,
      h: 48,
    }));
    expect(list.ops).toEqual([
      {
        type: "image",
        layer: "furniture",
        src: "item:custom.1|s",
        version: 2,
        x: 3 * TILE,
        y: 2 * TILE + TILE - 48,
        w: 64,
        h: 48,
      },
    ]);
    expect(list.unknown).toEqual([]);
  });

  it("R2 a package frame is drawn at its own size, bottom-aligned in the footprint", () => {
    const s = { ...SPECS["custom.1"], h: 2 };
    const items = [row("custom.1", s, { s: { sprite: "plant.large" } })];
    const list = draw(room({ fixtures: [fx("a", "custom.1", 3, 2)] }), items, undefined, {
      ...SPECS,
      "custom.1": s,
    });
    const frame = manifest.frames["plant.large"];
    const frames = only(list.ops, "frame");
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({
      type: "frame",
      key: "plant.large",
      layer: "furniture",
      x: 3 * TILE + frame.anchor[0],
      y: (2 + 2 - frame.tiles[1]) * TILE + frame.anchor[1],
    });
  });

  it("R3 no art draws the footprint-sized placeholder and reports nothing unknown", () => {
    const list = draw(room({ fixtures: [fx("a", "custom.1", 3, 2)] }), [
      row("custom.1", SPECS["custom.1"]),
    ]);
    expect(list.ops).toEqual([
      { type: "placeholder", layer: "furniture", x: 3 * TILE, y: 2 * TILE, w: 64, h: 32 },
    ]);
    expect(list.unknown).toEqual([]);
  });

  it("R4 an image that does not fit falls to the package frame, else to the placeholder", () => {
    const tooSmall = () => ({ w: 10, h: 10 });
    const withFrame = draw(
      room({ fixtures: [fx("a", "custom.1", 3, 2)] }),
      [row("custom.1", SPECS["custom.1"], { s: { ...img, sprite: "plant.large" } })],
      tooSmall,
    );
    expect(only(withFrame.ops, "frame")).toHaveLength(1);
    expect(only(withFrame.ops, "placeholder")).toHaveLength(0);
    const without = draw(
      room({ fixtures: [fx("a", "custom.1", 3, 2)] }),
      [row("custom.1", SPECS["custom.1"], { s: img })],
      tooSmall,
    );
    expect(without.ops.map((o) => o.type)).toEqual(["placeholder"]);
  });

  it("R5 art is never rotated: only the art of the facing direction is used", () => {
    const layout = room({ fixtures: [fx("a", "custom.2", 3, 2, 90)] });
    const sizeOf = (_k: string, dir: Direction) =>
      dir === "e" ? { w: 32, h: 64 } : { w: 64, h: 32 };
    const onlyS = draw(layout, [row("custom.2", SPECS["custom.2"], { s: img })], sizeOf);
    expect(onlyS.ops).toEqual([
      { type: "placeholder", layer: "furniture", x: 3 * TILE, y: 2 * TILE, w: 32, h: 64 },
    ]);
    const withE = draw(layout, [row("custom.2", SPECS["custom.2"], { s: img, e: img })], sizeOf);
    expect(withE.ops).toMatchObject([{ type: "image", src: "item:custom.2|e", w: 32, h: 64 }]);
    const flat = draw(
      room({ fixtures: [fx("a", "custom.1", 3, 2)] }),
      [row("custom.1", SPECS["custom.1"], { s: img })],
      () => ({ w: 64, h: 32 }),
    );
    expect(flat.ops).toMatchObject([{ type: "image", src: "item:custom.1|s" }]);
  });

  it("R6 the layer follows the kind: a wall item draws on the wall layer, furniture on furniture", () => {
    const list = draw(room({ fixtures: [fx("w", "custom.3", 1, 1), fx("f", "custom.1", 4, 1)] }), [
      row("custom.3", SPECS["custom.3"]),
      row("custom.1", SPECS["custom.1"]),
    ]);
    // The furniture item is listed first; the wall item still paints before it.
    expect(list.ops.map((o) => o.layer)).toEqual(["wall", "furniture"]);
  });

  it("R7 a blocking custom item hosts a sub-tile prop; a non-blocking furniture item does not", () => {
    const order = (key: string) => {
      const s = { ...SPECS[key], w: 2, h: 2 };
      const list = draw(
        room({ fixtures: [fx("mug", "prop.mug", 3, 2), fx("host", key, 2, 2)] }),
        [row(key, s)],
        undefined,
        { ...SPECS, [key]: s },
      );
      return list.ops.map((o) => o.type);
    };
    expect(order("custom.1")).toEqual(["placeholder", "frame"]);
    expect(order("custom.5")).toEqual(["frame", "placeholder"]);
  });

  it("R8 a custom floor zone draws one op per tile on the floor layer, below furniture", () => {
    const layout = room({
      floors: [{ sprite: "custom.4", x: 1, y: 1, w: 2, h: 2 }],
      fixtures: [fx("f", "custom.1", 5, 5)],
    });
    const items = [
      row("custom.4", SPECS["custom.4"], { s: img }),
      row("custom.1", SPECS["custom.1"]),
    ];
    const withImage = draw(layout, items, () => ({ w: 32, h: 32 }));
    expect(only(withImage.ops, "image")).toHaveLength(4);
    expect(withImage.ops.slice(0, 4).every((o) => o.type === "image" && o.layer === "floor")).toBe(
      true,
    );
    expect(withImage.ops[4]).toMatchObject({ layer: "furniture" });
    const bare = draw(layout, [row("custom.4", SPECS["custom.4"]), items[1]]);
    expect(only(bare.ops, "placeholder").filter((o) => o.layer === "floor")).toHaveLength(4);
  });

  it("R9 a custom row as a seat, or of the wrong kind in the fixtures, is skipped as unknown", () => {
    const seat = draw(room({ seats: [{ ...fx("s", "custom.1", 2, 2), code: "A1" }] }), [
      row("custom.1", SPECS["custom.1"]),
    ]);
    expect(seat.ops).toEqual([]);
    expect(seat.seats).toEqual([]);
    expect(seat.unknown).toEqual(["custom.1"]);
    const floorAsFixture = draw(room({ fixtures: [fx("f", "custom.4", 2, 2)] }), [
      row("custom.4", SPECS["custom.4"]),
    ]);
    expect(floorAsFixture.ops).toEqual([]);
    expect(floorAsFixture.unknown).toEqual(["custom.4"]);
  });

  it("R10 unknown never holds null, and library rows ignore the injected specs", () => {
    const list = draw(room({ fixtures: [fx("a", "custom.1", 3, 2)] }), [
      row("custom.1", SPECS["custom.1"], { s: { sprite: "missing.sprite" } }),
    ]);
    expect(list.unknown.every((k) => typeof k === "string")).toBe(true);
    expect(list.unknown).toEqual(["missing.sprite"]);
    const layout = room({
      floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 3, h: 3 }],
      seats: [{ ...fx("s", "desk.single", 2, 4), code: "A1" }],
      fixtures: [fx("p", "plant.large", 6, 1), fx("m", "prop.mug", 6, 1)],
    });
    const lib = [
      ["floor.wood", "floor", false],
      ["desk.single", "seat", true],
      ["plant.large", "fixture", false],
      ["prop.mug", "fixture", false],
    ].map(
      ([key, kind, directional]) =>
        ({
          ...row(key as string, spec({})),
          kind,
          directional,
        }) as LayoutItem,
    );
    const injected = buildDrawList(layout, {}, manifest, {}, undefined, {
      items: lib,
      specs: registrySpecs,
    });
    expect(injected).toEqual(buildDrawList(layout, {}, manifest, {}, undefined, { items: lib }));
  });
});
