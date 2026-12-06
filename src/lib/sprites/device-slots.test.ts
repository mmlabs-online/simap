import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ALLOW_UP, baseStrip, deskTop, underRect, type Box } from "./desk-top";
import {
  MAX_PER_KIND,
  IMAGE_BOX,
  STACK,
  deviceKind,
  deviceOverflow,
  type DeviceKind,
  placeDevices,
  resolveDeviceArt,
  type DevicePlacement,
} from "./device-slots";
import type { SeatDeviceType } from "./layout";
import { REGISTRY } from "./registry";
import type { Direction, SpriteManifest } from "./types";

const manifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;

const DIRS: Direction[] = ["s", "e", "n", "w"];
const footprint = (dir: Direction): [number, number] =>
  dir === "s" || dir === "n" ? [2, 1] : [1, 2];
const RIGHT: Record<Direction, [number, number]> = { s: [1, 0], n: [-1, 0], e: [0, -1], w: [0, 1] };
const DESK = { x: 4, y: 3 };
/** The geometry of a `desk.single` at DESK facing `dir`, as the call site builds it. */
const geoFor = (dir: Direction) => {
  const key = `desk.single.${dir}`;
  const f = manifest.frames[key];
  const drawn: Box = {
    x: DESK.x * 32 + f.anchor[0],
    y: DESK.y * 32 + f.anchor[1],
    w: f.w,
    h: f.h,
  };
  const top = deskTop(drawn, REGISTRY[key].top, { x: DESK.x * 32, y: DESK.y * 32 });
  return {
    top,
    under: underRect(drawn, dir),
    desk: drawn,
    avoid: [],
    frame: (k: string) => manifest.frames[k],
  };
};
const place = (dir: Direction, types: string[]) =>
  placeDevices(DESK, footprint(dir), dir, types, geoFor(dir));
const stripOf = (p: DevicePlacement): Box => {
  const f = manifest.frames[p.key];
  return baseStrip({
    x: p.x * 32 + f.anchor[0] + p.offset[0],
    y: p.y * 32 + f.anchor[1] + p.offset[1],
    w: f.w,
    h: f.h,
  });
};
/** The highest strip y a monitor may take on `geo`'s desk (its box top is at most ALLOW_UP above the desk). */
const minY = (geo: ReturnType<typeof geoFor>) =>
  geo.desk.y - ALLOW_UP + manifest.frames["device.monitor.s"].h - 10;
const screen = (p: DevicePlacement) => [p.x * 32 + p.offset[0], p.y * 32 + p.offset[1]];
const alongRight = (dir: Direction, p: DevicePlacement) =>
  screen(p)[0] * RIGHT[dir][0] + screen(p)[1] * RIGHT[dir][1];

describe("deviceKind", () => {
  it("maps D37 types case- and space-insensitively; anything else is other", () => {
    expect(deviceKind("PC")).toBe("pc");
    expect(deviceKind(" pc ")).toBe("pc");
    expect(deviceKind("Laptop")).toBe("laptop");
    expect(deviceKind("MONITOR")).toBe("monitor");
    expect(deviceKind("IP phone")).toBe("phone");
    expect(deviceKind("ip  Phone")).toBe("phone");
    for (const other of ["Printer", "Headset", "Màn hình", "", "constructor", "__proto__"]) {
      expect(deviceKind(other), other).toBe("other");
    }
  });
});

describe("placeDevices", () => {
  it("0 devices gives an empty list", () => {
    expect(place("s", [])).toEqual([]);
  });

  it("one of every kind: anchored on the desk tile, distinct positions, input order, all 4 rotations", () => {
    for (const dir of DIRS) {
      const list = place(dir, [
        "monitor",
        "monitor",
        "laptop",
        "laptop",
        "pc",
        "pc",
        "ip phone",
        "ip phone",
        "printer",
        "printer",
      ]);
      expect(list).toHaveLength(10);
      for (const p of list) expect([p.x, p.y], `${dir} ${p.key}`).toEqual([DESK.x, DESK.y]);
      expect(new Set(list.map((p) => screen(p).join())).size, dir).toBe(10);
    }
  });

  it("directional kinds follow the desk, the others use a plain key", () => {
    for (const dir of DIRS) {
      const keys = place(dir, ["Monitor", "Laptop", "PC", "IP phone", "Printer"]).map((p) => p.key);
      expect(keys).toEqual([
        `device.monitor.${dir}`,
        `device.laptop.${dir}`,
        "device.pc",
        "device.phone",
        "device.other",
      ]);
    }
  });

  it("monitor 1 is on the occupant's right of monitor 2, all 4 rotations", () => {
    for (const dir of DIRS) {
      const [m1, m2] = place(dir, ["Monitor", "Monitor"]);
      expect(alongRight(dir, m1), dir).toBeGreaterThan(alongRight(dir, m2));
    }
  });

  it("only pc is under; first pc slot differs from second", () => {
    const list = place("s", ["Monitor", "Laptop", "PC", "PC", "IP phone", "Printer"]);
    expect(list.filter((p) => p.under).map((p) => p.kind)).toEqual(["pc", "pc"]);
    expect(screen(list[2])).not.toEqual(screen(list[3]));
  });

  it("D62 A3 overflow: with no room left a monitor stacks on the last placed one, inside the tabletop; at most 4 per kind", () => {
    // A tabletop with room for one monitor strip only.
    const full = geoFor("s");
    const geo = { ...full, top: { ...full.top, y: minY(full), w: 28, h: 10 } };
    const list = placeDevices(DESK, [2, 1], "s", Array(5).fill("Monitor"), geo);
    expect(list).toHaveLength(MAX_PER_KIND);
    expect(list.map((p) => p.stacked)).toEqual([false, true, true, true]);
    expect(deviceOverflow(5, list)).toBe(4);
    const base = stripOf(list[0]);
    expect([base.x, base.y]).toEqual([geo.top.x, geo.top.y]);
    // Each stacked monitor is k steps from the placed one, clamped to the tabletop (here only the clamp shows).
    for (const p of list.slice(1)) {
      expect([stripOf(p).x, stripOf(p).y]).toEqual([geo.top.x, geo.top.y]);
    }
  });

  it("D62 A3 overflow: the stack step is applied from the last placed device when the tabletop has slack", () => {
    const full = geoFor("s");
    const geo = { ...full, top: { ...full.top, y: minY(full), w: 40, h: 12 } };
    const list = placeDevices(DESK, [2, 1], "s", Array(3).fill("Monitor"), geo);
    expect(list.map((p) => p.stacked)).toEqual([false, true, true]);
    const base = stripOf(list[0]);
    const room = { x: geo.top.x + geo.top.w - base.w, y: geo.top.y };
    const at = (k: number) => [
      Math.min(room.x, base.x + k * STACK[0]),
      Math.max(room.y, base.y + k * STACK[1]),
    ];
    expect([stripOf(list[1]).x, stripOf(list[1]).y]).toEqual(at(1));
    expect([stripOf(list[2]).x, stripOf(list[2]).y]).toEqual(at(2));
  });
});

describe("resolveDeviceArt", () => {
  const t = (over: Partial<SeatDeviceType> = {}): SeatDeviceType => ({
    id: "t1",
    slot: "phone",
    hasImage: true,
    imageVersion: 3,
    sprite: null,
    ...over,
  });
  const ready = () => true;
  const notReady = () => false;

  it("catalog image ready: image art at the type's slot", () => {
    expect(resolveDeviceArt({ type: "Headset", deviceType: t() }, ready)).toEqual({
      kind: "phone",
      art: { type: "image", typeId: "t1", version: 3 },
    });
  });

  it("image not ready (loading or failed): placeholder at the type's slot", () => {
    expect(resolveDeviceArt({ type: "Headset", deviceType: t() }, notReady)).toEqual({
      kind: "phone",
      art: { type: "placeholder" },
    });
  });

  it("null type (SIM-052): catalog type gives its slot; no catalog info gives other, no throw", () => {
    expect(
      resolveDeviceArt({ type: null, deviceType: t({ slot: "pc", hasImage: false }) }, ready),
    ).toEqual({ kind: "pc", art: { type: "sprite" } });
    expect(resolveDeviceArt({ type: null, deviceType: null }, ready)).toEqual({
      kind: "other",
      art: { type: "placeholder" },
    });
    expect(resolveDeviceArt({ type: null }, ready)).toEqual({
      kind: "other",
      art: { type: "sprite" },
    });
  });

  it("no image: built-in sprite of the slot", () => {
    expect(
      resolveDeviceArt({ type: "PC", deviceType: t({ slot: "pc", hasImage: false }) }, ready),
    ).toEqual({ kind: "pc", art: { type: "sprite" } });
  });

  it("no image, sprite set: packageSprite at the type's slot", () => {
    expect(
      resolveDeviceArt(
        { type: "PC", deviceType: t({ slot: "pc", hasImage: false, sprite: "device.laptop" }) },
        ready,
      ),
    ).toEqual({ kind: "pc", art: { type: "packageSprite", family: "device.laptop" } });
  });

  it("image wins over sprite; image not ready with sprite: placeholder", () => {
    expect(
      resolveDeviceArt({ type: "X", deviceType: t({ sprite: "device.laptop" }) }, ready).art,
    ).toEqual({ type: "image", typeId: "t1", version: 3 });
    expect(
      resolveDeviceArt({ type: "X", deviceType: t({ sprite: "device.laptop" }) }, notReady).art,
    ).toEqual({ type: "placeholder" });
  });

  it("deviceType null: device.other placeholder in the other slot", () => {
    expect(resolveDeviceArt({ type: "PC", deviceType: null }, ready)).toEqual({
      kind: "other",
      art: { type: "placeholder" },
    });
  });

  it("deviceType undefined keeps the name-based kind", () => {
    expect(resolveDeviceArt({ type: " laptop " }, ready)).toEqual({
      kind: "laptop",
      art: { type: "sprite" },
    });
  });

  it("placeholder art draws device.other at the kind's slot", () => {
    const geo = geoFor("s");
    const [p] = placeDevices(
      DESK,
      [2, 1],
      "s",
      [{ kind: "phone", art: { type: "placeholder" } }],
      geo,
    );
    expect(p.key).toBe("device.other");
    expect(p.kind).toBe("phone");
    // The phone zone: the occupant's edge of the tabletop (bottom for s), on the occupant's left.
    const s = stripOf(p);
    expect(s.y + s.h).toBe(geo.top.y + geo.top.h);
    expect(s.x + s.w / 2).toBeLessThan(geo.top.x + geo.top.w / 2);
  });
});

describe("placeDevices packageSprite", () => {
  const pk = (kind: DeviceKind, family: string) =>
    ({ kind, art: { type: "packageSprite", family } }) as const;
  it("directional family follows the desk", () => {
    for (const dir of DIRS) {
      const [p] = placeDevices(DESK, footprint(dir), dir, [pk("pc", "device.laptop")], geoFor(dir));
      expect(p.key).toBe(`device.laptop.${dir}`);
    }
  });
  it("non-directional family draws its own key, on a directional slot too", () => {
    const [p] = placeDevices(DESK, [2, 1], "e", [pk("laptop", "device.pc")], geoFor("e"));
    expect(p.key).toBe("device.pc");
  });
  it("unknown family falls back to the slot sprite", () => {
    const [p] = placeDevices(DESK, [2, 1], "n", [pk("monitor", "device.printer")], geoFor("n"));
    expect(p.key).toBe("device.monitor.n");
  });
  it("is laid out with its own frame size in the kind's zone (a pc stays under the desk)", () => {
    const geo = geoFor("s");
    const [a] = placeDevices(DESK, [2, 1], "s", [pk("pc", "device.phone")], geo);
    const [b] = placeDevices(DESK, [2, 1], "s", ["PC"], geo);
    expect([a.x, a.y, a.under, a.stacked]).toEqual([b.x, b.y, b.under, b.stacked]);
    for (const p of [a, b]) {
      const s = stripOf(p);
      expect(s.y).toBeGreaterThanOrEqual(geo.under.y);
      expect(s.y + s.h).toBeLessThanOrEqual(geo.under.y + geo.under.h);
    }
    expect(stripOf(a).h).toBe(10);
  });
});

describe("imageBox (BUG-017)", () => {
  const KINDS: DeviceKind[] = ["monitor", "laptop", "pc", "phone", "other"];

  it("imageBox: every kind has a square box of at most 24 px", () => {
    for (const k of KINDS) {
      expect(Number.isInteger(IMAGE_BOX[k]), k).toBe(true);
      expect(IMAGE_BOX[k], k).toBeGreaterThan(0);
      expect(IMAGE_BOX[k], k).toBeLessThanOrEqual(24);
    }
  });

  it("an image placement carries its box (size, dx, dy) centred on the kind's frame; a sprite placement has none", () => {
    for (const dir of DIRS) {
      for (const kind of KINDS) {
        const geo = geoFor(dir);
        const [img, spr] = placeDevices(
          DESK,
          footprint(dir),
          dir,
          [
            { kind, art: { type: "image", typeId: "t", version: 1 } },
            { kind, art: { type: "sprite" } },
          ],
          geo,
        );
        const f = manifest.frames[img.key];
        const size = IMAGE_BOX[kind];
        expect(img.image, `${dir} ${kind}`).toEqual({
          size,
          dx: Math.floor((f.w - size) / 2),
          dy: Math.floor((f.h - size) / 2),
        });
        expect(spr.image, `${dir} ${kind}`).toBeUndefined();
      }
    }
  });
});
