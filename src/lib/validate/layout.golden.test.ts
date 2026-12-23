import { describe, expect, it } from "vitest";
import { LIBRARY_ITEMS } from "@/lib/map-items/library";
import type { SeatShape } from "@/lib/seat-sets/shape";
import { defaultLayout } from "@/lib/sprites/default-layout";
import type { RoomLayout, Rotation } from "@/lib/sprites/layout";
import type { StoredFixture, StoredSeat } from "@/lib/sprites/resolve-layout";
import { SIGNIN_SCENE } from "@/lib/sprites/signin-scene";
import { WORLD_LAYOUTS } from "@/lib/sprites/small-world-scenes";
import type { WalkGrid } from "@/lib/sprites/walk-path";
import type { LayoutRulesInput } from "@/lib/validate/layout";
import {
  basics,
  floors,
  resolve,
  rules,
  save,
  walk,
  type Mode,
  type Rows,
} from "./layout.golden-harness";

/**
 * Golden snapshot of the layout validator, `resolveLayout` and the walk grid over the real library
 * (SIM-140.1). Written on the code before the catalog-spec refactor; the refactor must not change it.
 */

/** A copy of the dev demo room (`src/app/dev/roommap/fixture.ts`): a lib test may not import pages (R1). */
const demoSeat = (id: string, code: string, x: number, y: number, rotation: Rotation) => ({
  id,
  code,
  sprite: "desk.single",
  x,
  y,
  rotation,
});
const DEMO_LAYOUT: RoomLayout = {
  w: 12,
  h: 8,
  floors: [
    { sprite: "floor.wood", x: 0, y: 0, w: 12, h: 8 },
    { sprite: "floor.carpet", x: 0, y: 4, w: 5, h: 4 },
  ],
  seats: [
    demoSeat("seat-a1", "A1", 1, 1, 0),
    demoSeat("seat-a2", "A2", 4, 1, 0),
    demoSeat("seat-a3", "A3", 7, 1, 0),
    demoSeat("seat-b1", "B1", 1, 5, 180),
    demoSeat("seat-b2", "B2", 6, 4, 90),
    demoSeat("seat-b3", "B3", 10, 4, 270),
  ],
  fixtures: [
    { id: "plant-1", sprite: "plant.large", x: 0, y: 0, rotation: 0 },
    { id: "plant-2", sprite: "plant.large", x: 11, y: 7, rotation: 0 },
    { id: "mug-1", sprite: "prop.mug", x: 3, y: 6, rotation: 0 },
  ],
};

const LIB: Rows = LIBRARY_ITEMS.map(({ builtinKey, w, h }) => ({ builtinKey, w, h }));
const LIB_KEYS = new Set(LIB.map((r) => r.builtinKey));
const READ: Mode = { read: LIB };
const SAVE: Mode = { saveMode: LIB };

const ROTATIONS = [0, 90, 180, 270, 45];
const VALID_RAW = new Set(["default0", "default1", "default5", "default30", "demo", "demo-shapes"]);
const W = 10;
const H = 8;
const POSITIONS: [number, number][] = [
  [0, 0],
  [5, 5],
  [W - 1, H - 1],
];
const SEAT_ID = "00000000-0000-4000-8000-000000000001";
const CHAIR_SHAPE: SeatShape = { mode: "chair", deskKey: null, chairKey: "chair.office" };

type Result = { ok: true } | { ok: false; code: string; field?: string };
const res = (r: Result): string =>
  r.ok ? "ok" : r.code === "invalid_request" ? `400:${r.field}` : r.code;

type Item = { sprite: string; x: number; y: number; rotation: number };
const at = (i: Item) => `${i.sprite}@${i.x},${i.y}r${i.rotation}`;

type Body = { seats: Item[]; fixtures: Item[]; shapes?: Record<string, SeatShape> };

const toRules = (b: Body, w = W, h = H): LayoutRulesInput => ({
  w,
  h,
  floors: [],
  seats: b.seats.map((s) => {
    const shape = b.shapes?.[SEAT_ID];
    return shape ? { ...s, shape } : s;
  }),
  fixtures: b.fixtures,
});

const toBody = (b: Body, w = W, h = H) => ({
  baseVersion: 0,
  w,
  h,
  floors: [],
  seats: b.seats.map((s) => ({ id: SEAT_ID, ...s })),
  fixtures: b.fixtures,
});

const roomOf = (w = W, h = H) => ({ gridW: w, gridH: h, floorZones: null });
const seatRows = (b: Body): StoredSeat[] =>
  b.seats.map((s) => ({
    id: SEAT_ID,
    code: "A1",
    placement: s,
    shape: b.shapes?.[SEAT_ID],
  }));
const fixtureRows = (b: Body): StoredFixture[] => b.fixtures.map((f, i) => ({ id: `f${i}`, ...f }));

type Resolved = ReturnType<typeof resolve>;
const resolvedStr = (r: Resolved): string =>
  `saved=${r.saved} ${r.layout.w}x${r.layout.h} floors=[${r.layout.floors
    .map((z) => `${z.sprite}@${z.x},${z.y}+${z.w}x${z.h}`)
    .join(
      " ",
    )}] seats=[${r.layout.seats.map((s) => `${s.id}:${at(s)}`).join(" ")}] fixtures=[${r.layout.fixtures
    .map((f) => `${f.id}:${at(f)}`)
    .join(" ")}] unplaced=[${r.unplaced.map((u) => u.id).join(" ")}]`;

const walkStr = (g: WalkGrid) => ({
  w: g.w,
  h: g.h,
  blocked: Array.from({ length: g.h }, (_, y) =>
    Array.from(g.blocked.slice(y * g.w, (y + 1) * g.w)).join(""),
  ),
  entries: g.entries.map((t) => `${t.x},${t.y}`),
  chairs: Object.entries(g.chairs).map(([id, c]) => `${id}:${c.x},${c.y},${c.key}`),
  spots: Object.entries(g.spots).map(([id, s]) => `${id}:${s.x},${s.y},${s.dir},${s.pose}`),
});

const layoutBody = (l: RoomLayout): Body => ({
  seats: l.seats,
  fixtures: l.fixtures,
});

describe("layout golden", () => {
  it("library has 101 rows", () => {
    expect(LIBRARY_ITEMS.length).toBe(101);
  });

  it("G1 library x rotation x position", () => {
    const lines: string[] = [];
    for (const { builtinKey: key } of LIBRARY_ITEMS) {
      for (const r of ROTATIONS) {
        for (const [x, y] of POSITIONS) {
          const item = { sprite: key, x, y, rotation: r };
          const cases: [string, Body][] = [
            ["fixture", { seats: [], fixtures: [item] }],
            ["seat", { seats: [item], fixtures: [] }],
          ];
          if (key === "chair.office") {
            cases.push([
              "chairseat",
              { seats: [item], fixtures: [], shapes: { [SEAT_ID]: CHAIR_SHAPE } },
            ]);
          }
          for (const [kind, b] of cases) {
            const input = toRules(b);
            const resolved = resolve(roomOf(), seatRows(b), fixtureRows(b), READ);
            lines.push(
              [
                `${kind} ${at(item)}`,
                `basics=${res(basics(input))}`,
                `reg=${res(rules(input, "registry"))}`,
                `read=${res(rules(input, READ))}`,
                `save=${res(rules(input, SAVE))}`,
                `vsave=${res(save(toBody(b), "registry", b.shapes))}`,
                `res=${resolvedStr(resolved)}`,
              ].join(" | "),
            );
          }
        }
      }
    }
    expect(lines).toMatchSnapshot();
  });

  it("G2 overlap blocking vs non-blocking", () => {
    const lines: string[] = [];
    const fixtures = LIBRARY_ITEMS.filter((i) => i.kind === "fixture").map((i) => i.builtinKey);
    const f = (sprite: string, x: number, y: number): Item => ({ sprite, x, y, rotation: 0 });
    for (const key of fixtures) {
      for (const other of ["cabinet.filing", "clock.wall"]) {
        const b: Body = { seats: [], fixtures: [f(other, 4, 4), f(key, 4, 4)] };
        const input = toRules(b);
        lines.push(
          `${other}+${key} reg=${res(rules(input, "registry"))} save=${res(rules(input, SAVE))} res=${resolvedStr(
            resolve(roomOf(), [], fixtureRows(b), READ),
          )}`,
        );
      }
      for (const [x, y] of [
        [4, 4],
        [5, 4],
        [4, 5],
        [6, 4],
      ]) {
        const b: Body = { seats: [f("desk.single", 4, 4)], fixtures: [f(key, x, y)] };
        const input = toRules(b);
        lines.push(
          `desk+${key}@${x},${y} reg=${res(rules(input, "registry"))} save=${res(rules(input, SAVE))} res=${resolvedStr(
            resolve(roomOf(), seatRows(b), fixtureRows(b), READ),
          )}`,
        );
      }
    }
    expect(lines).toMatchSnapshot();
  });

  it("G3 scenes", () => {
    const seats = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ id: `s${i}`, code: `C${i}` }));
    const scenes: [string, RoomLayout, Record<string, SeatShape>?][] = [
      ["default0", defaultLayout(seats(0))],
      ["default1", defaultLayout(seats(1))],
      ["default5", defaultLayout(seats(5))],
      ["default30", defaultLayout(seats(30))],
      ["signin", SIGNIN_SCENE],
      ...Object.entries(WORLD_LAYOUTS).map(([id, l]): [string, RoomLayout] => [`world:${id}`, l]),
      ["demo", DEMO_LAYOUT],
      [
        "demo-shapes",
        {
          ...DEMO_LAYOUT,
          seats: DEMO_LAYOUT.seats.map((s) =>
            s.id === "seat-a2" ? { ...s, sprite: "chair.office", rotation: 180 } : s,
          ),
        },
        {
          "seat-a1": { mode: "desk", deskKey: "desk.single", chairKey: null },
          "seat-a2": CHAIR_SHAPE,
        },
      ],
    ];
    const out: Record<string, unknown> = {};
    for (const [name, layout, shapes] of scenes) {
      const b = layoutBody(layout);
      const stored = {
        gridW: layout.w,
        gridH: layout.h,
        floorZones: layout.floors,
      };
      const seatRowsOf: StoredSeat[] = layout.seats.map((s) => ({
        id: s.id,
        code: s.code,
        placement: { sprite: s.sprite, x: s.x, y: s.y, rotation: s.rotation },
        shape: shapes?.[s.id],
      }));
      const fxRows: StoredFixture[] = layout.fixtures.map((f) => ({ ...f }));
      const resolved = resolve(stored, seatRowsOf, fxRows, READ);
      out[name] = {
        reg: res(rules({ ...layout, seats: b.seats, fixtures: b.fixtures }, "registry")),
        resolveRegistry: resolvedStr(resolve(stored, seatRowsOf, fxRows, "registry")),
        resolveRead: resolvedStr(resolved),
        // The walk grid takes validated layouts (a resolved one, or an editor draft); the raw scenes of the
        // sign-in and world rooms are never walked and use frames the validator refuses, so only the resolved
        // layout is walked here, plus the raw layout of the scenes that are valid as they are.
        walkResolved: walkStr(walk(resolved.layout, READ, shapes)),
        ...(VALID_RAW.has(name) ? { walk: walkStr(walk(layout, READ, shapes)) } : {}),
      };
    }
    expect(out).toMatchSnapshot();
  });

  it("G4 invalid edges", () => {
    const lines: string[] = [];
    const cases: [string, "seat" | "fixture", number][] = [
      ["desk.pair", "seat", 0],
      ["desk.pair", "fixture", 0],
      ["wall.t.e", "fixture", 90],
      ["wall.t.e", "seat", 90],
      ["clock.wall", "fixture", 90],
      ["clock.wall", "fixture", 270],
      ["screen.projector", "fixture", 90],
      ["screen.projector", "fixture", 270],
      ["fx.steam.0", "fixture", 0],
      ["device.monitor.e.on", "fixture", 0],
      ["nope", "fixture", 0],
      ["nope", "seat", 0],
      ["__proto__", "fixture", 0],
      ["__proto__", "seat", 0],
      ["constructor", "fixture", 0],
      ["constructor", "seat", 0],
      ["desk.single.s", "seat", 0],
      ["desk.single.s", "fixture", 0],
    ];
    for (const [key, kind, r] of cases) {
      const item = { sprite: key, x: 2, y: 2, rotation: r };
      const b: Body =
        kind === "seat" ? { seats: [item], fixtures: [] } : { seats: [], fixtures: [item] };
      const input = toRules(b);
      // A registry-only key with a bad rotation and no catalog row changes its code at save by design (A1).
      const saveMode = LIB_KEYS.has(key) || r === 0 ? res(rules(input, SAVE)) : "skipped";
      lines.push(
        [
          `${kind} ${at(item)}`,
          `basics=${res(basics(input))}`,
          `reg=${res(rules(input, "registry"))}`,
          `read=${res(rules(input, READ))}`,
          `save=${saveMode}`,
          `vsave=${res(save(toBody(b), "registry"))}`,
          `res=${resolvedStr(resolve(roomOf(), seatRows(b), fixtureRows(b), READ))}`,
        ].join(" | "),
      );
    }
    const zone = { sprite: "floor.wood", x: 0, y: 0, w: 4, h: 4 };
    const floorCases: [string, unknown][] = [
      ["valid", [zone]],
      ["two valid", [zone, { ...zone, sprite: "floor.carpet", x: 4 }]],
      ["non-floor", [{ ...zone, sprite: "plant.large" }]],
      ["directional", [{ ...zone, sprite: "door" }]],
      ["out of bounds", [{ ...zone, x: 8 }]],
      ["extra key", [{ ...zone, extra: 1 }]],
      ["fractional", [{ ...zone, w: 1.5 }]],
      ["not an array", zone],
      ["null entry", [null]],
    ];
    for (const [name, raw] of floorCases) {
      lines.push(`floors ${name} ${JSON.stringify(floors(raw, W, H))}`);
    }
    expect(lines).toMatchSnapshot();
  });

  it("G5 resized catalog", () => {
    const size: Record<string, [number, number]> = {
      "prop.mug": [3, 1],
      "screen.projector": [3, 1],
      "bin.trash": [2, 1],
    };
    const rows: Rows = LIB.map((r) =>
      size[r.builtinKey]
        ? { builtinKey: r.builtinKey, w: size[r.builtinKey][0], h: size[r.builtinKey][1] }
        : r,
    );
    const read: Mode = { read: rows };
    const saveMode: Mode = { saveMode: rows };
    const lines: string[] = [];
    for (const key of Object.keys(size)) {
      for (const r of ROTATIONS) {
        for (const [x, y] of POSITIONS) {
          const b: Body = { seats: [], fixtures: [{ sprite: key, x, y, rotation: r }] };
          const input = toRules(b);
          lines.push(
            `${key} r${r} @${x},${y} read=${res(rules(input, read))} save=${res(rules(input, saveMode))} res=${resolvedStr(
              resolve(roomOf(), [], fixtureRows(b), read),
            )}`,
          );
        }
      }
    }
    const scene: RoomLayout = {
      w: W,
      h: H,
      floors: [{ sprite: "floor.wood", x: 0, y: 0, w: W, h: H }],
      seats: [{ id: "s1", code: "A1", sprite: "desk.single", x: 3, y: 4, rotation: 0 }],
      fixtures: [
        { id: "d", sprite: "door", x: 0, y: 3, rotation: 90 },
        { id: "m", sprite: "prop.mug", x: 1, y: 1, rotation: 0 },
        { id: "p", sprite: "screen.projector", x: 4, y: 0, rotation: 180 },
        { id: "t", sprite: "bin.trash", x: 6, y: 5, rotation: 90 },
      ],
    };
    const b = layoutBody(scene);
    expect({
      lines,
      reg: res(rules({ ...scene, seats: b.seats, fixtures: b.fixtures }, read)),
      resolve: resolvedStr(
        resolve(
          { gridW: W, gridH: H, floorZones: scene.floors },
          scene.seats.map((s) => ({
            id: s.id,
            code: s.code,
            placement: { sprite: s.sprite, x: s.x, y: s.y, rotation: s.rotation },
          })),
          scene.fixtures,
          read,
        ),
      ),
      walk: walkStr(walk(scene, read)),
    }).toMatchSnapshot();
  });
});
