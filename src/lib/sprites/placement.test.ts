import { FRONT_BAND } from "./desk-top";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LIBRARY_ITEMS, libraryItem } from "@/lib/map-items/library";
import {
  type LayoutItem,
  type Placement,
  type RoomLayout,
  type SeatDevice,
  type SeatView,
} from "./layout";
import { REGISTRY } from "./registry";
import { avatarFor, fnv1a, HAIR_RAMP, SHIRT_RAMP, SKIN_RAMP } from "./avatar";
import { fromAvatarLook } from "./character";
import {
  ROTATION_TO_DIR,
  TILE,
  buildDrawList,
  chairFor,
  resolveFrameKey,
  seatOrder,
  seatPetRests,
  type DrawOp,
} from "./placement";
import { withArtFallbacks } from "./art-fallback";
import { footprintOf, registrySpecs } from "./item-spec";
import { walkGrid } from "./walk-path";
import { masksFor } from "./depth";
import { defaultLayout } from "./default-layout";
import { checkLayoutRules } from "@/lib/validate/layout";
import { XIDACH_CHAIRS } from "./xidach";
import type { SpriteManifest } from "./types";
import type { SeatShape } from "@/lib/seat-sets/shape";
import { emptySetArt } from "@/lib/seat-sets/art";
import { seatChairArtDir, setImageId, type SeatArtRef } from "./item-art";
import { STANDARD_SEAT_SHAPE } from "@/lib/seat-sets/shape";

const manifest = withArtFallbacks(
  JSON.parse(
    readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
  ) as SpriteManifest,
);
const clone = () => structuredClone(manifest);

const place = (id: string, sprite: string, x: number, y: number, rotation = 0): Placement => ({
  id,
  sprite,
  x,
  y,
  rotation: rotation as Placement["rotation"],
});
const room = (p: Partial<RoomLayout> = {}): RoomLayout => ({
  w: 12,
  h: 8,
  floors: [],
  seats: [],
  fixtures: [],
  ...p,
});
const frames = (ops: DrawOp[]) =>
  ops.flatMap((o) => (o.type === "frame" ? [o] : [])).map((o) => o.key);
const view = (p: Partial<SeatView> = {}): SeatView => ({
  state: "empty",
  avatarSeed: null,
  name: null,
  look: null,
  ...p,
});

describe("rotation and zoom", () => {
  it("ROTATION_TO_DIR maps 0/90/180/270 to s/e/n/w", () => {
    expect(ROTATION_TO_DIR).toEqual({ 0: "s", 90: "e", 180: "n", 270: "w" });
  });

  it("resolveFrameKey uses a real directional key", () => {
    expect(resolveFrameKey("desk.single", 0)).toBe("desk.single.s");
    expect(resolveFrameKey("desk.single", 90)).toBe("desk.single.e");
    expect(resolveFrameKey("desk.single", 180)).toBe("desk.single.n");
    expect(resolveFrameKey("desk.single", 270)).toBe("desk.single.w");
    expect(resolveFrameKey("plant.large", 90)).toBe("plant.large");
  });

  it("resolveFrameKey does not treat wall.t.e as direction e", () => {
    expect(resolveFrameKey("wall.t", 90)).toBeNull();
    expect(resolveFrameKey("wall.t.e", 90)).toBe("wall.t.e");
  });

  it("resolveFrameKey returns null for an unknown sprite", () => {
    expect(resolveFrameKey("nope", 0)).toBeNull();
    expect(resolveFrameKey("", 0)).toBeNull();
  });
});

describe("SIM-252 vertical sofa", () => {
  it("SIM-252: a sofa at (3,2) rotation 90 draws sofa.e at x 96, y 64, 32x64 on the furniture layer; rotation 270 draws sofa.w; rotation 0 still draws sofa 66x30 at y 66 (its anchor)", () => {
    const drawn = (r: number) =>
      buildDrawList(room({ fixtures: [place("f", "sofa", 3, 2, r)] }), {}, manifest).ops.find(
        (o) => o.type === "frame" && o.key.startsWith("sofa"),
      );
    expect(drawn(90)).toMatchObject({
      key: "sofa.e",
      x: 96,
      y: 64,
      w: 32,
      h: 64,
      layer: "furniture",
    });
    expect(drawn(270)).toMatchObject({ key: "sofa.w", x: 96, y: 64, w: 32, h: 64 });
    expect(drawn(0)).toMatchObject({ key: "sofa", x: 96, y: 66, w: 66, h: 30 });
  });
});

describe("buildDrawList placement", () => {
  it("places a sprite at tile*32 + anchor, including negative anchors", () => {
    const m = clone();
    m.frames["plant.large"].anchor = [-4, -32];
    const { ops } = buildDrawList(room({ fixtures: [place("p", "plant.large", 3, 2)] }), {}, m);
    const op = ops.find((o) => o.type === "frame" && o.key === "plant.large");
    expect(op).toMatchObject({ x: 3 * 32 - 4, y: 2 * 32 - 32 });
  });

  it("footprint follows the rotated frame (desk.single 2x1 -> 1x2)", () => {
    const seat = (rotation: number) => ({
      ...place("s", "desk.single", 2, 2, rotation),
      code: "A1",
    });
    const a = buildDrawList(room({ seats: [seat(0)] }), {}, manifest).seats[0];
    const b = buildDrawList(room({ seats: [seat(90)] }), {}, manifest).seats[0];
    expect([a.w, a.h]).toEqual([64, 32]);
    expect([b.w, b.h]).toEqual([32, 64]);
  });

  it("bounds include a frame anchored at y = -32 and a 2 px side overhang", () => {
    const m = clone();
    m.frames["plant.large"].anchor = [0, -32];
    m.frames["plant.large"].h = 64;
    m.frames["desk.single.s"].anchor = [-2, 0];
    m.frames["desk.single.s"].w = 68;
    const tall = buildDrawList(room({ fixtures: [place("p", "plant.large", 1, 0)] }), {}, m);
    expect(tall.bounds.y).toBe(-32);
    expect(tall.bounds.h).toBe(8 * 32 + 32);
    const desk = buildDrawList(
      room({ seats: [{ ...place("s", "desk.single", 0, 3), code: "A1" }] }),
      {},
      m,
    ).bounds;
    expect(desk.x).toBe(-2);
    expect(desk.w).toBe(12 * 32 + 2);
  });

  it("bounds equal the room rect when nothing overhangs", () => {
    const layout = room({ floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 12, h: 8 }] });
    expect(buildDrawList(layout, {}, manifest).bounds).toEqual({ x: 0, y: 0, w: 384, h: 256 });
  });

  it("a different valid manifest changes ops without code changes", () => {
    const layout = room({ fixtures: [place("p", "plant.large", 3, 2)] });
    const m = clone();
    m.frames["plant.large"].anchor = [5, 7];
    const a = buildDrawList(layout, {}, manifest).ops.find((o) => o.type === "frame");
    const b = buildDrawList(layout, {}, m).ops.find((o) => o.type === "frame");
    expect(a).not.toEqual(b);
    expect(b).toMatchObject({ x: 3 * 32 + 5, y: 2 * 32 + 7 });
  });

  it("unknown sprite is reported and skipped, not thrown", () => {
    const layout = room({ fixtures: [place("x", "nope", 1, 1), place("p", "plant.large", 2, 2)] });
    const r = buildDrawList(layout, {}, manifest);
    expect(r.unknown).toEqual(["nope"]);
    expect(frames(r.ops)).toEqual(["plant.large"]);
  });
});

describe("buildDrawList order", () => {
  const seat = { ...place("s1", "desk.single", 2, 2), code: "A1" };

  it("layers are emitted in manifest order", () => {
    const layout = room({
      floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 2, h: 2 }],
      fixtures: [place("w", "wall.top", 0, 0)],
      seats: [seat],
    });
    const { ops } = buildDrawList(
      layout,
      { s1: view({ state: "mine", avatarSeed: "u" }) },
      manifest,
    );
    const ranks = ops.map((o) => manifest.layers.indexOf(o.layer));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(new Set(ops.map((o) => o.layer))).toEqual(new Set(manifest.layers));
  });

  it("furniture sorts by bottom row, full before sub, x, id", () => {
    const layout = room({
      fixtures: [
        place("c", "plant.large", 5, 2),
        place("a", "plant.large", 1, 3),
        place("m", "prop.mug", 1, 3),
        place("b", "plant.large", 3, 2),
      ],
    });
    const xs = buildDrawList(layout, {}, manifest)
      .ops.filter((o) => o.type === "frame")
      .map((o) => `${o.key}@${o.x}`);
    const plant = manifest.frames["plant.large"].anchor[0];
    const mug = manifest.frames["prop.mug"].anchor[0];
    expect(xs).toEqual([
      `plant.large@${3 * 32 + plant}`,
      `plant.large@${5 * 32 + plant}`,
      `plant.large@${32 + plant}`,
      `prop.mug@${32 + mug}`,
    ]);
  });

  it("a prop on the top tile of a 1x2 desk paints after the desk", () => {
    const layout = room({
      fixtures: [
        place("mug", "prop.mug", 2, 2),
        place("desk", "desk.single", 2, 2, 90),
        place("plant", "plant.large", 6, 3),
      ],
    });
    const order = frames(buildDrawList(layout, {}, manifest).ops);
    expect(order.indexOf("prop.mug")).toBeGreaterThan(order.indexOf("desk.single.e"));
  });

  it("a prop on a 3x2 meeting table paints after the table", () => {
    const layout = room({
      fixtures: [place("mug", "prop.mug", 3, 1), place("t", "table.meeting", 1, 1)],
    });
    const order = frames(buildDrawList(layout, {}, manifest).ops);
    expect(order.indexOf("prop.mug")).toBeGreaterThan(order.indexOf("table.meeting.s"));
  });

  it("a chair never acts as a prop host", () => {
    expect(manifest.frames["chair.office.s"].blocks).toBe(false);
    const layout = room({
      fixtures: [place("mug", "prop.mug", 4, 4), place("ch", "chair.office", 4, 4)],
    });
    const order = frames(buildDrawList(layout, {}, manifest).ops);
    expect(order).toEqual(["chair.office.s", "prop.mug"]);
  });

  it("seatOrder is row, column, id", () => {
    const seats = [
      { id: "d", x: 1, y: 2 },
      { id: "c", x: 3, y: 1 },
      { id: "b", x: 1, y: 1 },
      { id: "a", x: 1, y: 1 },
    ];
    expect(seatOrder(seats).map((s) => s.id)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("chairs, shadows and avatars", () => {
  it("chairFor returns the table tile and facing for s, n, e, w", () => {
    const at = { x: 2, y: 2 };
    expect(chairFor(at, [2, 1], "s")).toEqual({ x: 2, y: 3, key: "chair.office.n" });
    expect(chairFor(at, [2, 1], "n")).toEqual({ x: 2, y: 1, key: "chair.office.s" });
    expect(chairFor(at, [1, 2], "e")).toEqual({ x: 3, y: 2, key: "chair.office.w" });
    expect(chairFor(at, [1, 2], "w")).toEqual({ x: 1, y: 2, key: "chair.office.e" });
  });

  it("shadow op is 4 px tall, inset 2 px, 1 px above the bottom edge, only for shadow keys", () => {
    const layout = room({
      fixtures: [place("p", "plant.large", 3, 2), place("l", "label.sign", 6, 2)],
    });
    const shadows = buildDrawList(layout, {}, manifest).ops.filter((o) => o.type === "shadow");
    expect(shadows).toEqual([{ type: "shadow", layer: "shadow", x: 98, y: 95, w: 28, h: 4 }]);
  });

  it("avatar is drawn when avatarSeed is set, including a mine seat", () => {
    const seat = { ...place("s1", "desk.single", 2, 2), code: "A1" };
    const ops = buildDrawList(
      room({ seats: [seat] }),
      { s1: view({ state: "mine", avatarSeed: "sub-1" }) },
      manifest,
    ).ops;
    const keys = frames(ops);
    expect(keys.filter((k) => k.startsWith("avatar."))).toHaveLength(5);
    expect(ops.filter((o) => o.type === "outline")).toHaveLength(1);
    expect(keys).not.toContain("state.mine.tint");
    const none = buildDrawList(room({ seats: [seat] }), { s1: view() }, manifest).ops;
    expect(frames(none).some((k) => k.startsWith("avatar."))).toBe(false);
  });

  it("stored look tints the avatar frames; null look uses avatarFor(seed)", () => {
    const seat = { ...place("s1", "desk.single", 2, 2), code: "A1" };
    const tints = (look: SeatView["look"]) =>
      buildDrawList(
        room({ seats: [seat] }),
        { s1: view({ state: "occupied", avatarSeed: "sub-1", look }) },
        manifest,
      )
        .ops.flatMap((o) =>
          o.type === "frame" && o.key.startsWith("avatar.") && o.tint ? [o.tint] : [],
        )
        .sort();
    const stored = { skin: 3, hair: 4, style: 2, shirt: 5 } as const;
    expect(tints(stored)).toEqual([SKIN_RAMP[3], SKIN_RAMP[3], HAIR_RAMP[4], SHIRT_RAMP[5]].sort());
    const d = avatarFor("sub-1");
    expect(tints(null)).toEqual([d.skin, d.skin, d.hair, d.shirt].sort());
  });

  it("seated character uses view.character (top item key in the ops)", () => {
    const seat = { ...place("s1", "desk.single", 2, 2), code: "A1" };
    const character = {
      ...fromAvatarLook(avatarFor("sub-1")),
      top: { item: "casual", colour: "#e05d5d" },
    };
    const ops = buildDrawList(
      room({ seats: [seat] }),
      { s1: view({ state: "occupied", avatarSeed: "sub-1", character }) },
      manifest,
    ).ops;
    expect(ops.some((o) => o.type === "frame" && o.key.startsWith("avatar.top.casual"))).toBe(true);
  });

  it("avatar uses the north sit frame on a .n chair, otherwise the south one", () => {
    const at = (rotation: number) =>
      frames(
        buildDrawList(
          room({ seats: [{ ...place("s1", "desk.single", 2, 2, rotation), code: "A1" }] }),
          { s1: view({ state: "occupied", avatarSeed: "u" }) },
          manifest,
        ).ops,
      );
    expect(at(0)).toContain("avatar.body.sit.n");
    expect(at(180)).toContain("avatar.body.sit.s");
  });
});

describe("seat state sprites with the real atlas", () => {
  it("cannot and mine seats emit their state sprites from the real atlas", () => {
    const seat = (id: string, x: number) => ({ ...place(id, "desk.single", x, 2), code: id });
    const list = buildDrawList(
      room({ seats: [seat("a", 1), seat("b", 6)] }),
      { a: view({ state: "cannot" }), b: view({ state: "mine", avatarSeed: "u" }) },
      manifest,
    );
    const keys = frames(list.ops);
    expect(keys).toContain("state.cannot");
    expect(list.ops.some((o) => o.type === "outline")).toBe(true);
  });

  it("mine outline is one rect over the whole seat box", () => {
    const run = (sprite: string, rotation: number, state: SeatView["state"]) => {
      const seat = { ...place("s1", sprite, 3, 2, rotation), code: "A1" };
      const list = buildDrawList(room({ seats: [seat] }), { s1: view({ state }) }, manifest);
      return { ops: list.ops, box: list.seats[0] };
    };
    for (const [sprite, rotation] of [
      ["desk.single", 0],
      ["desk.single", 90],
      ["chair.office", 0],
    ] as const) {
      const { ops, box } = run(sprite, rotation, "mine");
      const tints = ops.filter((o) => o.type === "outline");
      expect(tints).toHaveLength(1);
      expect(tints[0]).toMatchObject({ layer: "overlay", x: box.x, y: box.y, w: box.w, h: box.h });
      expect(frames(ops)).not.toContain("state.mine.tint");
      for (const state of ["occupied", "empty", "cannot", "pending"] as const) {
        expect(run(sprite, rotation, state).ops.some((o) => o.type === "outline")).toBe(false);
      }
    }
  });
});

describe("seat devices on desks (D61)", () => {
  const desk = (rotation = 0) => ({ ...place("s1", "desk.single", 2, 2, rotation), code: "A1" });
  const draw = (types: string[], rotation = 0) =>
    buildDrawList(room({ seats: [desk(rotation)] }), {}, manifest, {
      s1: types.map((type) => ({ type })),
    });
  const without = () => buildDrawList(room({ seats: [desk()] }), {}, manifest);

  it("a seat without devices draws exactly as before", () => {
    expect(draw([])).toEqual(without());
    expect(buildDrawList(room({ seats: [desk()] }), {}, manifest, {})).toEqual(without());
  });

  it("placeDevices draws a device with type null (SIM-052): one frame per device", () => {
    const list = buildDrawList(room({ seats: [desk()] }), {}, manifest, {
      s1: [{ type: null }, { type: null, deviceType: null }],
    });
    expect(frames(list.ops).filter((k) => k === "device.other")).toHaveLength(2);
    expect(frames(list.ops).filter((k) => k.startsWith("device."))).toHaveLength(2);
  });

  it("two PC devices draw two device.pc frames", () => {
    expect(frames(draw(["PC", "PC"]).ops).filter((k) => k === "device.pc")).toHaveLength(2);
  });

  it("each type maps to its sprite (directional laptop/monitor follow the desk)", () => {
    const rot: [number, string][] = [
      [0, "s"],
      [90, "e"],
      [180, "n"],
      [270, "w"],
    ];
    for (const [rotation, dir] of rot) {
      const keys = frames(draw(["Laptop", "Monitor", "PC", "IP phone", "Printer"], rotation).ops);
      for (const k of [
        `device.laptop.${dir}`,
        `device.monitor.${dir}`,
        "device.pc",
        "device.phone",
        "device.other",
      ]) {
        expect(keys, `${rotation} ${k}`).toContain(k);
      }
    }
  });

  it("a PC op comes before its desk op; phone, other and monitor ops come after it", () => {
    const keys = frames(draw(["PC", "Monitor", "IP phone", "Printer"]).ops);
    const at = (k: string) => keys.indexOf(k);
    expect(at("device.pc")).toBeLessThan(at("desk.single.s"));
    for (const k of ["device.monitor.s", "device.phone", "device.other"]) {
      expect(at(k), k).toBeGreaterThan(at("desk.single.s"));
    }
  });

  it("slots follow rotation 0/90/180/270 (tiles inside the desk footprint)", () => {
    for (const rotation of [0, 90, 180, 270]) {
      const list = draw(["Monitor", "Monitor", "Laptop", "IP phone", "Printer"], rotation);
      expect(list.unknown).toEqual([]);
      const deskFrame = list.ops.find((o) => o.type === "frame" && o.key.startsWith("desk.single"));
      const devices = list.ops.filter((o) => o.type === "frame" && o.key.startsWith("device."));
      expect(devices).toHaveLength(5);
      for (const f of devices) {
        // a device's top-left stays within one tile of the desk's pixel box
        expect(f.x).toBeGreaterThan((deskFrame?.x ?? 0) - 40);
        expect(f.y).toBeGreaterThan((deskFrame?.y ?? 0) - 40);
      }
    }
  });

  it("device ops add no seat box and no selectable id; devices of a seat not in the layout are ignored", () => {
    const withDev = draw(["PC", "Monitor"]);
    expect(withDev.seats).toEqual(without().seats);
    const ghost = buildDrawList(room({ seats: [desk()] }), {}, manifest, {
      nobody: [{ type: "PC" }],
    });
    expect(ghost).toEqual(without());
  });
});

describe("catalog device images (SIM-036.4)", () => {
  const desk = (rotation = 0) => ({ ...place("s1", "desk.single", 2, 2, rotation), code: "A1" });
  const type = (over = {}) => ({
    id: "t1",
    slot: "phone" as const,
    hasImage: true,
    imageVersion: 2,
    sprite: null,
    ...over,
  });
  const draw = (devices: SeatDevice[], ready = true, rotation = 0) =>
    buildDrawList(room({ seats: [desk(rotation)] }), {}, manifest, { s1: devices }, () => ready);
  const imgs = (ops: DrawOp[]) => ops.flatMap((o) => (o.type === "image" ? [o] : []));

  it("catalog image op in its kind's slot box (phone 12 px), on the tabletop, instead of the slot frame", () => {
    for (const rotation of [0, 90, 180, 270]) {
      const withImage = draw([{ type: "Headset", deviceType: type() }], true, rotation);
      const [img] = imgs(withImage.ops);
      expect(img, String(rotation)).toMatchObject({ src: "t1", version: 2, w: 12, h: 12 });
      const deskOp = withImage.ops.find((o) => o.type === "frame" && o.key.startsWith("desk."))!;
      const top = REGISTRY[(deskOp as { key: string }).key].top!;
      const [ax, ay] = manifest.frames[(deskOp as { key: string }).key].anchor;
      const tx = (deskOp as { x: number }).x - ax + top[0];
      const ty = (deskOp as { y: number }).y - ay + top[1];
      // The base strip (bottom 10 px, no inset under 16 px wide) lies inside the declared tabletop.
      expect(img.x).toBeGreaterThanOrEqual(tx);
      expect(img.x + 12).toBeLessThanOrEqual(tx + top[2]);
      expect(img.y + 2).toBeGreaterThanOrEqual(ty);
      expect(img.y + 12).toBeLessThanOrEqual(ty + top[3]);
      expect(frames(withImage.ops)).not.toContain("device.phone");
    }
  });

  it("seeded type without image keeps the built-in sprite", () => {
    const list = draw([{ type: "PC", deviceType: type({ slot: "pc", hasImage: false }) }]);
    expect(frames(list.ops)).toContain("device.pc");
    expect(imgs(list.ops)).toHaveLength(0);
  });

  it("deviceType null draws the device.other placeholder", () => {
    const list = draw([{ type: "PC", deviceType: null }]);
    expect(frames(list.ops)).toContain("device.other");
    expect(frames(list.ops)).not.toContain("device.pc");
  });

  it("image not ready draws the placeholder at the type's slot; other ops unchanged", () => {
    const base = draw([]);
    const list = draw([{ type: "Headset", deviceType: type() }], false);
    expect(imgs(list.ops)).toHaveLength(0);
    expect(frames(list.ops).filter((k) => k === "device.other")).toHaveLength(1);
    expect(list.ops.filter((o) => o.type === "frame" && o.key !== "device.other")).toEqual(
      base.ops.filter((o) => o.type === "frame"),
    );
  });

  it("an under slot (pc) paints the image before the desk", () => {
    const list = draw([{ type: "Tower", deviceType: type({ slot: "pc" }) }]);
    const at = list.ops.findIndex((o) => o.type === "image");
    const desk = list.ops.findIndex((o) => o.type === "frame" && o.key === "desk.single.s");
    expect(at).toBeGreaterThanOrEqual(0);
    expect(at).toBeLessThan(desk);
  });

  it("the cap is 4 per kind; the images do not overlap", () => {
    const list = draw(Array.from({ length: 6 }, () => ({ type: "H", deviceType: type() })));
    const found = imgs(list.ops);
    expect(found).toHaveLength(4);
    for (let i = 0; i < found.length; i++) {
      for (let j = i + 1; j < found.length; j++) {
        const a = found[i];
        const b = found[j];
        const apart =
          a.x + 12 <= b.x || b.x + 12 <= a.x || a.y + 12 <= b.y + 2 || b.y + 12 <= a.y + 2;
        expect(apart, `${i} and ${j}`).toBe(true);
      }
    }
  });
});

describe("catalog art per direction (SIM-039.8)", () => {
  const blank = { sprite: null, hasImage: false, imageVersion: 0 };
  const rowOf = (key: string, over: Partial<LayoutItem> = {}): LayoutItem => {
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
      art: { n: blank, e: blank, s: blank, w: blank },
      ...over,
    };
  };
  const withArt = (key: string, art: Partial<LayoutItem["art"]>, over: Partial<LayoutItem> = {}) =>
    rowOf(key, { art: { n: blank, e: blank, s: blank, w: blank, ...art }, ...over });
  const png = (version = 1) => ({ sprite: null, hasImage: true, imageVersion: version });
  const sized = (w: number, h: number) => () => ({ w, h });
  const desk = (rotation = 0) => ({ ...place("s1", "desk.single", 2, 2, rotation), code: "A1" });
  const imgs = (ops: DrawOp[]) => ops.flatMap((o) => (o.type === "image" ? [o] : []));
  const sprites = (ops: DrawOp[]) => ops.filter((o) => o.type === "frame");

  it("seed catalog rows change nothing", () => {
    const seed = LIBRARY_ITEMS.map((i) => rowOf(i.builtinKey));
    const fixtures: Placement[] = [];
    const seats: (Placement & { code: string })[] = [];
    const floors: RoomLayout["floors"] = [];
    LIBRARY_ITEMS.forEach((item, n) => {
      const x = (n % 10) * 6;
      const y = Math.floor(n / 10) * 6;
      const rotations = item.directional ? [0, 90, 180, 270] : [0];
      if (item.kind === "floor") floors.push({ sprite: item.builtinKey, x, y, w: 2, h: 2 });
      rotations.forEach((r, k) => {
        const p = place(`${item.builtinKey}:${r}`, item.builtinKey, x + k, y + 3, r);
        if (item.kind === "seat") seats.push({ ...p, code: `S${n}${r}` });
        else if (item.kind === "fixture") fixtures.push(p);
      });
    });
    const layout = room({ w: 70, h: 70, floors, seats, fixtures });
    const devices = Object.fromEntries(seats.map((s) => [s.id, [{ type: "PC" }]]));
    const plain = buildDrawList(layout, {}, manifest, devices);
    expect(plain.ops.length).toBeGreaterThan(100);
    expect(buildDrawList(layout, {}, manifest, devices, undefined, { items: seed })).toEqual(plain);
  });

  it("custom image op sits at the box bottom, overhangs upward and grows the bounds", () => {
    const layout = room({ fixtures: [place("f", "plant.large", 3, 0)] });
    const items = [withArt("plant.large", { s: png(4) })];
    const list = buildDrawList(layout, {}, manifest, {}, undefined, {
      items,
      image: sized(32, 64),
    });
    expect(imgs(list.ops)).toEqual([
      {
        type: "image",
        layer: "furniture",
        src: "item:plant.large|s",
        version: 4,
        x: 96,
        y: -32,
        w: 32,
        h: 64,
      },
    ]);
    expect(sprites(list.ops)).toHaveLength(0);
    expect(list.ops.some((o) => o.type === "shadow")).toBe(false);
    expect(list.bounds.y).toBe(-32);
  });

  it("fallback when the image is not ready: same list as with no image", () => {
    const layout = room({ fixtures: [place("f", "plant.large", 3, 1)], seats: [desk()] });
    const items = [withArt("plant.large", { s: png() }), withArt("desk.single", { s: png() })];
    const plain = buildDrawList(layout, {}, manifest);
    expect(buildDrawList(layout, {}, manifest, {}, undefined, { items })).toEqual(plain);
    expect(
      buildDrawList(layout, {}, manifest, {}, undefined, { items, image: sized(32, 200) }),
    ).toEqual(plain);
  });

  it("package sprite smaller than the box is bottom-left aligned at 0/90/180/270", () => {
    const sprite = { sprite: "plant.small", hasImage: false, imageVersion: 0 };
    const items = [
      withArt("cabinet.filing", { n: sprite, e: sprite, s: sprite, w: sprite }, { w: 3, h: 2 }),
    ];
    for (const rotation of [0, 90, 180, 270]) {
      const layout = room({ fixtures: [place("f", "cabinet.filing", 2, 2, rotation)] });
      const list = buildDrawList(layout, {}, manifest, {}, undefined, { items });
      const boxH = rotation === 90 || rotation === 270 ? 3 : 2;
      const f = sprites(list.ops).find((o) => o.key === "plant.small");
      const [ax, ay] = manifest.frames["plant.small"]!.anchor;
      expect(f, String(rotation)).toMatchObject({ x: 64 + ax, y: (1 + boxH) * 32 + ay });
      const shadow = list.ops.find((o) => o.type === "shadow");
      expect(shadow).toMatchObject({ x: 66, y: (2 + boxH) * 32 - 1, w: 28 });
    }
  });

  it("resized item with the library frame is bottom-left aligned; unresized is not moved", () => {
    const layout = room({ fixtures: [place("f", "plant.large", 2, 2)] });
    const plain = buildDrawList(layout, {}, manifest);
    const big = buildDrawList(layout, {}, manifest, {}, undefined, {
      items: [rowOf("plant.large", { w: 2, h: 2 })],
    });
    const at = (l: typeof plain) => sprites(l.ops).find((o) => o.key === "plant.large");
    expect(at(big)?.x).toBe(at(plain)?.x);
    expect(at(big)?.y).toBe((at(plain)?.y ?? 0) + 32);
  });

  it("placeholder op covers the catalog box with the library layer", () => {
    const m = clone();
    delete m.frames["plant.large"];
    const layout = room({ fixtures: [place("f", "plant.large", 2, 2)] });
    const list = buildDrawList(layout, {}, m, {}, undefined, {
      items: [rowOf("plant.large", { w: 2, h: 1 })],
    });
    expect(list.ops).toEqual([
      { type: "placeholder", layer: "furniture", x: 64, y: 64, w: 64, h: 32 },
    ]);
    expect(list.unknown).toEqual(["plant.large"]);
  });

  it("desk custom image: devices sit inside the image's default tabletop, not the desk.single offsets", () => {
    const set = ["Monitor", "Monitor", "Laptop", "PC", "IP phone", "Printer"].map((t) => ({
      type: t,
    }));
    const items = [withArt("desk.single", { s: png(), e: png(), n: png(), w: png() })];
    for (const rotation of [0, 90, 180, 270]) {
      const long = rotation === 0 || rotation === 180;
      const layout = room({ seats: [desk(rotation)] });
      const image = () => (long ? { w: 64, h: 48 } : { w: 32, h: 80 });
      const list = buildDrawList(layout, {}, manifest, { s1: set }, undefined, { items, image });
      const img = imgs(list.ops).find((o) => o.src.startsWith("item:desk.single"))!;
      // Default tabletop: 2 px in, minus the front band.
      const topBottom = img.y + img.h - Math.round(img.h * FRONT_BAND);
      const devs = list.ops.flatMap((o) =>
        o.type === "frame" && o.key.startsWith("device.") ? [o] : [],
      );
      expect(devs, String(rotation)).toHaveLength(6);
      for (const d of devs) {
        if (d.key === "device.pc") continue; // stands outside the desk, on the occupant's side
        expect(d.x, `${rotation} ${d.key}`).toBeGreaterThanOrEqual(img.x);
        expect(d.x + d.w, `${rotation} ${d.key}`).toBeLessThanOrEqual(img.x + img.w);
        expect(d.y + d.h, `${rotation} ${d.key}`).toBeLessThanOrEqual(topBottom);
      }
    }
  });

  it("desk custom image keeps the seat box, chair and device slots; chair and floor images work", () => {
    const layout = room({
      seats: [desk()],
      floors: [{ sprite: "floor.wood", x: 5, y: 5, w: 2, h: 1 }],
    });
    const devices = { s1: [{ type: "PC" }] };
    const plain = buildDrawList(layout, {}, manifest, devices);
    const items = [
      withArt("desk.single", { s: png() }),
      withArt("chair.office", { n: png() }),
      withArt("floor.wood", { s: png() }),
    ];
    const image = (key: string) =>
      key === "desk.single"
        ? { w: 64, h: 48 }
        : key === "chair.office"
          ? { w: 32, h: 48 }
          : { w: 32, h: 32 };
    const list = buildDrawList(layout, {}, manifest, devices, undefined, { items, image });
    expect(list.seats).toEqual(plain.seats);
    const found = imgs(list.ops).map((o) => [o.src, o.x, o.y, o.w, o.h]);
    expect(found).toContainEqual(["item:desk.single|s", 64, 64 + 32 - 48, 64, 48]);
    expect(found).toContainEqual(["item:chair.office|n", 64, 96 + 32 - 48, 32, 48]);
    expect(found).toContainEqual(["item:floor.wood|s", 160, 160, 32, 32]);
    expect(found).toContainEqual(["item:floor.wood|s", 192, 160, 32, 32]);
    expect(frames(list.ops).filter((k) => k.startsWith("device."))).toEqual(
      frames(plain.ops).filter((k) => k.startsWith("device.")),
    );
  });
});

describe("presence view (PRE-06)", () => {
  const desk = { ...place("s1", "desk.single", 2, 2), code: "A1" };
  const occupied = { s1: view({ state: "occupied", avatarSeed: "u" }) };
  const devices = (...types: string[]) => ({ s1: types.map((type) => ({ type })) });
  const draw = (
    presence?: Record<string, "present" | "away" | "vacant">,
    types: string[] = [],
    views: Record<string, SeatView> = occupied,
  ) =>
    buildDrawList(room({ seats: [desk] }), views, manifest, devices(...types), undefined, {
      presence,
    });
  const avatarKeys = (list: ReturnType<typeof draw>) =>
    frames(list.ops).filter((k) => k.startsWith("avatar."));
  const screens = (list: ReturnType<typeof draw>) => list.ops.filter((o) => o.type === "screen");

  it("away seat draws no avatar frames; present seat draws the same avatar frames as today", () => {
    expect(avatarKeys(draw())).not.toEqual([]);
    expect(avatarKeys(draw({ s1: "away" }))).toEqual([]);
    expect(avatarKeys(draw({ s1: "present" }))).toEqual(avatarKeys(draw()));
  });

  it("vacant seat: no avatar frames, same furniture frames as away, same screen ops as present", () => {
    const furniture = (l: ReturnType<typeof draw>) =>
      frames(l.ops).filter((k) => !k.startsWith("avatar."));
    expect(avatarKeys(draw({ s1: "vacant" }, ["Monitor"]))).toEqual([]);
    expect(furniture(draw({ s1: "vacant" }, ["Monitor"]))).toEqual(
      furniture(draw({ s1: "away" }, ["Monitor"])),
    );
    expect(screens(draw({ s1: "vacant" }, ["Monitor", "Monitor"]))).toEqual(
      screens(draw({ s1: "present" }, ["Monitor", "Monitor"])),
    );
    expect(screens(draw({ s1: "vacant" }, ["Monitor"]))).toHaveLength(1);
  });

  it("vacant seat: no idle entry with idle on; screen pulses equal present with ambient on", () => {
    const run = (p: "present" | "vacant") =>
      buildDrawList(room({ seats: [desk] }), occupied, manifest, devices("Monitor"), undefined, {
        presence: { s1: p },
        idle: true,
        ambient: true,
      });
    expect(run("vacant").idle).toEqual([]);
    expect(run("present").idle).toHaveLength(1);
    const pulses = (l: ReturnType<typeof run>) =>
      (l.ambient ?? []).filter((a) => a.kind === "pulse");
    expect(pulses(run("vacant")).length).toBeGreaterThan(0);
    expect(pulses(run("vacant"))).toEqual(pulses(run("present")));
  });

  it("vacant without avatarSeed draws no screen", () => {
    const empty = { s1: view({ state: "empty", avatarSeed: null }) };
    expect(screens(draw({ s1: "vacant" }, ["Monitor"], empty))).toEqual([]);
  });

  it("present seat with a monitor gets one screen op per monitor, on the overlay layer; none without a monitor; none when away", () => {
    const two = screens(draw({ s1: "present" }, ["Monitor", "Monitor"]));
    expect(two).toHaveLength(2);
    expect(two.every((o) => o.layer === "overlay")).toBe(true);
    expect(screens(draw({ s1: "present" }, ["PC", "IP phone"]))).toEqual([]);
    expect(screens(draw({ s1: "away" }, ["Monitor"]))).toEqual([]);
  });

  it("the screen sits inside the monitor frame rect", () => {
    const list = draw({ s1: "present" }, ["Monitor"]);
    const mon = list.ops.find((o) => o.type === "frame" && o.key.startsWith("device.monitor"))!;
    const [screen] = screens(list);
    expect(screen.x).toBeGreaterThanOrEqual(mon.x);
    expect(screen.y).toBeGreaterThanOrEqual(mon.y);
    expect(screen.x + screen.w).toBeLessThanOrEqual(mon.x + mon.w);
    expect(screen.y + screen.h).toBeLessThanOrEqual(mon.y + mon.h);
  });

  it("screen rects equal the drawn monitor rects after the layout (two monitors, desk w)", () => {
    const west = { ...place("s1", "desk.single", 2, 2, 270), code: "A1" };
    const list = buildDrawList(
      room({ seats: [west] }),
      occupied,
      manifest,
      devices("Monitor", "Monitor"),
      undefined,
      { presence: { s1: "present" } },
    );
    const mons = list.ops.filter((o) => o.type === "frame" && o.key.startsWith("device.monitor"));
    const found = screens(list);
    expect(mons).toHaveLength(2);
    expect(found).toHaveLength(2);
    // The two monitors are apart (BUG-016) and each screen sits inside its own frame.
    expect(mons[0].y + mons[0].h).toBeLessThanOrEqual(mons[1].y + mons[1].h - 10);
    // Paint order is back to front, so screen i belongs to monitor i (frames may overlap above the base strip).
    found.forEach((sc, i) => {
      const m = mons[i];
      expect(sc.x).toBeGreaterThanOrEqual(m.x);
      expect(sc.y).toBeGreaterThanOrEqual(m.y);
      expect(sc.x + sc.w).toBeLessThanOrEqual(m.x + m.w);
      expect(sc.y + sc.h).toBeLessThanOrEqual(m.y + m.h);
    });
    expect(new Set(found.map((sc) => `${sc.x},${sc.y}`)).size).toBe(2);
  });

  it("BUG-017: the screen rect of an image monitor equals its drawn image box", () => {
    const mon = (id: string) => ({
      type: "Monitor",
      deviceType: { id, slot: "monitor" as const, hasImage: true, imageVersion: 1, sprite: null },
    });
    for (const rotation of [0, 90, 180, 270]) {
      for (const list of [[mon("m1")], [mon("m1"), mon("m2")]]) {
        const seat = { ...place("s1", "desk.single", 2, 2, rotation), code: "A1" };
        const out = buildDrawList(
          room({ seats: [seat] }),
          occupied,
          manifest,
          { s1: list },
          () => true,
          { presence: { s1: "present" } },
        );
        const boxes = out.ops.flatMap((o) =>
          o.type === "image" ? [{ src: o.src, x: o.x, y: o.y, w: o.w, h: o.h }] : [],
        );
        const found = screens(out);
        expect(boxes, String(rotation)).toHaveLength(list.length);
        expect(found, String(rotation)).toHaveLength(list.length);
        // The screen glow is the drawn rect inset by 2 px (placement.ts `screenRect`): same x range, on its top or bottom edge.
        for (const b of boxes) {
          const same = found.filter(
            (sc) =>
              sc.x === b.x + 2 && sc.w === b.w - 4 && (sc.y === b.y + b.h - 2 || sc.y === b.y + 2),
          );
          expect(same.length, `${rotation} ${b.src}`).toBeGreaterThanOrEqual(1);
        }
      }
    }
  });

  it("unassigned seat unchanged; presence undefined gives the ops of a call without the option", () => {
    const empty = { s1: view() };
    expect(draw({}, ["Monitor"], empty)).toEqual(draw(undefined, ["Monitor"], empty));
    const plain = buildDrawList(room({ seats: [desk] }), occupied, manifest, devices("Monitor"));
    expect(draw(undefined, ["Monitor"])).toEqual(plain);
  });

  const drawIdle = (
    presence: Record<string, "present" | "away">,
    types: string[],
    views: Record<string, SeatView> = occupied,
  ) =>
    buildDrawList(room({ seats: [desk] }), views, manifest, devices(...types), undefined, {
      presence,
      idle: true,
    });

  it("idle option: a present seat is idle with its mode, dir, seed and pixel position; screen ops and bounds unchanged", () => {
    const off = draw({ s1: "present" }, ["Monitor"]);
    const list = drawIdle({ s1: "present" }, ["Monitor"]);
    expect(avatarKeys(list)).toEqual([]);
    expect(list.idle).toHaveLength(1);
    const [seat] = list.idle!;
    expect(seat).toMatchObject({ seatId: "s1", mode: "desk_chair", seed: fnv1a("u"), mask: [] });
    const first = off.ops.find((o) => o.layer === "avatar" && o.type === "frame")!;
    expect(seat.x % 32).toBe(0);
    expect(seat.y % 32).toBe(0);
    expect(first.type).toBe("frame");
    expect(screens(list)).toEqual(screens(off));
    expect(list.bounds).toEqual(off.bounds);
  });

  it("idle option: away and unassigned seats are not idle; a present seat without a monitor is", () => {
    const away = drawIdle({ s1: "away" }, ["Monitor"]);
    expect(away.idle).toEqual([]);
    expect(avatarKeys(away)).toEqual([]);
    expect(drawIdle({}, ["Monitor"], { s1: view() }).idle).toEqual([]);
    const pc = drawIdle({ s1: "present" }, ["PC"]);
    expect(pc.idle).toHaveLength(1);
    expect(avatarKeys(pc)).toEqual([]);
  });

  it("idle off (reduced motion): present seats draw only rest-pose keys and no idle field", () => {
    const list = buildDrawList(
      room({ seats: [desk] }),
      occupied,
      manifest,
      devices("Monitor"),
      undefined,
      {
        presence: { s1: "present" },
        idle: false,
      },
    );
    expect("idle" in list).toBe(false);
    for (const k of avatarKeys(list)) expect(k).not.toMatch(/\.type\.|head\.blink/);
    expect(avatarKeys(list)).not.toEqual([]);
  });

  it("idle option off gives exactly today's list", () => {
    const today = draw({ s1: "present" }, ["Monitor"]);
    const off = buildDrawList(
      room({ seats: [desk] }),
      occupied,
      manifest,
      devices("Monitor"),
      undefined,
      {
        presence: { s1: "present" },
        idle: false,
      },
    );
    expect(off).toEqual(today);
    expect("idle" in off).toBe(false);
  });
});

describe("buildDrawList per seat shape", () => {
  const DESK: SeatShape = { mode: "desk", deskKey: "desk.single", chairKey: null };
  const CHAIR: SeatShape = { mode: "chair", deskKey: null, chairKey: "chair.office" };
  const seatAt = (sprite: string, rotation = 0) => ({
    ...place("s1", sprite, 3, 2, rotation),
    code: "A1",
  });
  const occupied = { s1: view({ state: "occupied", avatarSeed: "u" }) };
  const devices = { s1: [{ type: "Laptop" }] as SeatDevice[] };

  it("explicit Standard shapes give the same draw list as no shapes", () => {
    const l = room({
      seats: [seatAt("desk.single"), { ...seatAt("desk.single", 90), id: "s2", x: 7 }],
    });
    const a = buildDrawList(l, occupied, manifest, devices);
    const b = buildDrawList(l, occupied, manifest, devices, undefined, {
      shapes: { s1: STANDARD_SEAT_SHAPE, s2: STANDARD_SEAT_SHAPE },
    });
    expect(b).toEqual(a);
  });

  it("desk-only seat draws the desk and no chair frame; avatar at the spot; seat box is the desk", () => {
    const list = buildDrawList(
      room({ seats: [seatAt("desk.single")] }),
      occupied,
      manifest,
      {},
      undefined,
      {
        shapes: { s1: DESK },
      },
    );
    expect(frames(list.ops).some((k) => k.startsWith("chair."))).toBe(false);
    expect(frames(list.ops)).toContain("desk.single.s");
    const body = list.ops.find((o) => o.type === "frame" && o.key.startsWith("avatar.body"))!;
    expect(body.y).toBeGreaterThanOrEqual(3 * 32 - 32);
    expect(list.seats[0]).toMatchObject({ w: 64, h: 32 });
  });

  it("chair-only seat draws one chair frame and no desk; no device ops even with seatDevices; seat box is 1x1", () => {
    const list = buildDrawList(
      room({ seats: [seatAt("chair.office", 90)] }),
      occupied,
      manifest,
      devices,
      undefined,
      { shapes: { s1: CHAIR } },
    );
    const keys = frames(list.ops);
    expect(keys.filter((k) => k.startsWith("chair."))).toEqual(["chair.office.e"]);
    expect(keys.some((k) => k.startsWith("desk."))).toBe(false);
    expect(
      keys.some((k) => k.startsWith("device.") || k.startsWith("pc") || k.startsWith("laptop")),
    ).toBe(false);
    expect(list.seats[0]).toMatchObject({ tileX: 3, tileY: 2, w: 32, h: 32 });
    expect(list.unknown).toEqual([]);
  });

  it("the chair uses the catalog row of shape.chairKey (custom art)", () => {
    const lib = libraryItem("chair.office")!;
    const blank = { sprite: null, hasImage: false, imageVersion: 0 };
    const row: LayoutItem = {
      builtinKey: "chair.office",
      name: lib.name,
      group: lib.group,
      w: lib.w,
      h: lib.h,
      kind: lib.kind,
      directional: lib.directional,
      fixedSize: lib.fixedSize,
      art: { n: { ...blank, sprite: "chair.office.e" }, e: blank, s: blank, w: blank },
    };
    const l = room({ seats: [seatAt("desk.single")] });
    const art = { items: [row], shapes: { s1: STANDARD_SEAT_SHAPE } };
    const list = buildDrawList(l, {}, manifest, {}, undefined, art);
    expect(frames(list.ops)).toContain("chair.office.e");
    expect(frames(list.ops)).not.toContain("chair.office.n");
  });

  it("devicesHere: set only on a chair-only seat with devices", () => {
    const run = (sprite: string, shape: SeatShape, dev: SeatDevice[]) =>
      buildDrawList(room({ seats: [seatAt(sprite)] }), {}, manifest, { s1: dev }, undefined, {
        shapes: { s1: shape },
      }).seats[0];
    expect(run("chair.office", CHAIR, [{ type: "Laptop" }]).devicesHere).toBe(true);
    expect("devicesHere" in run("chair.office", CHAIR, [])).toBe(false);
    expect("devicesHere" in run("desk.single", DESK, [{ type: "Laptop" }])).toBe(false);
    expect("devicesHere" in run("desk.single", STANDARD_SEAT_SHAPE, [{ type: "Laptop" }])).toBe(
      false,
    );
  });

  it("overlays per mode: mine tints the seat box tiles, cannot and pending show on every mode", () => {
    const keysFor = (sprite: string, shape: SeatShape, state: SeatView["state"]) =>
      frames(
        buildDrawList(
          room({ seats: [seatAt(sprite)] }),
          { s1: view({ state }) },
          manifest,
          {},
          undefined,
          { shapes: { s1: shape } },
        ).ops,
      ).filter((k) => k.startsWith("state."));
    const modes: [string, SeatShape, number][] = [
      ["desk.single", STANDARD_SEAT_SHAPE, 2],
      ["desk.single", DESK, 2],
      ["chair.office", CHAIR, 1],
    ];
    for (const [sprite, shape, tiles] of modes) {
      expect(keysFor(sprite, shape, "mine")).toEqual([]);
      const tints = buildDrawList(
        room({ seats: [seatAt(sprite)] }),
        { s1: view({ state: "mine" }) },
        manifest,
        {},
        undefined,
        { shapes: { s1: shape } },
      ).ops.filter((o) => o.type === "outline");
      expect(tints).toHaveLength(1);
      expect(tints[0].w * tints[0].h).toBe(tiles * TILE * TILE);
      expect(keysFor(sprite, shape, "cannot")).toEqual(["state.cannot"]);
      expect(keysFor(sprite, shape, "pending")).toEqual(["state.pending"]);
      expect(keysFor(sprite, shape, "empty")).toEqual([]);
    }
  });
});

describe("presence per seat shape", () => {
  const DESK: SeatShape = { mode: "desk", deskKey: "desk.single", chairKey: null };
  const CHAIR: SeatShape = { mode: "chair", deskKey: null, chairKey: "chair.office" };
  const occupied = { s1: view({ state: "occupied", avatarSeed: "u" }) };
  const monitor = { s1: [{ type: "Monitor" }] as SeatDevice[] };
  const draw = (
    sprite: string,
    rotation: number,
    x: number,
    y: number,
    shape: SeatShape | undefined,
    opts: {
      presence?: Record<string, "present" | "away">;
      idle?: boolean;
      waving?: ReadonlySet<string>;
    } = {},
  ) =>
    buildDrawList(
      room({ seats: [{ ...place("s1", sprite, x, y, rotation), code: "A1" }] }),
      occupied,
      manifest,
      monitor,
      undefined,
      { ...opts, shapes: shape ? { s1: shape } : undefined },
    );
  const avatarOps = (list: ReturnType<typeof draw>) =>
    list.ops.filter((o) => o.type === "frame" && o.key.startsWith("avatar."));
  const screens = (list: ReturnType<typeof draw>) => list.ops.filter((o) => o.type === "screen");

  it("seats carry spotX (spot centre) and headY (top of the character's art)", () => {
    const headOf = (list: ReturnType<typeof draw>) => Math.min(...avatarOps(list).map((o) => o.y));
    for (const [list, tileX, tileY] of [
      [draw("desk.single", 0, 3, 2, STANDARD_SEAT_SHAPE), 3, 2],
      [draw("desk.single", 0, 3, 2, DESK), 3, 2],
      [draw("chair.office", 0, 3, 2, CHAIR), 3, 2],
    ] as const) {
      const [seat] = list.seats;
      // The spot is the seat's chair or standing tile: spotX is its centre, headY the art top (above the tile top).
      expect(seat.spotX % TILE).toBe(TILE / 2);
      expect(Math.abs(seat.spotX - (tileX * TILE + TILE / 2))).toBeLessThanOrEqual(2 * TILE);
      expect(seat.headY).toBe(headOf(list));
      expect(seat.headY).toBeLessThan((tileY + 3) * TILE);
    }
    const away = draw("desk.single", 0, 3, 2, DESK, { presence: { s1: "away" } });
    expect(avatarOps(away)).toEqual([]);
    expect(away.seats[0].headY).toBe(headOf(draw("desk.single", 0, 3, 2, DESK)));
    const empty = buildDrawList(
      room({ seats: [{ ...place("s1", "desk.single", 3, 2, 0), code: "A1" }] }),
      { s1: view({ state: "empty", avatarSeed: null }) },
      manifest,
      monitor,
    );
    expect(empty.seats[0].headY % TILE).toBe(0);
  });

  it("standing: set only on desk-only seats", () => {
    expect(draw("desk.single", 0, 3, 2, DESK).seats[0].standing).toBe(true);
    expect("standing" in draw("chair.office", 0, 3, 2, CHAIR).seats[0]).toBe(false);
    expect("standing" in draw("desk.single", 0, 3, 2, STANDARD_SEAT_SHAPE).seats[0]).toBe(false);
    expect("standing" in draw("desk.single", 0, 3, 2, undefined).seats[0]).toBe(false);
  });

  it("occupied avatar per mode: chair-only reuses the Standard avatar at the spot; desk-only stands there (VIS-02)", () => {
    const standard = avatarOps(draw("desk.single", 0, 3, 2, STANDARD_SEAT_SHAPE));
    expect(standard).not.toEqual([]);
    expect(avatarOps(draw("chair.office", 180, 3, 3, CHAIR))).toEqual(standard);
    const desk = avatarOps(draw("desk.single", 0, 3, 2, DESK));
    const bodyOf = (ops: typeof desk) =>
      ops.find((o) => o.type === "frame" && o.key.startsWith("avatar.body."));
    expect(bodyOf(standard)).toMatchObject({ key: "avatar.body.sit.n" });
    expect(bodyOf(desk)).toMatchObject({ key: "avatar.body.stand.n", x: bodyOf(standard)!.x });
  });

  it("waving (SIM-090.2, SIM-090.3): a desk-only seat draws the still wave frame 0, a chair seat facing s the still sitwave frame 0, one facing n keeps its pose, headY is unchanged", () => {
    const waving = new Set(["s1"]);
    const keys = (list: ReturnType<typeof draw>) =>
      avatarOps(list).map((o) => (o.type === "frame" ? o.key : ""));
    const desk = draw("desk.single", 0, 3, 2, DESK, { waving });
    expect(keys(desk)).toContain("avatar.body.wave.s.0");
    expect(keys(desk)).toContain("avatar.shirt.wave.s.0");
    expect(keys(desk).some((k) => k.includes("stand"))).toBe(false);
    expect(desk.seats[0].headY).toBe(draw("desk.single", 0, 3, 2, DESK).seats[0].headY);
    // Facing s: chair.office at rotation 0 (desk.single and chair.office at 180 face n).
    const standard = draw("chair.office", 0, 3, 3, CHAIR, { waving });
    expect(keys(standard)).toContain("avatar.body.sitwave.s.0");
    expect(keys(standard)).toContain("avatar.shirt.sitwave.s.0");
    expect(keys(standard).some((k) => k.includes(".wave.s."))).toBe(false);
    expect(standard.seats[0].headY).toBe(draw("chair.office", 0, 3, 3, CHAIR).seats[0].headY);
    expect(keys(draw("desk.single", 0, 3, 2, DESK))).not.toContain("avatar.body.wave.s.0");
    expect(keys(draw("chair.office", 0, 3, 3, CHAIR))).not.toContain("avatar.body.sitwave.s.0");
    // A back-facing Standard seat keeps its sit keys (badge only).
    const back = draw("chair.office", 180, 3, 3, CHAIR, { waving });
    expect(keys(back)).toEqual(keys(draw("chair.office", 180, 3, 3, CHAIR)));
    expect(keys(back)).toContain("avatar.body.sit.n");
  });

  it("desk-only present with a Monitor: idle entry and one screen op; away: no avatar, no screen, no idle", () => {
    const present = draw("desk.single", 0, 3, 2, DESK, {
      presence: { s1: "present" },
      idle: true,
    });
    expect(present.idle).toHaveLength(1);
    expect(screens(present)).toHaveLength(1);
    const away = draw("desk.single", 0, 3, 2, DESK, { presence: { s1: "away" }, idle: true });
    expect(avatarOps(away)).toEqual([]);
    expect(screens(away)).toEqual([]);
    expect(away.idle).toEqual([]);
  });

  it("chair-only present with a Monitor device: one sitting idle entry (blink, no typing), no screen op; away: chair kept, no avatar", () => {
    const present = draw("chair.office", 180, 3, 3, CHAIR, {
      presence: { s1: "present" },
      idle: true,
    });
    expect(avatarOps(present)).toEqual([]);
    expect(present.idle).toHaveLength(1);
    expect(present.idle![0]).toMatchObject({ seatId: "s1", mode: "chair" });
    expect(screens(present)).toEqual([]);
    const away = draw("chair.office", 180, 3, 3, CHAIR, { presence: { s1: "away" }, idle: true });
    expect(avatarOps(away)).toEqual([]);
    expect(frames(away.ops).some((k) => k.startsWith("chair.office."))).toBe(true);
  });
});

describe("seated draw order and rest poses (VIS-02)", () => {
  const occupied = { s1: view({ state: "occupied", avatarSeed: "u" }) };
  const seatAt = (rotation: number) => ({
    ...place("s1", "desk.single", 3, 3, rotation),
    code: "A1",
  });
  const list = (rotation: number, art: Parameters<typeof buildDrawList>[5] = {}) =>
    buildDrawList(room({ seats: [seatAt(rotation)] }), occupied, manifest, {}, undefined, art);
  const at = (l: ReturnType<typeof list>, test: (o: DrawOp) => boolean) => l.ops.findIndex(test);
  const isAvatar = (o: DrawOp) => o.layer === "avatar" && o.type === "frame";
  const avatarAt = (l: ReturnType<typeof list>) => at(l, isAvatar);
  const deskAt = (l: ReturnType<typeof list>) =>
    at(l, (o) => o.type === "frame" && o.key.startsWith("desk.single."));
  const chairAt = (l: ReturnType<typeof list>) =>
    at(l, (o) => o.type === "frame" && o.key.startsWith("chair."));

  it("a chair facing s draws the character after its chair and before its desk; n after the desk; e/w after all furniture", () => {
    const south = list(180);
    expect(chairAt(south)).toBeGreaterThanOrEqual(0);
    expect(avatarAt(south)).toBeGreaterThan(chairAt(south));
    expect(avatarAt(south)).toBeLessThan(deskAt(south));
    for (const rotation of [0, 90, 270]) {
      const l = list(rotation);
      expect(avatarAt(l)).toBeGreaterThan(deskAt(l));
    }
  });

  it("an idle seat facing s carries its desk (not shadows) as mask; n/e/w and chair-only carry none", () => {
    const idleOf = (rotation: number) =>
      list(rotation, { presence: { s1: "present" }, idle: true }).idle![0];
    const south = idleOf(180);
    expect(south.dir).toBe("s");
    expect(south.mask.length).toBeGreaterThan(0);
    expect(south.mask.some((o) => o.type === "shadow")).toBe(false);
    expect(south.mask.some((o) => o.type === "frame" && o.key.startsWith("desk.single."))).toBe(
      true,
    );
    for (const rotation of [0, 90, 270]) expect(idleOf(rotation).mask).toEqual([]);
    const chairOnly = buildDrawList(
      room({ seats: [{ ...place("s1", "chair.office", 3, 3, 180), code: "A1" }] }),
      occupied,
      manifest,
      {},
      undefined,
      {
        presence: { s1: "present" },
        idle: true,
        shapes: { s1: { mode: "chair", deskKey: null, chairKey: "chair.office" } },
      },
    );
    expect(chairOnly.idle![0]).toMatchObject({ mode: "chair", mask: [] });
  });

  it("a character at an e/w chair uses its own side sit frame (sit.e, sit.w), not the front or a mirror", () => {
    for (const [rotation, key] of [
      [90, "avatar.body.sit.w"],
      [270, "avatar.body.sit.e"],
    ] as const) {
      const l = list(rotation);
      expect(frames(l.ops).filter((k) => k.startsWith("avatar.body."))).toEqual([key]);
    }
  });

  it("an occupied character at an e/w chair uses sit.e when the manifest has it", () => {
    const m = clone();
    m.frames["avatar.body.sit.e"] = m.frames["avatar.body.walk.e.1"];
    const l = buildDrawList(room({ seats: [seatAt(270)] }), occupied, m);
    expect(frames(l.ops)).toContain("avatar.body.sit.e");
    expect(frames(l.ops)).not.toContain("avatar.body.front");
  });

  it("two present seats in one room get different idle seeds", () => {
    const l = buildDrawList(
      room({
        seats: [seatAt(0), { ...place("s2", "desk.single", 7, 3, 0), code: "A2" }],
      }),
      { s1: occupied.s1, s2: view({ state: "occupied", avatarSeed: "v" }) },
      manifest,
      {},
      undefined,
      { presence: { s1: "present", s2: "present" }, idle: true },
    );
    expect(new Set(l.idle!.map((i) => i.seed)).size).toBe(2);
  });

  it("per seat shape: desk-only present seats stand (idle, mode desk); idle off draws the stand chain; chair-only draws sit", () => {
    const m = clone();
    m.frames["avatar.body.stand.n"] = m.frames["avatar.body.walk.e.0"];
    const shaped = (shape: SeatShape, sprite: string, idle: boolean) =>
      buildDrawList(
        room({ seats: [{ ...place("s1", sprite, 3, 3, 0), code: "A1" }] }),
        occupied,
        m,
        {},
        undefined,
        { presence: { s1: "present" }, idle, shapes: { s1: shape } },
      );
    const DESK: SeatShape = { mode: "desk", deskKey: "desk.single", chairKey: null };
    const on = shaped(DESK, "desk.single", true);
    expect(on.idle![0]).toMatchObject({ mode: "desk", dir: "n" });
    const off = shaped(DESK, "desk.single", false);
    expect(frames(off.ops)).toContain("avatar.body.stand.n");
    const CHAIR: SeatShape = { mode: "chair", deskKey: null, chairKey: "chair.office" };
    const chair = shaped(CHAIR, "chair.office", false);
    expect(frames(chair.ops).filter((k) => k.startsWith("avatar.body."))).toEqual([
      "avatar.body.sit.s",
    ]);
  });

  it("idle off: no type.* or head.blink.* key even when the manifest has them", () => {
    const m = clone();
    m.frames["avatar.body.type.n.1"] = m.frames["avatar.body.back"];
    m.frames["avatar.head.blink.n"] = m.frames["avatar.body.back"];
    const l = buildDrawList(room({ seats: [seatAt(0)] }), occupied, m, {}, undefined, {
      presence: { s1: "present" },
      idle: false,
    });
    for (const k of frames(l.ops)) expect(k).not.toMatch(/\.type\.|head\.blink/);
    expect("idle" in l).toBe(false);
  });
});

describe("ambient items (GAME-009)", () => {
  const blank = { sprite: null, hasImage: false, imageVersion: 0 };
  const rowOf = (key: string, s: Partial<LayoutItem["art"]["s"]> = {}): LayoutItem => {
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
      art: { n: blank, e: blank, s: { ...blank, ...s }, w: blank },
    };
  };
  const mugRoom = room({ fixtures: [place("mug", "prop.mug", 2, 2)] });
  const mugOp = (ops: DrawOp[]) => ops.find((o) => o.type === "frame" && o.key === "prop.mug")!;
  const desk = { ...place("s1", "desk.single", 2, 2), code: "A1" };
  const occupied = { s1: view({ state: "occupied", avatarSeed: "u" }) };
  const seatList = (
    m: SpriteManifest,
    presence: Record<string, "present" | "away"> | undefined,
    ambient: boolean | undefined,
    types = ["Monitor"],
  ) =>
    buildDrawList(
      room({ seats: [desk] }),
      occupied,
      m,
      { s1: types.map((type) => ({ type })) },
      undefined,
      { presence, ambient },
    );
  const withAnimStates = () => {
    const m = clone();
    const key = (
      seatList(m, { s1: "present" }, false).ops.find(
        (o) => o.type === "frame" && o.key.startsWith("device.monitor."),
      ) as { key: string }
    ).key;
    m.frames[`${key}.on`] = { ...m.frames[key], w: m.frames[key].w + 1 };
    m.frames[key].states = { on: `${key}.on` };
    return { m, key };
  };

  it("AC1: without `ambient` the list is deep-equal with and without anim in the manifest (states.on is static, tested below)", () => {
    const plain = clone();
    for (const f of Object.values(plain.frames)) {
      delete f.anim;
      delete f.states;
    }
    // `states.on` is a static state (it stays under reduced motion), so only anim is added here.
    const m = clone();
    m.frames["device.monitor.s"].anim = {
      mode: "over",
      frames: ["fx.steam.0", "fx.steam.1"],
      ms: 250,
    };
    for (const presence of [{ s1: "present" as const }, { s1: "away" as const }, undefined]) {
      expect(seatList(m, presence, undefined)).toEqual(seatList(plain, presence, undefined));
      expect(seatList(m, presence, false)).toEqual(seatList(plain, presence, undefined));
    }
    expect(buildDrawList(mugRoom, {}, manifest)).toEqual(buildDrawList(mugRoom, {}, plain));
  });

  it("no `ambient` option (editor, thumbnails, sign-in scene): no ambient items even with presence and anim in the manifest", () => {
    expect("ambient" in seatList(manifest, { s1: "present" }, undefined)).toBe(false);
    expect("ambient" in buildDrawList(mugRoom, {}, manifest)).toBe(false);
  });

  it("ambient:false gives no `ambient` field; the static mug and screen op stay", () => {
    const list = seatList(manifest, { s1: "present" }, false);
    expect("ambient" in list).toBe(false);
    expect(list.ops.filter((o) => o.type === "screen")).toHaveLength(1);
    expect(
      mugOp(buildDrawList(mugRoom, {}, manifest, {}, undefined, { ambient: false }).ops),
    ).toBeDefined();
  });

  it("ambient:true: a mug fixture gives one over item at its op top-left + offset, seed fnv1a(id); the static mug op stays", () => {
    const list = buildDrawList(mugRoom, {}, manifest, {}, undefined, { ambient: true });
    const op = mugOp(list.ops);
    const anim = manifest.frames["prop.mug"].anim!;
    expect(anim.mode).toBe("over");
    expect(list.ambient).toEqual([
      {
        kind: "frames",
        id: "mug",
        seed: fnv1a("mug"),
        ms: anim.ms,
        n: 3,
        keys: ["fx.steam.0", "fx.steam.1", "fx.steam.2"],
        x: op.x + anim.offset![0],
        y: op.y + anim.offset![1],
        baseY: 3 * TILE,
      },
    ]);
    expect(list.ops).toEqual(buildDrawList(mugRoom, {}, manifest).ops);
  });

  it("ambient:true: a catalog row with custom image art, or a row remapped to a key without anim, gives no item; a row remapped to `prop.mug` animates", () => {
    const at = (items: LayoutItem[], sprite = "prop.mug", image?: () => { w: number; h: number }) =>
      buildDrawList(room({ fixtures: [place("f", sprite, 2, 2)] }), {}, manifest, {}, undefined, {
        ambient: true,
        items,
        image,
      }).ambient!;
    expect(
      at([rowOf("prop.mug", { hasImage: true, imageVersion: 1 })], "prop.mug", () => ({
        w: 32,
        h: 32,
      })),
    ).toEqual([]);
    expect(at([rowOf("prop.mug", { sprite: "prop.papers" })])).toEqual([]);
    expect(at([rowOf("prop.papers", { sprite: "prop.mug" })], "prop.papers")).toHaveLength(1);
  });

  it("ambient:true: an anim whose frame is missing from the manifest gives no item", () => {
    const m = clone();
    delete m.frames["fx.steam.1"];
    const list = buildDrawList(mugRoom, {}, m, {}, undefined, { ambient: true });
    expect(list.ambient).toEqual([]);
    expect(mugOp(list.ops)).toBeDefined();
  });

  it("ambient:true: mode `replace` is ignored this ticket (base drawn static, no item)", () => {
    const m = clone();
    m.frames["prop.mug"].anim = { mode: "replace", frames: ["prop.mug", "fx.steam.0"], ms: 250 };
    const list = buildDrawList(mugRoom, {}, m, {}, undefined, { ambient: true });
    expect(list.ambient).toEqual([]);
    expect(list.ops).toEqual(buildDrawList(mugRoom, {}, m).ops);
  });

  it("present seat: screen op per monitor plus one pulse ambient item each; away/undefined presence: neither", () => {
    const list = seatList(manifest, { s1: "present" }, true, ["Monitor", "Monitor"]);
    const screens = list.ops.flatMap((o) => (o.type === "screen" ? [o] : []));
    expect(screens).toHaveLength(2);
    const pulses = list.ambient!.filter((i) => i.kind === "pulse");
    expect(pulses).toHaveLength(2);
    pulses.forEach((p, i) => {
      expect([p.x, p.y, (p as { w: number }).w, (p as { h: number }).h]).toEqual([
        screens[i].x,
        screens[i].y,
        screens[i].w,
        screens[i].h,
      ]);
      expect([p.ms, p.n, p.seed]).toEqual([500, 2, fnv1a(`s1:screen:${i}`)]);
    });
    for (const presence of [{ s1: "away" as const }, undefined]) {
      const l = seatList(manifest, presence, true);
      expect(l.ambient!.filter((i) => i.kind === "pulse")).toEqual([]);
      expect(l.ops.some((o) => o.type === "screen")).toBe(false);
    }
  });

  it("states.on (fixture manifest): a present seat draws the on frame instead of the base and emits no screen op or pulse; an away seat draws the base", () => {
    const { m, key } = withAnimStates();
    const present = seatList(m, { s1: "present" }, true);
    const keys = frames(present.ops);
    expect(keys).toContain(`${key}.on`);
    expect(keys).not.toContain(key);
    expect(present.ops.some((o) => o.type === "screen")).toBe(false);
    expect(present.ambient!.filter((i) => i.kind === "pulse")).toEqual([]);
    const away = frames(seatList(m, { s1: "away" }, true).ops);
    expect(away).toContain(key);
    expect(away).not.toContain(`${key}.on`);
  });
});

describe("buildDrawList depth (GAME-029)", () => {
  const seatAt = (x: number, y: number, rotation: number) => ({
    ...place("s1", "desk.single", x, y, rotation),
    code: "A1",
  });
  const mine = { s1: view({ state: "mine", avatarSeed: "u" }) };
  const pending = { s1: view({ state: "pending", avatarSeed: null }) };
  const depth = (
    layout: RoomLayout,
    views: Record<string, SeatView> = {},
    art: Parameters<typeof buildDrawList>[5] = {},
    devices: Record<string, SeatDevice[]> = {},
  ) => buildDrawList(layout, views, manifest, devices, undefined, { ...art, depth: true });
  const keyOf = (o: { op: DrawOp }) => (o.op.type === "frame" ? o.op.key : o.op.type);

  it("no occluders or top without art.depth", () => {
    const layout = room({ seats: [seatAt(2, 2, 0)], fixtures: [place("w", "wall.top", 5, 1)] });
    const plain = buildDrawList(layout, mine, manifest);
    expect("occluders" in plain).toBe(false);
    expect("top" in plain).toBe(false);
    const withDepth = depth(layout, mine);
    expect(withDepth.ops).toEqual(plain.ops);
    expect(withDepth.occluders!.length).toBeGreaterThan(0);
  });

  it("desk and on-desk device ops get baseY = (front row + 1) x TILE (a device uses its host row)", () => {
    const list = depth(room({ seats: [seatAt(2, 2, 0)] }), {}, {}, { s1: [{ type: "Monitor" }] });
    const desk = list.occluders!.filter((o) => keyOf(o).startsWith("desk.single."));
    const monitor = list.occluders!.filter((o) => keyOf(o).startsWith("device.monitor."));
    expect(desk.length).toBeGreaterThan(0);
    expect(monitor.length).toBeGreaterThan(0);
    for (const o of [...desk, ...monitor]) expect(o.baseY).toBe(3 * TILE);
    const tall = depth(room({ seats: [seatAt(2, 2, 90)] }));
    for (const o of tall.occluders!.filter((o) => keyOf(o).startsWith("desk.single."))) {
      expect(o.baseY).toBe(4 * TILE);
    }
  });

  it("floor, shadow, screen and outline ops and floor-layer items are never occluders", () => {
    const layout = room({
      floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 12, h: 8 }],
      seats: [seatAt(2, 2, 0)],
      fixtures: [place("p", "plant.large", 8, 3)],
    });
    const list = depth(
      layout,
      mine,
      { presence: { s1: "present" } },
      { s1: [{ type: "Monitor" }] },
    );
    expect(list.ops.some((o) => o.type === "shadow")).toBe(true);
    expect(list.ops.some((o) => o.type === "screen")).toBe(true);
    expect(list.ops.some((o) => o.type === "outline")).toBe(true);
    expect(list.occluders!.length).toBeGreaterThan(0);
    for (const o of list.occluders!) {
      expect(["shadow", "screen", "outline"]).not.toContain(o.op.type);
      expect(["floor", "shadow", "overlay"]).not.toContain(o.op.layer);
    }
  });

  it("a wall-layer fixture is an occluder at its front row", () => {
    const list = depth(room({ fixtures: [place("w", "wall.top", 5, 1)] }));
    expect(list.occluders!.map((o) => [keyOf(o), o.baseY])).toEqual([["wall.top", 2 * TILE]]);
  });

  it("a seated character on the static layer (idle off) is an occluder at its chair row", () => {
    const avatarBase = (rotation: number) => {
      const list = depth(room({ seats: [seatAt(3, 3, rotation)] }), mine, {
        presence: { s1: "present" },
      });
      return list.occluders!.filter((o) => o.op.layer === "avatar").map((o) => o.baseY);
    };
    // A desk facing s has its chair on row 4, one facing n has it on row 2 (the character is drawn behind the desk).
    const south = avatarBase(0);
    const north = avatarBase(180);
    expect(south.length).toBeGreaterThan(0);
    expect(new Set(south)).toEqual(new Set([5 * TILE]));
    expect(north.length).toBeGreaterThan(0);
    expect(new Set(north)).toEqual(new Set([3 * TILE]));
    const idle = depth(room({ seats: [seatAt(3, 3, 0)] }), mine, {
      presence: { s1: "present" },
      idle: true,
    });
    expect(idle.occluders!.some((o) => o.op.layer === "avatar")).toBe(false);
  });

  it("a custom image item is an image occluder with its footprint baseY", () => {
    const blank = { sprite: null, hasImage: false, imageVersion: 0 };
    const lib = libraryItem("plant.large")!;
    const row: LayoutItem = {
      builtinKey: "plant.large",
      name: lib.name,
      group: lib.group,
      w: lib.w,
      h: lib.h,
      kind: lib.kind,
      directional: lib.directional,
      fixedSize: lib.fixedSize,
      art: { n: blank, e: blank, s: { sprite: null, hasImage: true, imageVersion: 2 }, w: blank },
    };
    const list = depth(
      room({ fixtures: [place("f", "plant.large", 3, 3)] }),
      {},
      {
        items: [row],
        image: () => ({ w: 32, h: 64 }),
      },
    );
    const image = list.occluders!.filter((o) => o.op.type === "image");
    expect(image).toHaveLength(1);
    expect(image[0].baseY).toBe(4 * TILE);
    expect((image[0].op as { h: number }).h).toBe(64);
  });

  it("top holds the mine outline and state overlay frames, not screen ops", () => {
    const list = depth(
      room({ seats: [seatAt(2, 2, 0)] }),
      mine,
      { presence: { s1: "present" } },
      {
        s1: [{ type: "Monitor" }],
      },
    );
    expect(list.top!.map((o) => o.type)).toEqual(["outline"]);
    const state = depth(room({ seats: [seatAt(2, 2, 0)] }), pending);
    expect(state.top!.length).toBeGreaterThan(0);
    for (const op of state.top!) {
      expect(op.type).toBe("frame");
      expect(op.layer).toBe("overlay");
      expect(state.ops).toContain(op);
    }
  });

  it("ambient items carry baseY (steam = host row, pulse = desk front row)", () => {
    const steam = depth(
      room({ fixtures: [place("mug", "prop.mug", 2, 2)] }),
      {},
      { ambient: true },
    );
    expect(steam.ambient!.map((a) => a.baseY)).toEqual([3 * TILE]);
    const seat = depth(
      room({ seats: [seatAt(2, 2, 90)] }),
      { s1: view({ state: "occupied", avatarSeed: "u" }) },
      { presence: { s1: "present" }, ambient: true },
      { s1: [{ type: "Monitor" }] },
    );
    const pulse = seat.ambient!.filter((a) => a.kind === "pulse");
    expect(pulse.length).toBeGreaterThan(0);
    for (const a of pulse) expect(a.baseY).toBe(4 * TILE);
  });
});

describe("set art (SIM-111.3)", () => {
  const blank = { sprite: null, hasImage: false, imageVersion: 0 };
  const rowOf = (key: string): LayoutItem => {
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
      art: { n: blank, e: blank, s: blank, w: blank },
    };
  };
  const items = [rowOf("desk.single"), rowOf("chair.office")];
  const seatAt = (sprite: string, rotation = 0) => ({
    ...place("s1", sprite, 4, 3, rotation),
    code: "A1",
  });
  const allArt = (): SeatArtRef => {
    const art = emptySetArt();
    for (const d of ["n", "e", "s", "w"] as const) {
      art.desk[d] = { hasImage: true, imageVersion: 3 };
      art.chair[d] = { hasImage: true, imageVersion: 4 };
    }
    return { setId: "set-1", art };
  };
  const size = (id: string) => (id.includes("|desk|") ? { w: 64, h: 32 } : { w: 32, h: 32 });
  const sizeRot = (id: string) => (id.includes("|desk|") ? { w: 32, h: 64 } : { w: 32, h: 32 });
  const srcs = (ops: DrawOp[]) => ops.flatMap((o) => (o.type === "image" ? [o.src] : []));

  it("desk_chair seat: desk and chair ops use the set images, for rotations 0/90/180/270", () => {
    for (const rotation of [0, 90, 180, 270] as const) {
      const dir = ROTATION_TO_DIR[rotation];
      const list = buildDrawList(
        room({ seats: [seatAt("desk.single", rotation)] }),
        {},
        manifest,
        {},
        undefined,
        {
          items,
          shapes: { s1: STANDARD_SEAT_SHAPE },
          seatArt: { s1: allArt() },
          setImage: rotation % 180 ? sizeRot : size,
        },
      );
      expect(srcs(list.ops).sort()).toEqual(
        [
          setImageId("set-1", "desk", dir),
          setImageId("set-1", "chair", seatChairArtDir(rotation)),
        ].sort(),
      );
    }
  });

  it("the chair dir drawn equals seatChairArtDir(rotation) for all rotations (preload and draw agree)", () => {
    for (const rotation of [0, 90, 180, 270] as const) {
      const asked: string[] = [];
      buildDrawList(
        room({ seats: [seatAt("desk.single", rotation)] }),
        {},
        manifest,
        {},
        undefined,
        {
          items,
          seatArt: { s1: allArt() },
          setImage: (id) => {
            asked.push(id);
            return null;
          },
        },
      );
      expect(asked).toContain(setImageId("set-1", "chair", seatChairArtDir(rotation)));
    }
  });

  it("chair-only seat: the anchor uses the chair role", () => {
    const CHAIR: SeatShape = { mode: "chair", deskKey: null, chairKey: "chair.office" };
    const list = buildDrawList(
      room({ seats: [seatAt("chair.office", 90)] }),
      {},
      manifest,
      {},
      undefined,
      {
        items,
        shapes: { s1: CHAIR },
        seatArt: { s1: allArt() },
        setImage: size,
      },
    );
    expect(srcs(list.ops)).toEqual([setImageId("set-1", "chair", "e")]);
  });

  it("desk-only set: chair art is ignored", () => {
    const DESK: SeatShape = { mode: "desk", deskKey: "desk.single", chairKey: null };
    const list = buildDrawList(
      room({ seats: [seatAt("desk.single")] }),
      {},
      manifest,
      {},
      undefined,
      {
        items,
        shapes: { s1: DESK },
        seatArt: { s1: allArt() },
        setImage: size,
      },
    );
    expect(srcs(list.ops)).toEqual([setImageId("set-1", "desk", "s")]);
  });

  it("a wrong-size set desk image draws the item art", () => {
    const list = buildDrawList(
      room({ seats: [seatAt("desk.single")] }),
      {},
      manifest,
      {},
      undefined,
      {
        items,
        seatArt: { s1: allArt() },
        setImage: (id) => (id.includes("|desk|") ? { w: 64, h: 200 } : null),
      },
    );
    expect(srcs(list.ops)).toEqual([]);
    expect(frames(list.ops)).toContain("desk.single.s");
  });

  it("Standard seats with no seatArt, an empty seatArt, and a Standard set whose art has no image give a toEqual draw list", () => {
    const l = room({
      seats: [seatAt("desk.single"), { ...seatAt("desk.single", 90), id: "s2", x: 8 }],
    });
    const plain = buildDrawList(l, {}, manifest, {}, undefined, { items });
    for (const seatArt of <Record<string, SeatArtRef>[]>[
      {},
      { s1: { setId: "std", art: emptySetArt() }, s2: { setId: "std", art: emptySetArt() } },
    ]) {
      expect(buildDrawList(l, {}, manifest, {}, undefined, { items, seatArt })).toEqual(plain);
    }
  });

  it("the setImage callback is never called when no set has an image", () => {
    let calls = 0;
    buildDrawList(room({ seats: [seatAt("desk.single")] }), {}, manifest, {}, undefined, {
      items,
      seatArt: { s1: { setId: "std", art: emptySetArt() } },
      setImage: () => {
        calls++;
        return null;
      },
    });
    expect(calls).toBe(0);
  });
});

describe("jukebox draw list (SIM-156)", () => {
  const withJukebox = room({ fixtures: [place("j", "jukebox", 3, 2)] });
  const run = (art: Parameters<typeof buildDrawList>[5]) =>
    buildDrawList(withJukebox, {}, manifest, {}, undefined, art);
  const lit = (l: ReturnType<typeof run>) => l.ops.filter((o) => o.type === "screen");

  it("list.jukebox is the footprint box with art.jukebox, absent without, null in a room without one", () => {
    expect(run({ jukebox: { playing: false } }).jukebox).toEqual({
      x: 3 * TILE,
      y: 2 * TILE,
      w: TILE,
      h: TILE,
    });
    expect(run({}).jukebox).toBeUndefined();
    expect(
      buildDrawList(room(), {}, manifest, {}, undefined, { jukebox: { playing: true } }).jukebox,
    ).toBeNull();
  });

  it("playing adds the lit screen op; a pulse only with ambient on", () => {
    expect(lit(run({ jukebox: { playing: false } }))).toEqual([]);
    expect(lit(run({ jukebox: { playing: true } }))).toHaveLength(1);
    expect(run({ jukebox: { playing: true } }).ambient).toBeUndefined();
    const on = run({ jukebox: { playing: true }, ambient: true });
    expect(on.ambient?.filter((a) => a.kind === "pulse")).toHaveLength(1);
    expect(run({ jukebox: { playing: false }, ambient: true }).ambient ?? []).toEqual([]);
  });
});

describe("kiosk draw list (SIM-219)", () => {
  const withKiosk = room({ fixtures: [place("k", "kiosk.lottery", 3, 2)] });
  const run = (art: Parameters<typeof buildDrawList>[5]) =>
    buildDrawList(withKiosk, {}, manifest, {}, undefined, art);

  it("list.kiosk is the footprint box with art.kiosk, absent without, null in a room without one; ops unchanged", () => {
    const box = run({ kiosk: true }).kiosk;
    expect(box).toMatchObject({ x: 3 * TILE, y: 2 * TILE });
    expect(box!.w).toBeGreaterThan(0);
    expect(box!.h).toBeGreaterThan(0);
    expect(run({}).kiosk).toBeUndefined();
    expect(buildDrawList(room(), {}, manifest, {}, undefined, { kiosk: true }).kiosk).toBeNull();
    expect(run({ kiosk: true }).ops).toEqual(run({}).ops);
  });
});

describe("pet arena draw list (SIM-265)", () => {
  const withArena = room({ fixtures: [place("a", "arena.pet", 3, 2)] });
  const run = (art: Parameters<typeof buildDrawList>[5]) =>
    buildDrawList(withArena, {}, manifest, {}, undefined, art);

  it("list.arena only with art.arena, null without an arena, ops unchanged", () => {
    expect(run({ arena: true }).arena).toEqual({ x: 96, y: 64, w: 96, h: 64 });
    expect(run({}).arena).toBeUndefined();
    expect(buildDrawList(room(), {}, manifest, {}, undefined, { arena: true }).arena).toBeNull();
    expect(run({ arena: true }).ops).toEqual(run({}).ops);
  });
});

describe("hiddenPets (GAM-11)", () => {
  const seatAt = (id: string, x: number) => ({
    ...place(id, "desk.single", x, 2),
    code: id.toUpperCase(),
  });
  const layout = room({ seats: [seatAt("s1", 2), seatAt("s2", 6)] });
  const views = {
    s1: view({ state: "occupied", avatarSeed: "u1", pet: "pet.shiba" }),
    s2: view({ state: "occupied", avatarSeed: "u2", pet: "pet.butterfly" }),
  };
  const run = (hiddenPets?: ReadonlySet<string>, idle = false) =>
    buildDrawList(layout, views, manifest, {}, undefined, {
      presence: { s1: "present", s2: "present" },
      pets: true,
      depth: true,
      idle,
      hiddenPets,
    });
  const petOps = (l: ReturnType<typeof run>) =>
    frames(l.ops).filter((k) => k.startsWith("pet.") && k !== "pet.shadow");

  it("an empty set gives the same output", () => {
    expect(run(new Set())).toEqual(run());
  });

  it("the static pet and Butterfly go; petRests and bounds stay", () => {
    const all = run();
    const none = run(new Set(["u1", "u2"]));
    expect(petOps(all)).toHaveLength(2);
    expect(petOps(none)).toEqual([]);
    expect(petOps(run(new Set(["u2"]))).every((k) => k.startsWith("pet.shiba."))).toBe(true);
    expect(none.petRests).toEqual(all.petRests);
    expect(none.bounds).toEqual(all.bounds);
    expect(none.occluders!.length).toBeLessThan(all.occluders!.length);
  });

  it("list.pets is unchanged with idle animation on", () => {
    expect(run(new Set(["u1"]), true).pets).toEqual(run(undefined, true).pets);
  });
});

describe("SIM-178 decor drawing", () => {
  it("the rug draws on the floor layer above the zone floor and below every shadow and furniture op; with depth it adds no occluder", () => {
    const layout = room({
      floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 12, h: 8 }],
      fixtures: [place("t", "table.coffee", 4, 3), place("r", "rug", 3, 3)],
    });
    const list = buildDrawList(layout, {}, manifest, {}, undefined, { depth: true });
    const idx = (k: string) => list.ops.findIndex((o) => o.type === "frame" && o.key === k);
    expect(idx("floor.wood")).toBeGreaterThanOrEqual(0);
    expect(idx("rug")).toBeGreaterThan(idx("floor.wood"));
    expect(list.ops[idx("rug")]!.layer).toBe("floor");
    const firstAbove = list.ops.findIndex((o) => o.layer !== "floor" && o.layer !== "wall");
    expect(idx("rug")).toBeLessThan(firstAbove);
    expect(idx("table.coffee")).toBeGreaterThan(idx("rug"));
    expect((list.occluders ?? []).some((o) => o.op.type === "frame" && o.op.key === "rug")).toBe(
      false,
    );
  });

  it("picture.wall draws picture.wall.<s,w,n,e> at rotation 0/90/180/270", () => {
    const want = {
      0: "picture.wall.s",
      90: "picture.wall.e",
      180: "picture.wall.n",
      270: "picture.wall.w",
    };
    for (const [r, key] of Object.entries(want)) {
      const list = buildDrawList(
        room({ fixtures: [place("p", "picture.wall", 3, 3, Number(r))] }),
        {},
        manifest,
      );
      expect(frames(list.ops), r).toContain(key);
    }
  });
});

describe("SIM-255 tet decor drawing", () => {
  const draw = (sprite: string) =>
    buildDrawList(room({ fixtures: [place("t", sprite, 3, 4)] }), {}, manifest, {}, undefined, {
      depth: true,
    });

  it.each(["decor.tet.mai", "decor.tet.dao"])(
    "%s at (3,4) draws at x 96, y 4*32-64, 64x128; its occluder baseY is 6*32",
    (key) => {
      const list = draw(key);
      const op = list.ops.find((o) => o.type === "frame" && o.key === key);
      expect(op).toMatchObject({ layer: "furniture", x: 96, y: 4 * 32 - 64, w: 64, h: 128 });
      expect(list.occluders!.map((o) => o.baseY)).toEqual([6 * 32]);
    },
  );

  it("decor.tet.quat draws 32x48 with a 16 px overhang, baseY 5*32", () => {
    const list = draw("decor.tet.quat");
    const op = list.ops.find((o) => o.type === "frame" && o.key === "decor.tet.quat");
    expect(op).toMatchObject({ layer: "furniture", x: 96, y: 4 * 32 - 16, w: 32, h: 48 });
    expect(list.occluders!.map((o) => o.baseY)).toEqual([5 * 32]);
  });
});

describe("SIM-255.1 tet decor drawing", () => {
  const draw = (fixtures: Placement[], floors: RoomLayout["floors"] = []) =>
    buildDrawList(room({ fixtures, floors }), {}, manifest, {}, undefined, { depth: true });
  const views = [
    [0, "s"],
    [90, "e"],
    [180, "n"],
    [270, "w"],
  ] as const;

  it.each(["decor.tet.lantern", "decor.tet.caudoi"])(
    "%s at (3,3) draws its view at x 96, y 96, 32x32 and paints after a wall on the same tile",
    (sprite) => {
      for (const [rotation, dir] of views) {
        const list = draw([place("wall", "wall.face", 3, 3), place("t", sprite, 3, 3, rotation)]);
        const order = frames(list.ops);
        const key = `${sprite}.${dir}`;
        expect(
          list.ops.find((o) => o.type === "frame" && o.key === key),
          key,
        ).toMatchObject({ x: 96, y: 96, w: 32, h: 32 });
        expect(order.indexOf(key), key).toBeGreaterThan(order.indexOf("wall.face"));
      }
    },
  );

  it.each(["floor.tet.red", "floor.tet.blossom"])(
    "a %s zone repeats its frame on every tile",
    (key) => {
      const list = draw([], [{ sprite: key, x: 1, y: 1, w: 3, h: 2 }]);
      const at = list.ops.flatMap((o) => (o.type === "frame" && o.key === key ? [[o.x, o.y]] : []));
      expect(at.sort((a, b) => a[1]! - b[1]! || a[0]! - b[0]!)).toEqual([
        [32, 32],
        [64, 32],
        [96, 32],
        [32, 64],
        [64, 64],
        [96, 64],
      ]);
    },
  );
});

describe("SIM-250 xmas decor drawing", () => {
  it("a tree at (3,4) draws decor.xmas.tree at x 96, y 4*32-64, 64x128 on the furniture layer; its occluder baseY is 6*32; the shadow strip sits at 6*32-1", () => {
    const list = buildDrawList(
      room({ fixtures: [place("t", "decor.xmas.tree", 3, 4)] }),
      {},
      manifest,
      {},
      undefined,
      {
        depth: true,
      },
    );
    const op = list.ops.find((o) => o.type === "frame" && o.key === "decor.xmas.tree");
    expect(op).toMatchObject({ layer: "furniture", x: 96, y: 4 * 32 - 64, w: 64, h: 128 });
    const occ = list.occluders!.filter(
      (o) => o.op.type === "frame" && o.op.key === "decor.xmas.tree",
    );
    expect(occ.map((o) => o.baseY)).toEqual([6 * 32]);
    expect(list.ops.find((o) => o.type === "shadow")).toMatchObject({ y: 6 * 32 - 1 });
  });

  it("a figure at (3,4) draws 32x48 one row of headroom up, baseY 5*32", () => {
    const list = buildDrawList(
      room({ fixtures: [place("s", "decor.xmas.santa", 3, 4)] }),
      {},
      manifest,
      {},
      undefined,
      {
        depth: true,
      },
    );
    const op = list.ops.find((o) => o.type === "frame" && o.key === "decor.xmas.santa");
    expect(op).toMatchObject({ layer: "furniture", x: 96, y: 4 * 32 - 16, w: 32, h: 48 });
    expect(list.occluders!.map((o) => o.baseY)).toEqual([5 * 32]);
  });
});

describe("SIM-297 Tết corner drawing", () => {
  it("at (3,4) draws scene.tet 96x128 from y 4*32-64, with no shadow; its occluder line is 6*32", () => {
    const list = buildDrawList(
      room({ fixtures: [place("t", "scene.tet", 3, 4)] }),
      {},
      manifest,
      {},
      undefined,
      { depth: true },
    );
    const op = list.ops.find((o) => o.type === "frame" && o.key === "scene.tet");
    expect(op).toMatchObject({ layer: "furniture", x: 96, y: 4 * 32 - 64, w: 96, h: 128 });
    expect(list.ops.find((o) => o.type === "shadow")).toBeUndefined();
    expect(list.occluders!.map((o) => o.baseY)).toEqual([6 * 32]);
  });
});

describe("SIM-300 Tết bamboo bench drawing", () => {
  it("at (3,4) draws scene.tet.bench 96x128 from y 4*32-64, with no shadow; its occluder line is 6*32", () => {
    const list = buildDrawList(
      room({ fixtures: [place("t", "scene.tet.bench", 3, 4)] }),
      {},
      manifest,
      {},
      undefined,
      { depth: true },
    );
    const op = list.ops.find((o) => o.type === "frame" && o.key === "scene.tet.bench");
    expect(op).toMatchObject({ layer: "furniture", x: 96, y: 4 * 32 - 64, w: 96, h: 128 });
    expect(list.ops.find((o) => o.type === "shadow")).toBeUndefined();
    expect(list.occluders!.map((o) => o.baseY)).toEqual([6 * 32]);
  });
});

describe("pets at rest (GAME-040)", () => {
  const seat = { ...place("s1", "desk.single", 4, 3), code: "A1" };
  const peopleViews = (pet?: string): Record<string, SeatView> => ({
    s1: view({ state: "occupied", avatarSeed: "m1", ...(pet ? { pet } : {}) }),
  });
  const draw = (
    views: Record<string, SeatView>,
    art: Parameters<typeof buildDrawList>[5] = {},
    layout: RoomLayout = room({ seats: [seat] }),
  ) => buildDrawList(layout, views, manifest, {}, undefined, art);
  const petFrames = (l: ReturnType<typeof draw>) =>
    l.ops.flatMap((o) => (o.type === "frame" && o.key.startsWith("pet.") ? [o] : []));
  const present = { s1: "present" as const };

  it("pets off (editor path): a view with a pet draws the same ops as one without, and no pets key", () => {
    const withPet = draw(peopleViews("pet.shiba"), { presence: present, idle: true, depth: true });
    const without = draw(peopleViews(), { presence: present, idle: true, depth: true });
    expect(withPet).toEqual(without);
    expect(withPet).not.toHaveProperty("pets");
    expect(draw(peopleViews("pet.shiba"))).toEqual(draw(peopleViews()));
  });

  it("pets on but no view has a pet: the same list as pets off", () => {
    const art = { presence: present, depth: true };
    expect(draw(peopleViews(), { ...art, pets: true })).toEqual(draw(peopleViews(), art));
    const idleArt = { ...art, idle: true };
    expect(draw(peopleViews(), { ...idleArt, pets: true })).toEqual({
      ...draw(peopleViews(), idleArt),
      pets: [],
    });
  });

  it("idle path: pets has the rest entry beside the chair and no static pet ops", () => {
    const list = draw(peopleViews("pet.shiba"), { presence: present, idle: true, pets: true });
    expect(petFrames(list)).toEqual([]);
    const [chair] = list.idle!;
    expect(list.pets).toHaveLength(1);
    const [p] = list.pets!;
    expect(p).toMatchObject({ seatId: "s1", memberId: "m1", prefix: "pet.shiba", dx: 0 });
    expect(Math.abs(p.tileX - chair.x / TILE) + Math.abs(p.tileY - chair.y / TILE)).toBe(1);
    expect([p.x, p.y]).toEqual([chair.x / TILE, chair.y / TILE]);
  });

  it("static path (idle off, the reduced-motion path): shadow and sit ops at the rest tile, no pets field", () => {
    const list = draw(peopleViews("pet.shiba"), { presence: present, pets: true, depth: true });
    expect(list).not.toHaveProperty("pets");
    expect(petFrames(list).map((o) => o.key)).toEqual(["pet.shadow", "pet.shiba.sit.n"]);
    const sit = petFrames(list)[1];
    expect(list.occluders!.filter((o) => o.op === sit)).toHaveLength(1);
    const withIdle = draw(peopleViews("pet.shiba"), { presence: present, idle: true, pets: true });
    const p = withIdle.pets![0];
    expect(sit.x).toBe(p.tileX * TILE + manifest.frames["pet.shiba.sit.n"].anchor[0]);
    expect(sit.y).toBe(p.tileY * TILE + manifest.frames["pet.shiba.sit.n"].anchor[1]);
    expect(list.occluders!.find((o) => o.op === sit)!.baseY).toBe((p.tileY + 1) * TILE);
  });

  it("idle off: a seated butterfly is drawn still above headY with its shadow; a shiba seat is unchanged", () => {
    const art = { presence: present, pets: true, depth: true };
    const list = draw(peopleViews("pet.butterfly"), art);
    const frames = petFrames(list);
    expect(frames.map((o) => o.key)).toEqual(["pet.shadow", "pet.butterfly.walk.s.0"]);
    const headY = list.seats[0].headY;
    expect(frames[1].y).toBe(headY - 2 - 3);
    expect(frames[0].y).toBeGreaterThan(frames[1].y);
    expect(draw(peopleViews("pet.shiba"), art).ops).toEqual(
      draw(peopleViews("pet.shiba"), { ...art }).ops,
    );
  });

  it("static pet is emitted before a desk whose front row is below it, and before its owner", () => {
    // Rotation 180: the chair is north of the desk, the owner faces south and the pet sits in the chair's row.
    const north = { ...place("s1", "desk.single", 4, 3, 180), code: "A1" };
    const list = draw(
      peopleViews("pet.shiba"),
      { presence: present, pets: true, depth: true },
      room({ seats: [north] }),
    );
    const at = (pred: (k: string) => boolean) =>
      list.ops.findIndex((o) => o.type === "frame" && pred(o.key));
    const pet = at((k) => k === "pet.shiba.sit.s");
    const desk = at((k) => k.startsWith("desk."));
    const owner = at((k) => k.startsWith("avatar."));
    expect(pet).toBeGreaterThan(-1);
    expect(desk).toBeGreaterThan(-1);
    expect(owner).toBeGreaterThan(-1);
    expect(pet).toBeLessThan(desk);
    expect(pet).toBeLessThan(owner);
  });

  it("away and vacant seats draw no pet; an absent member's pet still reserves its tile", () => {
    for (const p of ["away", "vacant"] as const) {
      const list = draw(peopleViews("pet.shiba"), { presence: { s1: p }, idle: true, pets: true });
      expect(list.pets).toEqual([]);
      expect(
        petFrames(draw(peopleViews("pet.shiba"), { presence: { s1: p }, pets: true })),
      ).toEqual([]);
    }
    // Two seats side by side facing the same way both want the tile between them; the lower id (m1) wins it
    // whether or not m1 is present.
    const a = { ...place("s1", "desk.single", 3, 3), code: "A1" };
    const b = { ...place("s2", "desk.single", 5, 3), code: "A2" };
    const views = {
      s1: view({ state: "occupied", avatarSeed: "m2", pet: "pet.shiba" }),
      s2: view({ state: "occupied", avatarSeed: "m1", pet: "pet.corgi" }),
    };
    const run = (presence: Record<string, "present" | "away">) =>
      draw(views, { presence, idle: true, pets: true }, room({ seats: [a, b] })).pets!;
    const both = run({ s1: "present", s2: "present" });
    const onlyOwner = run({ s1: "present", s2: "away" });
    expect(onlyOwner).toHaveLength(1);
    expect(onlyOwner[0]).toEqual(both.find((p) => p.seatId === "s1"));
  });

  it("seat boxes are the same with and without pets (pets are never click targets)", () => {
    const art = { presence: present, idle: true, depth: true };
    expect(draw(peopleViews("pet.shiba"), { ...art, pets: true }).seats).toEqual(
      draw(peopleViews(), art).seats,
    );
  });
});

describe("seatPetRests and list.petRests (GAME-041)", () => {
  const seats = [
    { ...place("s1", "desk.single", 2, 1), code: "A1" },
    { ...place("s2", "desk.single", 5, 1), code: "A2" },
    { ...place("s3", "desk.single", 8, 1), code: "A3" },
  ];
  const v = (seed: string | null, pet?: string): SeatView =>
    view({ state: seed ? "occupied" : "empty", avatarSeed: seed, ...(pet ? { pet } : {}) });
  const layout = room({ seats });
  const views = { s1: v("m1", "pet.shiba"), s2: v("m2", "pet.shiba"), s3: v("m3") };
  const list = (presence: Record<string, "present" | "away">) =>
    buildDrawList(layout, views, manifest, {}, undefined, { presence, idle: true, pets: true });

  it("seatPetRests equals the rest tiles buildDrawList uses; list.petRests includes away and vacant seats", () => {
    const away = list({ s1: "present", s2: "away", s3: "present" });
    expect(Object.keys(away.petRests!).sort()).toEqual(["s1", "s2"]);
    expect(away.pets!.map((p) => p.seatId)).toEqual(["s1"]);
    expect(away.pets![0]).toEqual(away.petRests!.s1);
    const grid = walkGrid(layout, registrySpecs);
    expect(
      seatPetRests(
        Object.values(away.petRests!).map(({ tileX: _x, tileY: _y, dx: _d, ...a }) => a),
        grid,
      ),
    ).toEqual(away.petRests);
    // presence does not move a rest tile
    expect(list({ s1: "present", s2: "present", s3: "present" }).petRests).toEqual(away.petRests);
  });

  it("no pet, or pets off: no petRests key", () => {
    const plain = { s1: v("m1"), s2: v("m2") };
    const noPets = buildDrawList(layout, plain, manifest, {}, undefined, {
      presence: { s1: "present" },
      idle: true,
      pets: true,
    });
    expect(noPets).not.toHaveProperty("petRests");
    const off = buildDrawList(layout, views, manifest, {}, undefined, { presence: {}, idle: true });
    expect(off).not.toHaveProperty("petRests");
  });
});

describe("BUG-045 sitters on a vertical sofa", () => {
  const withDepth = (layout: RoomLayout) =>
    buildDrawList(layout, {}, manifest, {}, undefined, { depth: true });
  const sofaOps = (layout: RoomLayout) =>
    withDepth(layout).occluders!.filter(
      (o) => o.op.type === "frame" && o.op.key.startsWith("sofa"),
    );
  const wide = { x: 0, y: 0, w: 12 * TILE, h: 8 * TILE };

  it("BUG-045: a sofa at (5,5) rotation 90 has its occluder line under the top sit row (6*32), not 7*32", () => {
    const ops = sofaOps(room({ fixtures: [place("f", "sofa", 5, 5, 90)] }));
    expect(ops.length).toBeGreaterThan(0);
    for (const o of ops) expect(o.baseY).toBe(6 * TILE);
  });

  it("BUG-045: masksFor of a character with feet on the top tile (6*32) and on the bottom tile (7*32) returns no sofa op, rotations 90 and 270", () => {
    for (const r of [90, 270]) {
      const occ = sofaOps(room({ fixtures: [place("f", "sofa", 5, 5, r)] }));
      expect(occ.length).toBeGreaterThan(0);
      for (const feet of [6 * TILE, 7 * TILE]) expect(masksFor(occ, feet, wide)).toEqual([]);
    }
  });

  it("BUG-045: a walker one row above the vertical sofa (feet 5*32) is still masked by the sofa op", () => {
    const occ = sofaOps(room({ fixtures: [place("f", "sofa", 5, 5, 90)] }));
    expect(masksFor(occ, 5 * TILE, wide).length).toBe(occ.length);
  });

  it("BUG-045: stacked vertical sofas (rows 1-2 and 3-4) mask no sitter on any of their four sit tiles", () => {
    for (const r of [90, 270]) {
      const occ = sofaOps(
        room({ fixtures: [place("a", "sofa", 5, 1, r), place("b", "sofa", 5, 3, r)] }),
      );
      expect(occ.length).toBeGreaterThan(0);
      for (const row of [1, 2, 3, 4]) {
        const rect = { x: 5 * TILE - 8, y: (row - 1) * TILE, w: TILE + 16, h: 2 * TILE };
        expect(masksFor(occ, (row + 1) * TILE, rect)).toEqual([]);
      }
    }
  });

  it("BUG-045: horizontal sofa (rotation 0) and a non-sittable 2-deep item keep baseY at their bottom row", () => {
    for (const o of sofaOps(room({ fixtures: [place("f", "sofa", 5, 5, 0)] }))) {
      expect(o.baseY).toBe(6 * TILE);
    }
    const desk = withDepth(room({ fixtures: [place("d", "desk.single", 5, 5, 90)] })).occluders!;
    expect(desk.length).toBeGreaterThan(0);
    for (const o of desk) expect(o.baseY).toBe(7 * TILE);
  });
});

describe("BUG-046 seated characters behind tall items", () => {
  const occupied = { s1: view({ state: "occupied", avatarSeed: "u" }) };
  const present = { presence: { s1: "present" }, idle: true } as const;
  const isAvatar = (o: DrawOp) => o.type === "frame" && o.layer === "avatar";
  const keyed = (key: string) => (o: DrawOp) => o.type === "frame" && o.key.startsWith(key);

  it("BUG-046: a tall item in front of a seated character covers it (idle off and on)", () => {
    const layout = room({
      seats: [{ ...place("s1", "desk.single", 1, 1), code: "A1" }],
      fixtures: [place("t", "decor.tet.mai", 1, 3)],
    });
    const off = buildDrawList(layout, occupied, manifest);
    const avatar = off.ops.findIndex(isAvatar);
    expect(avatar).toBeGreaterThanOrEqual(0);
    expect(avatar).toBeLessThan(off.ops.findIndex(keyed("decor.tet.mai")));
    const on = buildDrawList(layout, occupied, manifest, {}, undefined, present);
    expect(on.idle![0].mask).toContain(on.ops.find(keyed("decor.tet.mai")));
  });

  const seatAt = (id: string, x: number, y: number, rotation = 0) => ({
    ...place(id, "desk.single", x, y, rotation),
    code: id,
  });
  const views = (...ids: string[]) =>
    Object.fromEntries(ids.map((id) => [id, view({ state: "occupied", avatarSeed: `u-${id}` })]));
  type Art = Parameters<typeof buildDrawList>[5];
  /** The draw list with the idle animation off and on, over the same seats. */
  const both = (layout: RoomLayout, art: Art = {}, devices: Record<string, SeatDevice[]> = {}) => {
    const ids = layout.seats.map((s) => s.id);
    const presence = Object.fromEntries(ids.map((id) => [id, "present" as const]));
    const draw = (extra: Art) =>
      buildDrawList(layout, views(...ids), manifest, devices, undefined, { ...art, ...extra });
    return { off: draw({}), on: draw({ presence, idle: true }) };
  };
  /** The avatar ops of each seated character, by the seat's views; idle off. */
  const avatarsOf = (
    layout: RoomLayout,
    list: ReturnType<typeof both>["off"],
    seatId: string,
    shapes?: Record<string, SeatShape>,
  ) => {
    const alone = buildDrawList(
      { ...layout, fixtures: [], seats: layout.seats.filter((s) => s.id === seatId) },
      views(seatId),
      manifest,
      {},
      undefined,
      { shapes },
    ).ops.filter(isAvatar);
    const found = alone.map((a) =>
      list.ops.findIndex((o) => JSON.stringify(o) === JSON.stringify(a)),
    );
    expect(found.length).toBeGreaterThan(0);
    expect(found).not.toContain(-1);
    return { first: Math.min(...found), last: Math.max(...found) };
  };
  const indexOfKey = (list: ReturnType<typeof both>["off"], key: string) => {
    const i = list.ops.findIndex(keyed(key));
    expect(i, key).toBeGreaterThanOrEqual(0);
    return i;
  };
  /** The item is painted over the seat's character: after it in the static list and in its idle mask. */
  const expectCovered = (layout: RoomLayout, key: string, shapes?: Record<string, SeatShape>) => {
    const { off, on } = both(layout, { shapes });
    expect(indexOfKey(off, key), "static").toBeGreaterThan(
      avatarsOf(layout, off, "s1", shapes).last,
    );
    const idle = on.idle!.find((i) => i.seatId === "s1")!;
    expect(idle.mask, "idle").toContain(on.ops[indexOfKey(on, key)]);
  };

  // Rotation -> the sitter faces n, s, w (desk on its left), e (desk on its right); the item stands below the sitter.
  const FACINGS = [
    { rotation: 0, desk: [3, 2], item: [3, 4] },
    { rotation: 180, desk: [3, 3], item: [3, 4] },
    { rotation: 90, desk: [2, 2], item: [3, 3] },
    { rotation: 270, desk: [4, 2], item: [3, 3] },
  ] as const;

  it.each(["decor.tet.mai", "decor.tet.dao", "decor.xmas.tree", "plant.tall"])(
    "all four facings: %s below the sitter covers it",
    (key) => {
      for (const { rotation, desk, item } of FACINGS) {
        // A 48 px item two rows down cannot reach a south sitter over its desk: a chair-only seat facing south.
        if (key === "plant.tall" && rotation === 180) {
          expectCovered(
            room({
              seats: [{ ...place("s1", "chair.office", 3, 3), code: "A1" }],
              fixtures: [place("t", key, 3, 4)],
            }),
            key,
            { s1: { mode: "chair", deskKey: null, chairKey: "chair.office" } },
          );
          continue;
        }
        expectCovered(
          room({
            seats: [seatAt("s1", desk[0], desk[1], rotation)],
            fixtures: [place("t", key, item[0], item[1])],
          }),
          key,
        );
      }
    },
  );

  it("scene.tet one row in front hides the seated member", () => {
    expectCovered(
      room({ seats: [seatAt("s1", 5, 3)], fixtures: [place("t", "scene.tet", 5, 5)] }),
      "scene.tet",
    );
  });

  it("scene.tet.bench one row in front hides the seated member", () => {
    expectCovered(
      room({ seats: [seatAt("s1", 5, 3)], fixtures: [place("t", "scene.tet.bench", 5, 5)] }),
      "scene.tet.bench",
    );
  });

  it("two rows behind a tall tree is still covered", () => {
    expectCovered(
      room({ seats: [seatAt("s1", 1, 1)], fixtures: [place("t", "decor.tet.mai", 1, 4)] }),
      "decor.tet.mai",
    );
  });

  it("an item behind the sitter does not cover it", () => {
    for (const rotation of [0, 180, 90, 270]) {
      const layout = room({
        seats: [seatAt("s1", 3, 4, rotation)],
        // Bottom row 2, above every chair row of the four facings.
        fixtures: [place("t", "decor.tet.mai", 3, 1)],
      });
      const { off, on } = both(layout);
      expect(indexOfKey(off, "decor.tet.mai")).toBeLessThan(avatarsOf(layout, off, "s1").first);
      expect(on.idle![0].mask.filter(keyed("decor.tet.mai"))).toEqual([]);
    }
  });

  it("own chair, desk, devices and desk goods never cover the owner", () => {
    const owns = (s: RoomLayout["seats"][number], shapes?: Record<string, SeatShape>) => {
      // A second, covered seat far away switches the reorder on.
      const layout = room({
        w: 16,
        seats: [s, seatAt("s2", 12, 2)],
        fixtures: [place("m", "prop.mug", s.x, s.y), place("t", "decor.tet.mai", 12, 4)],
      });
      const devices = {
        [s.id]: [{ type: "Monitor" }, { type: "PC" }, { type: "Laptop" }] as SeatDevice[],
      };
      const { off, on } = both(layout, { shapes }, devices);
      const me = avatarsOf(layout, off, s.id, shapes);
      const own = off.ops.flatMap((o, i) =>
        o.layer === "furniture" && o.x < 8 * TILE ? [{ o, i }] : [],
      );
      expect(own.length).toBeGreaterThan(0);
      const idle = on.idle!.find((i) => i.seatId === s.id)!;
      // South keeps its own desk in the mask and before the desk; no other facing masks anything of its own.
      if (idle.dir !== "s") {
        for (const { i } of own) expect(i).toBeLessThan(me.first);
        expect(idle.mask.filter((o) => o.x < 8 * TILE)).toEqual([]);
      } else {
        expect(idle.mask.some(keyed("prop.mug"))).toBe(false);
        expect(idle.mask.some(keyed("chair."))).toBe(false);
      }
    };
    for (const { rotation, desk } of FACINGS) owns(seatAt("s1", desk[0], desk[1], rotation));
    owns(
      { ...place("s1", "chair.office", 3, 3), code: "A1" },
      { s1: { mode: "chair", deskKey: null, chairKey: "chair.office" } },
    );
  });

  it("an east-facing sitter is over its desk and under a tall item below its chair", () => {
    // Sitter at (3,2) faces e; the desk (4,2)-(4,3) ends on row 3, the plant left of it on the same row.
    const layout = room({
      seats: [seatAt("s1", 4, 2, 270)],
      fixtures: [place("t", "plant.tall", 3, 3)],
    });
    const { off } = both(layout);
    const me = avatarsOf(layout, off, "s1");
    expect(indexOfKey(off, "desk.single.")).toBeLessThan(me.first);
    expect(indexOfKey(off, "plant.tall")).toBeGreaterThan(me.last);
  });

  it("vertical sofa beside a seat does not cover it; side-by-side seats keep their order", () => {
    const layout = room({
      seats: [seatAt("s1", 3, 2), seatAt("s2", 5, 2)],
      fixtures: [place("f", "sofa", 2, 2, 90)],
    });
    const { off, on } = both(layout);
    const a = avatarsOf(layout, off, "s1");
    const b = avatarsOf(layout, off, "s2");
    expect(indexOfKey(off, "sofa.e")).toBeLessThan(a.first);
    expect(a.last).toBeLessThan(b.first);
    for (const i of on.idle!) expect(i.mask).toEqual([]);
  });

  it("a sitter behind another sitter stays behind when one of them is covered", () => {
    // s2 is first in the layout and reading order puts it in front: s1 sits one row higher.
    const layout = room({
      seats: [seatAt("s2", 6, 3), seatAt("s1", 3, 2)],
      fixtures: [place("t", "decor.tet.mai", 3, 4)],
    });
    const { off } = both(layout);
    const back = avatarsOf(layout, off, "s1");
    const front = avatarsOf(layout, off, "s2");
    expect(back.last).toBeLessThan(front.first);
    expect(indexOfKey(off, "decor.tet.mai")).toBeGreaterThan(back.last);
  });

  it("a resting pet: behind its owner on the same row, over it on the row in front", () => {
    // Plants leave the pet of the chair at (3,3) only one kind of rest tile.
    const draw = (blocked: [number, number][]) => {
      const layout = room({
        seats: [{ ...place("s1", "chair.office", 3, 3, 180), code: "A1" }],
        fixtures: blocked.map(([x, y]) => place(`p${x}-${y}`, "plant.large", x, y)),
      });
      const list = buildDrawList(
        layout,
        { s1: view({ state: "occupied", avatarSeed: "u-s1", pet: "pet.chibi_boy" }) },
        manifest,
        {},
        undefined,
        {
          presence: { s1: "present" },
          pets: true,
          shapes: { s1: { mode: "chair", deskKey: null, chairKey: "chair.office" } },
        },
      );
      const pet = list.ops.findIndex((o) => o.type === "frame" && o.key.startsWith("pet."));
      const person = list.ops.findIndex((o) => o.type === "frame" && o.key.startsWith("avatar."));
      expect(pet).toBeGreaterThanOrEqual(0);
      return { row: list.petRests!.s1.tileY, pet, person };
    };
    const beside = draw([]);
    expect(beside.row).toBe(3);
    expect(beside.pet).toBeLessThan(beside.person);
    // A chair facing n tries left, right, then the row below.
    const below = draw([
      [2, 3],
      [4, 3],
    ]);
    expect(below.row).toBe(4);
    expect(below.pet).toBeGreaterThan(below.person);
  });

  /** An Admin-made catalog row drawn from its own image, on the wall or furniture layer. */
  const customRow = (kind: "wall" | "furniture", h = 1): LayoutItem => {
    const image = { sprite: null, hasImage: true, imageVersion: 1 };
    return {
      builtinKey: "custom.1",
      name: "Custom",
      group: "custom",
      w: 1,
      h,
      kind: "fixture",
      directional: false,
      fixedSize: false,
      custom: { kind, blocks: true, directional: false },
      art: { n: image, e: image, s: image, w: image },
    };
  };

  it("walls and a door below a seat", () => {
    // Library wall art stays inside its tile; a wall item with a tall image reaches the sitter.
    const art: Art = { items: [customRow("wall")], image: () => ({ w: 32, h: 64 }) };
    // The chair is at (3,4) facing n, then at (3,3) facing w; the screen stands on the row below it.
    for (const [rotation, x, row] of [
      [0, 3, 5],
      [90, 2, 4],
    ]) {
      const layout = room({
        seats: [seatAt("s1", x, 3, rotation)],
        fixtures: [place("t", "custom.1", 3, row)],
      });
      const { off, on } = both(layout, art);
      const isScreen = (o: DrawOp) => o.type === "image" && o.layer === "wall";
      const at = off.ops.findIndex(isScreen);
      expect(at).toBeGreaterThan(
        off.ops.findLastIndex((o) => o.type === "frame" && o.layer === "avatar"),
      );
      expect(on.idle![0].mask.some(isScreen)).toBe(true);
    }
    for (const sprite of ["wall.face", "door"]) {
      const layout = room({
        seats: [seatAt("s1", 3, 3)],
        fixtures: [place("w", sprite, 3, 5)],
      });
      const { off } = both(layout);
      expect(indexOfKey(off, sprite)).toBeLessThan(avatarsOf(layout, off, "s1").first);
    }
  });

  it("a custom image item in front is in the mask and after the sitter", () => {
    const layout = room({ seats: [seatAt("s1", 3, 2)] });
    // Decoded: an `image` op. Not decoded: a placeholder, which starts at its top tile, so here a 1x2 item that
    // starts on the chair tile (3,3) and ends on the row below.
    for (const [type, item, y, image] of [
      ["image", customRow("furniture"), 4, () => ({ w: 32, h: 64 })],
      ["placeholder", customRow("furniture", 2), 3, () => null],
    ] as const) {
      const at = { ...layout, fixtures: [place("t", "custom.1", 3, y)] };
      const { off, on } = both(at, { items: [item], image });
      const i = off.ops.findIndex((o) => o.type === type);
      expect(i, type).toBeGreaterThan(
        off.ops.findLastIndex((o) => o.type === "frame" && o.layer === "avatar"),
      );
      expect(on.idle![0].mask.some((o) => o.type === type)).toBe(true);
    }
  });

  it("the next desk row of the default layout does not cover the seats behind it", () => {
    const base = defaultLayout(
      Array.from({ length: 12 }, (_, n) => ({ id: `s${n}`, code: `A${n}` })),
    );
    const devices = Object.fromEntries(
      base.seats.map((s) => [s.id, [{ type: "Monitor" }] as SeatDevice[]]),
    );
    const isSeatOp = (o: DrawOp) => o.type === "frame" && /^(desk|device|chair)\./.test(o.key);
    // The tree below s8 switches the reorder on: the next desk row still must not paint over anyone.
    for (const fixtures of [[], [place("t", "decor.tet.mai", 0, 6)]]) {
      const layout = { ...base, fixtures };
      const { off, on } = both(layout, {}, devices);
      for (const id of ["s0", "s1", "s4"]) {
        const me = avatarsOf(layout, off, id);
        const { x, y, w, h } = off.ops[me.first] as Extract<DrawOp, { type: "frame" }>;
        const over = off.ops
          .slice(me.last + 1)
          .filter(
            (o) => isSeatOp(o) && o.x < x + w && x < o.x + o.w && o.y < y + h && y < o.y + o.h,
          );
        expect(over, id).toEqual([]);
        expect(on.idle!.find((i) => i.seatId === id)!.mask.filter(isSeatOp), id).toEqual([]);
      }
    }
  });

  it("a covering item that moves does not jump over the furniture in front of it", () => {
    // c's sideways desk pushes a's place past the row of b's chair, which stands in front of the plant.
    const layout = room({
      seats: [seatAt("a", 4, 3), seatAt("b", 4, 7, 180), seatAt("c", 5, 5, 90)],
      fixtures: [place("t", "plant.large", 4, 5)],
    });
    const { off } = both(layout);
    const plant = indexOfKey(off, "plant.large");
    const chair = indexOfKey(off, "chair.office.s");
    expect(plant).toBeGreaterThan(avatarsOf(layout, off, "a").last);
    expect(plant).toBeLessThan(chair);
    expect(avatarsOf(layout, off, "b").first).toBeGreaterThan(chair);
  });

  // Art overhangs its tile by 1-3 px; such a graze must not move anything (review attempt 2).
  it.each([
    {
      name: "A",
      seats: [seatAt("a", 0, 0), seatAt("b", 1, 2, 90)],
      plant: ["plant.large", 0, 2],
      under: "a",
    },
    {
      name: "B",
      seats: [seatAt("a", 3, 8), seatAt("b", 2, 6), seatAt("c", 1, 8, 270)],
      plant: ["plant.tall", 2, 8],
      under: "b",
    },
    {
      name: "C",
      seats: [seatAt("a", 5, 5), seatAt("b", 5, 7, 90)],
      plant: ["plant.small", 4, 7],
      under: null,
    },
  ] as const)(
    "layout $name: desks stay under their devices and chairs under their sitters",
    ({ name, seats, plant: [sprite, x, y], under }) => {
      const layout = room({ h: 10, seats: [...seats], fixtures: [place("t", sprite, x, y)] });
      expect(checkLayoutRules(layout)).toEqual({ ok: true });
      const devices = Object.fromEntries(
        seats.map((s) => [s.id, [{ type: "Monitor" }, { type: "PC" }] as SeatDevice[]]),
      );
      const { off } = both(layout, {}, devices);
      /** Where the seat's own things with this key prefix are in `off`. */
      const own = (id: string, prefix: string) => {
        const alone = { ...layout, fixtures: [], seats: layout.seats.filter((s) => s.id === id) };
        const found = buildDrawList(alone, {}, manifest, devices)
          .ops.filter(keyed(prefix))
          .map((a) => off.ops.findIndex((o) => JSON.stringify(o) === JSON.stringify(a)));
        expect(found.length, `${id} ${prefix}`).toBeGreaterThan(0);
        expect(found, `${id} ${prefix}`).not.toContain(-1);
        return found;
      };
      for (const { id } of seats) {
        expect(Math.max(...own(id, "desk.")), id).toBeLessThan(
          Math.min(...own(id, "device.monitor")),
        );
        expect(avatarsOf(layout, off, id).first, id).toBeGreaterThan(
          Math.max(...own(id, "chair.")),
        );
      }
      if (name === "C") {
        expect(avatarsOf(layout, off, "a").first).toBeGreaterThan(Math.max(...own("b", "desk.")));
      }
      if (under) {
        expect(indexOfKey(off, sprite)).toBeGreaterThan(avatarsOf(layout, off, under).last);
      }
    },
  );

  // The layers of a character behind its desk share one depth line; a thing jumping over them must not reverse them.
  it("a thing moved over a character behind its desk keeps the order of its layers", () => {
    const layout = room({
      seats: [seatAt("a", 3, 5, 180), seatAt("b", 5, 3, 270)],
      fixtures: [place("t", "screen.projector", 3, 4)],
    });
    expect(checkLayoutRules(layout)).toEqual({ ok: true });
    const dv = [{ type: "Monitor" }, { type: "PC" }] as SeatDevice[];
    const { off } = both(layout, {}, { a: dv, b: dv });
    const alone = { ...layout, fixtures: [], seats: [layout.seats[0]] };
    const found = buildDrawList(alone, views("a"), manifest)
      .ops.filter(isAvatar)
      .map((a) => off.ops.findIndex((o) => JSON.stringify(o) === JSON.stringify(a)));
    expect(found.length).toBeGreaterThan(1);
    expect(found).not.toContain(-1);
    expect(found).toEqual(found.toSorted((a, b) => a - b));
  });

  // A prop has no tie to the item it stands on but the shared depth line: the item moves for a sitter, the prop follows.
  it("a prop stays on top of an item that moves over a sitter", () => {
    const layout = room({
      w: 9,
      h: 10,
      seats: [seatAt("a", 3, 2, 270)],
      fixtures: [place("t", "cabinet.filing", 2, 3), place("g", "prop.mug", 2, 3)],
    });
    expect(checkLayoutRules(layout)).toEqual({ ok: true });
    const { off } = both(layout, {}, { a: [{ type: "Monitor" }, { type: "PC" }] as SeatDevice[] });
    expect(indexOfKey(off, "cabinet.filing")).toBeGreaterThan(avatarsOf(layout, off, "a").last);
    expect(indexOfKey(off, "prop.mug")).toBeGreaterThan(indexOfKey(off, "cabinet.filing"));
  });

  // The prop and the PC are both re-sorted behind the desk: the later one must not end up under the earlier one.
  it("a prop stays on top of a desk device when both are re-sorted", () => {
    const layout = room({
      w: 7,
      h: 9,
      seats: [seatAt("i5", 3, 1, 270)],
      fixtures: [place("w", "window.double", 1, 2), place("g", "prop.papers", 2, 2)],
    });
    expect(checkLayoutRules(layout)).toEqual({ ok: true });
    const { off } = both(layout, {}, { i5: [{ type: "Monitor" }, { type: "PC" }] as SeatDevice[] });
    expect(indexOfKey(off, "prop.papers")).toBeGreaterThan(indexOfKey(off, "device.pc"));
  });

  // Seat "b" sits a row behind "a" and moves the screen after its own desk; "a" is on the screen's row.
  it("BUG-049: a screen moved for the row behind does not cover the sitter on its own row", () => {
    const layout = room({
      w: 6,
      h: 5,
      // Keep this seat order: it is what triggered the bug.
      seats: [seatAt("a", 3, 2), seatAt("b", 1, 2, 90)],
      fixtures: [place("t", "screen.projector", 2, 3, 180)],
    });
    expect(checkLayoutRules(layout)).toEqual({ ok: true });
    const dv = [{ type: "Monitor" }, { type: "PC" }] as SeatDevice[];
    const { off, on } = both(layout, {}, { a: dv, b: dv });
    const screen = indexOfKey(off, "screen.projector");
    expect(avatarsOf(layout, off, "a").first).toBeGreaterThan(screen);
    expect(avatarsOf(layout, off, "b").last).toBeLessThan(screen);
    const shown = on.ops[indexOfKey(on, "screen.projector")];
    expect(on.idle!.find((i) => i.seatId === "a")!.mask).not.toContain(shown);
    expect(on.idle!.find((i) => i.seatId === "b")!.mask).toContain(shown);
  });

  it("generated rooms: no sitter puts a thing over an overlapping one in front of it (idle off)", () => {
    let seed = 1;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const KINDS = [
      "plant.large",
      "plant.tall",
      "decor.tet.mai",
      "decor.tet.dao",
      "decor.xmas.tree",
      "scene.tet",
      "sofa",
    ];
    const isThing = (o: DrawOp) => o.layer === "furniture";
    const meets = (a: DrawOp, b: DrawOp) => {
      const [p, q] = [a, b] as Extract<DrawOp, { type: "frame" }>[];
      return p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
    };
    const swaps: string[] = [];
    let moved = 0;
    let rooms = 0;
    for (let n = 0; rooms < 300 && n < 3000; n++) {
      const taken = new Set<string>();
      const layout = room({ w: 9, h: 10 });
      for (let k = 0; k < 16; k++) {
        const seat = k < 6;
        const sprite = seat ? "desk.single" : KINDS[rnd(KINDS.length)];
        const rotation = (seat || sprite === "sofa" ? rnd(4) * 90 : 0) as Placement["rotation"];
        const [x, y] = [1 + rnd(6), 1 + rnd(7)];
        const [w, h] = footprintOf(sprite, rotation)!;
        const cells = Array.from(
          { length: w * h },
          (_, c) => `${x + (c % w)},${y + ((c / w) | 0)}`,
        );
        if (cells.some((c) => taken.has(c))) continue;
        cells.forEach((c) => taken.add(c));
        const at = place(`i${k}`, sprite, x, y, rotation);
        if (seat) layout.seats.push({ ...at, code: at.id });
        else layout.fixtures.push(at);
      }
      // Only rooms an Admin can save.
      if (!checkLayoutRules(layout).ok) continue;
      rooms++;
      const devices = Object.fromEntries(
        layout.seats.map((s) => [s.id, [{ type: "Monitor" }, { type: "PC" }] as SeatDevice[]]),
      );
      // Nobody seated: the order of the things by themselves, with their depth lines.
      const empty = buildDrawList(layout, {}, manifest, devices, undefined, { depth: true });
      const line = new Map(empty.occluders!.map((o) => [JSON.stringify(o.op), o.baseY]));
      const { off } = both(layout, {}, devices);
      const now = off.ops.filter(isThing).map((o) => JSON.stringify(o));
      const before = empty.ops.filter(isThing);
      if (before.some((o, i) => JSON.stringify(o) !== now[i])) moved++;
      const seatOf = new Map(
        layout.seats.flatMap((s) =>
          buildDrawList({ ...layout, fixtures: [], seats: [s] }, {}, manifest, devices).ops.map(
            (o) => [JSON.stringify(o), s.id] as const,
          ),
        ),
      );
      for (const { id } of layout.seats) {
        const alone = { ...layout, fixtures: [], seats: layout.seats.filter((s) => s.id === id) };
        const at = buildDrawList(alone, views(id), manifest)
          .ops.filter(isAvatar)
          .map((a) => off.ops.findIndex((o) => JSON.stringify(o) === JSON.stringify(a)));
        expect(at).not.toContain(-1);
        if (at.some((i, k) => k > 0 && i < at[k - 1])) {
          swaps.push(`room ${n}: the layers of ${id}`);
        }
      }
      before.forEach((b, i) => {
        for (const a of before.slice(0, i)) {
          const [ka, kb] = [JSON.stringify(a), JSON.stringify(b)];
          const oneSeat = seatOf.has(ka) && seatOf.get(ka) === seatOf.get(kb);
          const ordered = line.get(ka)! < line.get(kb)! || oneSeat;
          if (ordered && meets(a, b) && now.indexOf(ka) > now.indexOf(kb)) {
            swaps.push(`room ${n}: ${ka} over ${kb}`);
          }
        }
      });
    }
    expect(rooms).toBe(300);
    expect(moved).toBeGreaterThan(0);
    expect(swaps).toEqual([]);
  });

  it("a room with nothing in front keeps the old order and empty masks", () => {
    const layout = room({
      seats: [seatAt("s1", 2, 2), seatAt("s2", 6, 2)],
      fixtures: [place("t", "decor.tet.mai", 10, 2)],
    });
    const { off, on } = both(layout);
    // Seat order, after all furniture: nothing was moved.
    const lastFurniture = off.ops.findLastIndex((o) => o.layer === "furniture");
    expect(off.ops.findIndex(isAvatar)).toBeGreaterThan(lastFurniture);
    for (const i of on.idle!) expect(i.mask).toEqual([]);
  });
});

describe("the 7 x 5 xì dách set in parts (SIM-302.1)", () => {
  const layout = room({ fixtures: [place("t", "table.xidach.large", 1, 1)] });
  const draw = (m: SpriteManifest = manifest) =>
    buildDrawList(layout, {}, m, {}, undefined, {
      depth: true,
    });
  const lineOf = (list: ReturnType<typeof draw>, key: string) => [
    ...new Set(
      (list.occluders ?? []).flatMap((o) =>
        o.op.type === "frame" && o.op.key === `table.xidach.large.${key}` ? [o.baseY - 32] : [],
      ),
    ),
  ];

  it("has each part's depth line at its own bottom row, the backrest one pixel lower", () => {
    const list = draw();
    expect(lineOf(list, "chair-s")).toEqual([32]);
    expect(lineOf(list, "chair-e")).toEqual([96]);
    expect(lineOf(list, "chair-w")).toEqual([96]);
    expect(lineOf(list, "top")).toEqual([128]);
    expect(lineOf(list, "chair-n")).toEqual([160]);
    expect(lineOf(list, "chair-n-back")).toEqual([161]);
    expect(frames(list.ops)).not.toContain("table.xidach.large");
  });

  it("an upper or side figure is behind the top, a lower one in front of it and behind its backrest", () => {
    const list = draw();
    const keys = (x: number, y: number) =>
      masksFor(list.occluders ?? [], (y + 2) * 32, {
        x: (x + 1) * 32,
        y: (y + 1) * 32 - 8,
        w: 32,
        h: 32,
      }).map((op) => (op.type === "frame" ? op.key.replace("table.xidach.large.", "") : ""));
    for (const c of XIDACH_CHAIRS) {
      const hidden = keys(c.x, c.y);
      // An upper figure's box meets the headroom of the top; a side figure's is beside it.
      const want = { n: ["chair-n-back"], s: ["top"], e: [], w: [] }[c.dir];
      expect(hidden, `${c.x},${c.y}`).toEqual(want);
    }
  });

  it("draws the one picture when a part frame is missing", () => {
    const m = clone();
    delete m.frames["table.xidach.large.chair-w"];
    expect(frames(draw(m).ops)).toEqual(["table.xidach.large"]);
  });
});
