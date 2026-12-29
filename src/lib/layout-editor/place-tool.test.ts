import { describe, expect, it } from "vitest";
import { specsWithSizes } from "@/lib/sprites/item-spec";
import { REGISTRY } from "@/lib/sprites/registry";
import { LAYOUT_LIMITS, footprintOf, registryFootprints } from "@/lib/validate/layout";
import { deleteItems, draftFromLayout, moveItems, rotateItems } from "./draft";
import { paletteEntries } from "./palette";
import {
  nextTool,
  parseRoomSize,
  parseWhole,
  placementPreview,
  reconcileTool,
  sameTool,
  tryPlace,
  type Tool,
} from "./place-tool";

const unit = paletteEntries().find(
  (e) =>
    e.kind === "fixture" &&
    !e.directional &&
    REGISTRY[e.sprite]?.blocks === true &&
    footprintOf(e.sprite, 0)?.join() === "1,1",
)!.sprite;
const SEAT_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SEAT_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const room = (fixtures: number, w = 64, h = 64) =>
  draftFromLayout(
    {
      w,
      h,
      floors: [],
      seats: [],
      fixtures: Array.from({ length: fixtures }, (_, k) => ({
        id: "",
        sprite: unit,
        x: k % w,
        y: Math.floor(k / w),
        rotation: 0 as const,
      })),
    },
    [
      { id: SEAT_A, code: "Phòng-A-03" },
      { id: SEAT_B, code: "Phòng-A-04" },
    ],
  );

const fx: Tool = { kind: "fixture", sprite: unit };

describe("place tool", () => {
  it("tryPlace fixture: ok returns the draft and key f:<nextKey>; a taken or off-room tile returns the core code; a seat sprite is refused as layout_unknown_sprite", () => {
    const d = room(1, 12, 8);
    const r = tryPlace(d, fx, 5, 5);
    expect(r.ok && r.key).toBe("f:1");
    expect(r.ok && r.draft.items).toHaveLength(2);
    expect(tryPlace(d, fx, 0, 0)).toEqual({ ok: false, code: "layout_overlap" });
    expect(tryPlace(d, fx, 12, 0)).toEqual({ ok: false, code: "layout_out_of_bounds" });
    expect(tryPlace(d, { kind: "fixture", sprite: "desk.single" }, 5, 5)).toEqual({
      ok: false,
      code: "layout_unknown_sprite",
    });
  });

  it("chair.public is a placeable fixture in all 4 rotations (GAME-026)", () => {
    expect(paletteEntries().some((e) => e.sprite === "chair.public" && e.kind === "fixture")).toBe(
      true,
    );
    const placed = tryPlace(room(1, 12, 8), { kind: "fixture", sprite: "chair.public" }, 5, 5);
    if (!placed.ok) throw new Error(placed.code);
    let draft = placed.draft;
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) {
      seen.push(draft.items.find((it) => it.key === placed.key)!.rotation);
      const turned = rotateItems(draft, [placed.key]);
      if (!turned.ok) throw new Error(turned.code);
      draft = turned.draft;
    }
    expect(seen).toEqual([0, 90, 180, 270]);
    expect(draft.items.find((it) => it.key === placed.key)!.rotation).toBe(0);
  });

  it("tryPlace refuses fixture_limit at LAYOUT_LIMITS.fixtures, allows at limit − 1", () => {
    const max = LAYOUT_LIMITS.fixtures;
    const last = draftFromLayout(layoutOf(max - 1), []);
    expect(tryPlace(last, fx, 63, 63).ok).toBe(true);
    const full = draftFromLayout(layoutOf(max), []);
    expect(tryPlace(full, fx, 63, 63)).toEqual({ ok: false, code: "fixture_limit" });
  });

  it("tryPlace tray: ok returns key s:<id> and removes the seat from the tray; an id not in the tray is refused", () => {
    const d = room(0, 12, 8);
    const r = tryPlace(d, { kind: "tray", seatId: SEAT_A }, 1, 1);
    expect(r.ok && r.key).toBe(`s:${SEAT_A}`);
    expect(r.ok && r.draft.tray.map((t) => t.id)).toEqual([SEAT_B]);
    expect(tryPlace(d, { kind: "tray", seatId: "nope" }, 1, 1).ok).toBe(false);
  });

  it("placementPreview gives the tile, the footprint size at rotation 0 and ok/refused (incl. fixture_limit), and null without a tool", () => {
    const d = room(1, 12, 8);
    expect(placementPreview(d, fx, { x: 4, y: 4 })).toEqual({ x: 4, y: 4, w: 1, h: 1, ok: true });
    expect(placementPreview(d, fx, { x: 0, y: 0 })?.ok).toBe(false);
    expect(placementPreview(d, null, { x: 4, y: 4 })).toBeNull();
    expect(placementPreview(d, fx, null)).toBeNull();
    const tray = placementPreview(d, { kind: "tray", seatId: SEAT_A }, { x: 3, y: 3 });
    expect(tray?.ok).toBe(true);
    const full = draftFromLayout(layoutOf(LAYOUT_LIMITS.fixtures), []);
    expect(placementPreview(full, fx, { x: 63, y: 63 })?.ok).toBe(false);
  });

  it("nextTool keeps a fixture tool; a tray tool moves to tray[0] or null", () => {
    const d = room(0, 12, 8);
    expect(nextTool(fx, d)).toBe(fx);
    expect(nextTool({ kind: "tray", seatId: SEAT_A }, d)).toEqual({ kind: "tray", seatId: SEAT_A });
    expect(nextTool({ kind: "tray", seatId: SEAT_A }, { ...d, tray: [] })).toBeNull();
  });

  it("tryPlace desk: ok gives key n:<nextKey>, seatId null; refused on a taken tile; seat_limit when seats plus tray reach LAYOUT_LIMITS.seats; a fixture tool with desk.single is still refused", () => {
    const d = room(1, 12, 8);
    const desk: Tool = { kind: "desk" };
    const r = tryPlace(d, desk, 5, 5);
    expect(r.ok && r.key).toBe(`n:${d.nextKey}`);
    const item = r.ok ? r.draft.items.find((i) => i.key === r.key) : undefined;
    expect(item).toMatchObject({ kind: "seat", sprite: "desk.single", seatId: null, code: null });
    expect(tryPlace(d, desk, 0, 0)).toEqual({ ok: false, code: "layout_overlap" });
    const tray = (n: number) =>
      Array.from({ length: n }, (_, k) => ({ id: `t${k}`, code: `R-${k}` }));
    expect(tryPlace({ ...d, tray: tray(LAYOUT_LIMITS.seats - 1) }, desk, 5, 5).ok).toBe(true);
    expect(tryPlace({ ...d, tray: tray(LAYOUT_LIMITS.seats) }, desk, 5, 5)).toEqual({
      ok: false,
      code: "seat_limit",
    });
    expect(tryPlace(d, { kind: "fixture", sprite: "desk.single" }, 5, 5).ok).toBe(false);
  });

  it("placementPreview with a desk tool uses the desk.single footprint; sameTool desk = desk; nextTool keeps a desk tool", () => {
    const d = room(1, 12, 8);
    const desk: Tool = { kind: "desk" };
    const [w, h] = footprintOf("desk.single", 0) ?? [1, 1];
    expect(placementPreview(d, desk, { x: 4, y: 4 })).toEqual({ x: 4, y: 4, w, h, ok: true });
    expect(sameTool(desk, { kind: "desk" })).toBe(true);
    expect(sameTool(desk, fx)).toBe(false);
    expect(sameTool(fx, desk)).toBe(false);
    expect(nextTool(desk, d)).toBe(desk);
  });

  it("reconcileTool clears a tray tool whose seat is not in the tray; keeps fixture tools", () => {
    const d = room(0, 12, 8);
    expect(reconcileTool({ kind: "tray", seatId: "gone" }, d)).toBeNull();
    const t: Tool = { kind: "tray", seatId: SEAT_B };
    expect(reconcileTool(t, d)).toBe(t);
    expect(reconcileTool(fx, d)).toBe(fx);
    expect(reconcileTool(null, d)).toBeNull();
  });

  it("parseWhole accepts '0', ' 12 '; rejects '', '1.5', '-1', '1e2', 'abc'", () => {
    expect(parseWhole("0")).toBe(0);
    expect(parseWhole(" 12 ")).toBe(12);
    for (const bad of ["", "1.5", "-1", "1e2", "abc"]) expect(parseWhole(bad)).toBeNull();
  });

  it("parseRoomSize accepts 1 and 64; rejects 0, 65, empty and non-integers", () => {
    expect(parseRoomSize("1", "64")).toEqual({ ok: true, w: 1, h: 64 });
    for (const [w, h] of [
      ["0", "5"],
      ["5", "65"],
      ["", "5"],
      ["5", "2.5"],
    ]) {
      expect(parseRoomSize(w, h)).toEqual({ ok: false });
    }
  });
});

function layoutOf(n: number) {
  return {
    w: 64,
    h: 64,
    floors: [],
    seats: [],
    fixtures: Array.from({ length: n }, (_, k) => ({
      id: "",
      sprite: unit,
      x: k % 64,
      y: Math.floor(k / 64),
      rotation: 0 as const,
    })),
  };
}

describe("place tool on desks (D61)", () => {
  const mug: Tool = { kind: "fixture", sprite: "prop.mug" };
  const withDesk = () =>
    draftFromLayout(
      {
        w: 12,
        h: 8,
        floors: [],
        seats: [{ id: SEAT_A, code: "R-1", sprite: "desk.single", x: 2, y: 2, rotation: 0 }],
        fixtures: [],
      },
      [],
    );

  it("a fixture on any desk tile is refused (ghost not ok)", () => {
    const d = withDesk();
    for (const x of [2, 3]) {
      expect(tryPlace(d, mug, x, 2)).toEqual({ ok: false, code: "layout_fixture_on_desk" });
      expect(placementPreview(d, mug, { x, y: 2 })?.ok).toBe(false);
    }
    expect(placementPreview(d, mug, { x: 4, y: 2 })?.ok).toBe(true);
  });
});

describe("catalog lookup", () => {
  const wide = specsWithSizes((k) => (k === unit ? [3, 1] : registryFootprints(k)));
  const mug: Tool = { kind: "fixture", sprite: unit };
  const d = draftFromLayout(
    {
      w: 12,
      h: 8,
      floors: [],
      seats: [],
      fixtures: [{ id: "", sprite: unit, x: 5, y: 2, rotation: 0 }],
    },
    [],
  );

  it("the ghost has the catalog size and tryPlace refuses an overlap the registry size would allow", () => {
    expect(placementPreview(d, mug, { x: 3, y: 2 }, wide)).toMatchObject({ w: 3, h: 1, ok: false });
    expect(placementPreview(d, mug, { x: 3, y: 2 })?.ok).toBe(true);
    expect(tryPlace(d, mug, 3, 2, wide).ok).toBe(false);
    expect(tryPlace(d, mug, 3, 2).ok).toBe(true);
  });
});

describe("kiosk placement (SIM-218)", () => {
  const kt: Tool = { kind: "fixture", sprite: "kiosk.lottery" };
  it("placing a second kiosk is refused kiosk_limit; placing after removing the first works", () => {
    const first = tryPlace(room(0, 12, 8), kt, 0, 0);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(tryPlace(first.draft, kt, 5, 5)).toEqual({ ok: false, code: "kiosk_limit" });
    const removed = deleteItems(first.draft, [first.key]);
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(tryPlace(removed.draft, kt, 5, 5).ok).toBe(true);
  });
});

describe("pet arena placement (SIM-263)", () => {
  const arena: Tool = { kind: "fixture", sprite: "arena.pet" };

  it("placing a second arena is refused arena_limit; placing after removing the first works", () => {
    const first = tryPlace(room(0, 12, 8), arena, 0, 0);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(tryPlace(first.draft, arena, 5, 5)).toEqual({ ok: false, code: "arena_limit" });
    const removed = deleteItems(first.draft, [first.key]);
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(tryPlace(removed.draft, arena, 5, 5).ok).toBe(true);
  });

  it("a draft that already has two arenas can delete one", () => {
    const fx = (x: number) => ({ id: "", sprite: "arena.pet", x, y: 0, rotation: 0 as const });
    const d = draftFromLayout({ w: 12, h: 8, floors: [], seats: [], fixtures: [fx(0), fx(5)] }, []);
    expect(deleteItems(d, [d.items[0]!.key]).ok).toBe(true);
  });
});

describe("xì dách table placement (SIM-282)", () => {
  const table: Tool = { kind: "fixture", sprite: "table.xidach" };

  it("placing a second table is refused xidach_table_limit; placing after removing the first works", () => {
    const first = tryPlace(room(0, 12, 8), table, 0, 0);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(tryPlace(first.draft, table, 5, 5)).toEqual({ ok: false, code: "xidach_table_limit" });
    const removed = deleteItems(first.draft, [first.key]);
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(tryPlace(removed.draft, table, 5, 5).ok).toBe(true);
  });

  it("a draft that already has two tables can delete one", () => {
    const fx = (x: number) => ({ id: "", sprite: "table.xidach", x, y: 0, rotation: 0 as const });
    const d = draftFromLayout({ w: 12, h: 8, floors: [], seats: [], fixtures: [fx(0), fx(5)] }, []);
    expect(deleteItems(d, [d.items[0]!.key]).ok).toBe(true);
  });
});

describe("Tết corner placement (SIM-297)", () => {
  const scene: Tool = { kind: "fixture", sprite: "scene.tet" };

  it("placing a second scene is refused scene_limit; placing after removing the first works", () => {
    const first = tryPlace(room(0, 12, 8), scene, 0, 0);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(tryPlace(first.draft, scene, 5, 5)).toEqual({ ok: false, code: "scene_limit" });
    const removed = deleteItems(first.draft, [first.key]);
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(tryPlace(removed.draft, scene, 5, 5).ok).toBe(true);
  });
});

describe("Tết bamboo bench placement (SIM-300)", () => {
  const corner: Tool = { kind: "fixture", sprite: "scene.tet" };
  const bench: Tool = { kind: "fixture", sprite: "scene.tet.bench" };

  it("is refused scene_limit beside the Tết corner, and the reverse", () => {
    for (const [first, second] of [
      [corner, bench],
      [bench, corner],
    ] as const) {
      const placed = tryPlace(room(0, 12, 8), first, 0, 0);
      expect(placed.ok).toBe(true);
      if (!placed.ok) return;
      expect(tryPlace(placed.draft, second, 5, 5)).toEqual({ ok: false, code: "scene_limit" });
    }
  });
});

describe("tug-of-war machine placement (SIM-292)", () => {
  const machine: Tool = { kind: "fixture", sprite: "machine.tug" };
  /** The k-th free place: a machine takes 2x1 tiles, five per row. */
  const spot = (k: number) => [(k % 5) * 2, Math.floor(k / 5)] as const;
  const stored = (n: number) =>
    draftFromLayout(
      {
        w: 12,
        h: 8,
        floors: [],
        seats: [],
        fixtures: Array.from({ length: n }, (_, k) => ({
          id: "",
          sprite: "machine.tug",
          x: spot(k)[0],
          y: spot(k)[1],
          rotation: 0 as const,
        })),
      },
      [],
    );
  const refused = { ok: false, code: "tug_machine_limit" };

  it("the tenth is placed, the eleventh refused; allowed again after deleting one", () => {
    const tenth = tryPlace(stored(9), machine, ...spot(9));
    if (!tenth.ok) throw new Error(tenth.code);
    expect(tryPlace(tenth.draft, machine, ...spot(10))).toEqual(refused);
    const removed = deleteItems(tenth.draft, [tenth.key]);
    if (!removed.ok) throw new Error(removed.code);
    expect(tryPlace(removed.draft, machine, ...spot(10)).ok).toBe(true);
  });

  it("a draft with twelve can delete down to ten; placing and moving are refused meanwhile", () => {
    let draft = stored(12);
    for (const left of [11, 10]) {
      expect(tryPlace(draft, machine, ...spot(12))).toEqual(refused);
      expect(moveItems(draft, [draft.items[0]!.key], 0, 4)).toEqual(refused);
      const removed = deleteItems(draft, [draft.items.at(-1)!.key]);
      if (!removed.ok) throw new Error(removed.code);
      draft = removed.draft;
      expect(draft.items).toHaveLength(left);
    }
    expect(moveItems(draft, [draft.items[0]!.key], 0, 4).ok).toBe(true);
  });
});

describe("jukebox placement (SIM-156)", () => {
  it("placing a second jukebox is refused jukebox_limit; placing after removing the first works", () => {
    const jb: Tool = { kind: "fixture", sprite: "jukebox" };
    const first = tryPlace(room(0, 12, 8), jb, 0, 0);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(tryPlace(first.draft, jb, 5, 5)).toEqual({ ok: false, code: "jukebox_limit" });
    const removed = deleteItems(first.draft, [first.key]);
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(tryPlace(removed.draft, jb, 5, 5).ok).toBe(true);
  });
});
