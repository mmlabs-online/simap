import { describe, expect, it } from "vitest";
import { LIBRARY_ITEMS } from "@/lib/map-items/library";
import { STANDARD_SEAT_SHAPE, type SeatShape } from "@/lib/seat-sets/shape";
import { defaultLayout } from "./default-layout";
import { itemBox } from "./item-art";
import { spriteInfo } from "./item-spec";
import type { LayoutItem, Placement, RoomLayout, Rotation, SeatView } from "./layout";
import type { DrawList } from "./placement";
import { allowedRotations } from "./rotations";
import { SIGNIN_SCENE, SIGNIN_SEAT_DEVICES, SIGNIN_SEAT_VIEWS } from "./signin-scene";
import { WORLD_LAYOUTS } from "./small-world-scenes";
import { draw, manifest, type DrawOpts } from "./placement.golden-harness";

/**
 * Golden snapshot of `buildDrawList` over the real library (SIM-140.2). Written on the code before the
 * catalog-spec refactor; the refactor must not change it.
 */

const blank = { sprite: null, hasImage: false, imageVersion: 0 };
type Dirs = LayoutItem["art"];
const art = (p: Partial<Record<keyof Dirs, Partial<Dirs["s"]>>>): Dirs => ({
  n: { ...blank, ...p.n },
  e: { ...blank, ...p.e },
  s: { ...blank, ...p.s },
  w: { ...blank, ...p.w },
});
const rowOf = (key: string, over: Partial<LayoutItem> = {}): LayoutItem => {
  const lib = LIBRARY_ITEMS.find((i) => i.builtinKey === key)!;
  return {
    builtinKey: key,
    name: lib.name,
    group: lib.group,
    w: lib.w,
    h: lib.h,
    kind: lib.kind,
    directional: lib.directional,
    fixedSize: lib.fixedSize,
    art: art({}),
    ...over,
  };
};
const sprites = (sprite: string): Dirs => {
  const s = { sprite };
  return art({ n: s, e: s, s, w: s });
};
const images = (): Dirs => {
  const s = { hasImage: true, imageVersion: 3 };
  return art({ n: s, e: s, s, w: s });
};

const fmt = (n: number | undefined) => (n === undefined ? "-" : String(n));
function ser(list: DrawList): string[] {
  const out = list.ops.map((o) => {
    const what = o.type === "frame" ? o.key : o.type === "image" ? o.src : "";
    const tint = o.type === "frame" ? (o.tint ?? "-") : "-";
    const flip = o.type === "frame" ? fmt(o.flip ? 1 : 0) : "-";
    return `${o.type}|${o.layer}|${what}|${o.x},${o.y},${o.w},${o.h}|${tint}|${flip}`;
  });
  out.push(
    `seats ${list.seats.map((s) => `${s.id}:${s.tileX},${s.tileY},${s.x},${s.y},${s.w},${s.h},${s.spotX},${s.headY}${s.devicesHere ? ",dev" : ""}${s.standing ? ",stand" : ""}`).join(" ")}`,
  );
  out.push(`unknown ${list.unknown.join(",")}`);
  const b = list.bounds;
  out.push(`bounds ${b.x},${b.y},${b.w},${b.h}`);
  if (list.idle) {
    out.push(
      `idle ${list.idle.map((i) => `${i.seatId}:${i.dir},${i.x},${i.y},${i.mode},${i.mask.length}`).join(" ")}`,
    );
  }
  if (list.ambient) out.push(`ambient ${JSON.stringify(list.ambient)}`);
  return out;
}

const room = (p: Partial<RoomLayout> = {}): RoomLayout => ({
  w: 12,
  h: 8,
  floors: [],
  seats: [],
  fixtures: [],
  ...p,
});
const place = (id: string, sprite: string, x: number, y: number, rotation = 0): Placement => ({
  id,
  sprite,
  x,
  y,
  rotation: rotation as Rotation,
});
const rotationsOf = (key: string): Rotation[] =>
  spriteInfo(key)?.directional ? [...allowedRotations(key)] : [0];

describe("placement golden", () => {
  it("library has 101 rows", () => {
    expect(LIBRARY_ITEMS.length).toBe(101);
  });

  it("P1 library fixtures and seats", () => {
    const lines: string[] = [];
    const CHAIR_ONLY: SeatShape = { mode: "chair", deskKey: null, chairKey: "chair.office" };
    for (const lib of LIBRARY_ITEMS) {
      const key = lib.builtinKey;
      const base = rowOf(key);
      const resized = rowOf(key, lib.w >= 4 ? { w: lib.w - 1 } : { w: lib.w + 1 });
      for (const r of rotationsOf(key)) {
        const variants: [string, LayoutItem | null, DrawOpts][] = [
          ["none", null, {}],
          ["lib", base, {}],
          ["resized", resized, {}],
          ["other-size-sprite", rowOf(key, { art: sprites("table.meeting") }), {}],
          ["sub-tile-sprite", rowOf(key, { art: sprites("prop.mug") }), {}],
          ["missing-sprite", rowOf(key, { art: sprites("does.not.exist") }), {}],
          [
            "image-fits",
            rowOf(key, { art: images() }),
            {
              image: () => {
                const box = itemBox(base, r);
                return lib.kind === "floor" ? { w: 32, h: 32 } : { w: 32 * box[0], h: 32 * box[1] };
              },
            },
          ],
          ["image-nofit", rowOf(key, { art: images() }), { image: () => ({ w: 7, h: 9 }) }],
        ];
        for (const [name, row, opts] of variants) {
          const placed = place("p", key, 3, 2, r);
          let layout: RoomLayout;
          let shapes: DrawOpts["shapes"];
          if (lib.kind === "seat") {
            layout = room({ seats: [{ ...placed, code: "A1" }] });
          } else if (lib.kind === "chair") {
            layout = room({ seats: [{ ...placed, code: "A1" }] });
            shapes = { p: CHAIR_ONLY };
          } else layout = room({ fixtures: [placed] });
          const items = row ? [row] : [];
          if (lib.kind === "seat" && row) items.push(rowOf("chair.office"));
          const list = draw(layout, { ...opts, items: row ? items : undefined, shapes });
          lines.push(`${lib.kind} ${key} r${r} ${name}`, ...ser(list));
        }
      }
    }
    expect(lines).toMatchSnapshot();
  });

  it("P2 floors", () => {
    const lines: string[] = [];
    for (const lib of LIBRARY_ITEMS.filter((i) => i.kind === "floor")) {
      const key = lib.builtinKey;
      const zones = [
        { sprite: key, x: 0, y: 0, w: 12, h: 8 },
        { sprite: key, x: 2, y: 1, w: 3, h: 2 },
      ];
      const variants: [string, LayoutItem | null, DrawOpts][] = [
        ["none", null, {}],
        ["lib", rowOf(key), {}],
        ["image32", rowOf(key, { art: images() }), { image: () => ({ w: 32, h: 32 }) }],
        ["image32x48", rowOf(key, { art: images() }), { image: () => ({ w: 32, h: 48 }) }],
        ["package", rowOf(key, { art: sprites("floor.carpet") }), {}],
        ["missing", rowOf(key, { art: sprites("does.not.exist") }), {}],
      ];
      for (const [name, row, opts] of variants) {
        zones.forEach((z, n) => {
          if (n === 0 && name !== "none" && name !== "lib") return;
          const list = draw(room({ floors: [z] }), {
            ...opts,
            items: row ? [row] : undefined,
          });
          lines.push(`${key} zone${n} ${name}`, ...ser(list));
        });
      }
    }
    expect(lines).toMatchSnapshot();
  });

  const DEMO: RoomLayout = {
    w: 12,
    h: 8,
    floors: [
      { sprite: "floor.wood", x: 0, y: 0, w: 12, h: 8 },
      { sprite: "floor.carpet", x: 0, y: 4, w: 5, h: 4 },
    ],
    seats: [
      { id: "seat-a1", code: "A1", sprite: "desk.single", x: 1, y: 1, rotation: 0 },
      { id: "seat-a2", code: "A2", sprite: "desk.single", x: 4, y: 1, rotation: 0 },
      { id: "seat-a3", code: "A3", sprite: "desk.single", x: 7, y: 1, rotation: 0 },
      { id: "seat-b1", code: "B1", sprite: "desk.single", x: 1, y: 5, rotation: 180 },
      { id: "seat-b2", code: "B2", sprite: "desk.single", x: 6, y: 4, rotation: 90 },
      { id: "seat-b3", code: "B3", sprite: "desk.single", x: 10, y: 4, rotation: 270 },
    ],
    fixtures: [
      { id: "plant-1", sprite: "plant.large", x: 0, y: 0, rotation: 0 },
      { id: "plant-2", sprite: "plant.large", x: 11, y: 7, rotation: 0 },
      { id: "mug-1", sprite: "prop.mug", x: 3, y: 6, rotation: 0 },
    ],
  };
  const LIB_ROWS = LIBRARY_ITEMS.map((i) => rowOf(i.builtinKey));

  it("P3 scenes", () => {
    const lines: string[] = [];
    const scenes: [string, RoomLayout][] = [
      ["signin", SIGNIN_SCENE],
      ...Object.entries(WORLD_LAYOUTS).map(([id, l]): [string, RoomLayout] => [`world:${id}`, l]),
      ["default3", defaultLayout([1, 2, 3].map((n) => ({ id: `s${n}`, code: `A${n}` })))],
      [
        "default12",
        defaultLayout(Array.from({ length: 12 }, (_, n) => ({ id: `s${n}`, code: `A${n}` }))),
      ],
      ["demo", DEMO],
    ];
    for (const [name, layout] of scenes) {
      for (const [mode, items] of [
        ["norows", undefined],
        ["rows", LIB_ROWS],
      ] as const) {
        const opts: DrawOpts =
          name === "signin"
            ? { views: SIGNIN_SEAT_VIEWS, devices: SIGNIN_SEAT_DEVICES, items }
            : { items };
        lines.push(`${name} ${mode}`, ...ser(draw(layout, opts)));
      }
    }
    expect(lines).toMatchSnapshot();
  });

  it("P4 shapes, devices and presence", () => {
    const lines: string[] = [];
    const chairOnly: SeatShape = { mode: "chair", deskKey: null, chairKey: "chair.office" };
    const deskOnly: SeatShape = { mode: "desk", deskKey: "desk.single", chairKey: null };
    const views: Record<string, SeatView> = {
      "seat-a1": { state: "occupied", avatarSeed: "alpha", name: "Ann", look: null },
      "seat-a2": { state: "occupied", avatarSeed: "beta", name: "Bo", look: null },
      "seat-a3": { state: "occupied", avatarSeed: "gamma", name: "Cy", look: null },
      "seat-b1": { state: "occupied", avatarSeed: "delta", name: "Di", look: null },
      "seat-b2": { state: "mine", avatarSeed: "eps", name: "Ed", look: null },
    };
    const devices = Object.fromEntries(
      DEMO.seats.map((s, n) => [
        s.id,
        n % 2 === 0 ? [{ type: "Monitor" }, { type: "PC" }] : [{ type: "Laptop" }],
      ]),
    );
    const shapeSets: [string, Record<string, SeatShape>][] = [
      ["standard", {}],
      [
        "mixed",
        {
          "seat-a1": chairOnly,
          "seat-a2": deskOnly,
          "seat-b1": STANDARD_SEAT_SHAPE,
          "seat-b2": chairOnly,
        },
      ],
    ];
    const presences: [string, DrawOpts["presence"]][] = [
      ["nopresence", undefined],
      [
        "presence",
        { "seat-a1": "present", "seat-a2": "away", "seat-a3": "present", "seat-b1": "present" },
      ],
    ];
    for (const [sn, shapes] of shapeSets) {
      for (const [pn, presence] of presences) {
        for (const idle of [false, true]) {
          for (const ambient of [false, true]) {
            for (const rows of [false, true]) {
              const list = draw(DEMO, {
                views,
                devices,
                shapes,
                presence,
                idle,
                ambient,
                items: rows ? LIB_ROWS : undefined,
              });
              lines.push(`${sn} ${pn} idle=${idle} ambient=${ambient} rows=${rows}`, ...ser(list));
            }
          }
        }
      }
    }
    expect(lines).toMatchSnapshot();
  });

  it("P5 hosts", () => {
    const lines: string[] = [];
    const wallKey = LIBRARY_ITEMS.find((i) => i.group === "wall")!.builtinKey;
    for (const host of ["table.meeting", "cabinet.filing", "clock.wall", wallKey, "plant.large"]) {
      for (const rows of ["none", "lib", "resized"] as const) {
        const items =
          rows === "none"
            ? undefined
            : [rows === "lib" ? rowOf(host) : rowOf(host, { w: 3, h: 2 }), rowOf("prop.mug")];
        const layout = room({
          fixtures: [
            place("mug", "prop.mug", 4, 3),
            place("host", host, 4, 3, rotationsOf(host)[0]),
            place("mug2", "prop.mug", 5, 4),
          ],
        });
        lines.push(`${host} ${rows}`, ...ser(draw(layout, { items })));
      }
    }
    expect(lines).toMatchSnapshot();
  });
});
