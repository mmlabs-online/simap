import { describe, expect, it } from "vitest";
import type { SeatShapeRef } from "@/lib/seat-sets/shape";
import { emptySetArt } from "@/lib/seat-sets/art";
import type { SeatSetDto } from "@/lib/seat-sets/types";
import type { LayoutSaveValue, RoomLayout } from "@/lib/sprites/layout";
import type { MapView } from "@/lib/sprites/map-view";
import { validateLayoutSave } from "@/lib/validate/layout";
import {
  deleteItems,
  draftFromLayout,
  moveItems,
  placeFromTray,
  placeItem,
  placeSeat,
  rotateItems,
  switchSeatSet,
} from "./draft";
import { editorFlags, editorReducer, initEditor, savePayload } from "./editor-state";
import { placementPreview, reconcileTool, sameTool, tryPlace } from "./place-tool";
import { draftWarnings } from "./reachability";
import { createGroups, isDirty, planSave, restoreRemovedSeat } from "./save-plan";
import { runSave, type SaveApi } from "./save-run";
import {
  STANDARD_REF,
  draftSeatArt,
  draftShapes,
  hiddenNewSeatSets,
  seatSetOf,
  toShapeRef,
} from "./seat-sets";
import { itemAt, footprintBox } from "./tiles";
import type { Draft, OpResult } from "./types";
import { registryFootprints, seatPartsOf } from "@/lib/validate/layout";
import { registrySpecs } from "@/lib/sprites/item-spec";

const A = "00000000-0000-4000-8000-00000000000a";
const T = "00000000-0000-4000-8000-0000000000f1";

const dto = (id: string, mode: SeatSetDto["mode"], over: Partial<SeatSetDto> = {}): SeatSetDto => ({
  id,
  name: id,
  mode,
  deskKey: mode === "chair" ? null : "desk.single",
  chairKey: mode === "desk" ? null : "chair.office",
  hidden: false,
  isDefault: false,
  ...over,
});
const ref = (id: string, mode: SeatSetDto["mode"]) => toShapeRef(dto(id, mode))!;
const CHAIR = ref("set-chair", "chair");
const DESK = ref("set-desk", "desk");
const BOTH = ref("set-both", "desk_chair");

const room = (over: Partial<RoomLayout> = {}): RoomLayout => ({
  w: 12,
  h: 8,
  floors: [],
  seats: [],
  fixtures: [],
  ...over,
});
const empty = (over: Partial<RoomLayout> = {}) => draftFromLayout(room(over), []);
const ok = (r: OpResult): Draft => {
  if (!r.ok) throw new Error(`refused: ${r.code}`);
  return r.draft;
};

describe("seat-sets helpers", () => {
  it("toShapeRef maps each mode, and null for inconsistent keys", () => {
    expect(toShapeRef(dto("a", "chair"))).toEqual({
      mode: "chair",
      deskKey: null,
      chairKey: "chair.office",
      setId: "a",
    });
    expect(toShapeRef(dto("a", "desk"))?.mode).toBe("desk");
    expect(toShapeRef(dto("a", "desk_chair"))?.mode).toBe("desk_chair");
    expect(toShapeRef(dto("a", "chair", { deskKey: "desk.single" }))).toBeNull();
  });

  it("seatSetOf: an item without a set is Standard with setId null", () => {
    expect(seatSetOf({})).toBe(STANDARD_REF);
    expect(STANDARD_REF.setId).toBeNull();
    expect(seatSetOf({ set: CHAIR })).toBe(CHAIR);
  });

  it("draftShapes keys by seatId, else by local key; fixtures are absent", () => {
    const d0 = empty({
      seats: [{ id: A, code: "R-1", sprite: "chair.office", x: 1, y: 1, rotation: 0 }],
      fixtures: [{ id: "", sprite: "plant.large", x: 5, y: 5, rotation: 0 }],
    });
    const d = ok(
      placeSeat(
        { ...d0, items: d0.items.map((i) => (i.seatId ? { ...i, set: CHAIR } : i)) },
        DESK,
        3,
        3,
      ),
    );
    const shapes = draftShapes(d);
    expect(Object.keys(shapes).sort()).toEqual([A, "n:1"].sort());
    expect(shapes[A]).toEqual({ mode: "chair", deskKey: null, chairKey: "chair.office" });
    expect(shapes["n:1"]?.mode).toBe("desk");
    expect("setId" in shapes[A]!).toBe(false);
  });

  it("hiddenNewSeatSets: new or stored-unplaced seats of a hidden set count; placed seats do not", () => {
    const sets = [
      dto("set-chair", "chair", { name: "Zeta", hidden: true }),
      dto("set-desk", "desk", { name: "Alpha", hidden: true }),
    ];
    const base = draftFromLayout(
      room({ seats: [{ id: A, code: "R-1", sprite: "chair.office", x: 1, y: 1, rotation: 0 }] }),
      [{ id: T, code: "R-2" }],
    );
    const placed = { ...base, items: base.items.map((i) => ({ ...i, set: CHAIR })) };
    // the stored seat is already in the hidden set: it keeps working
    const stored = { ...base, items: placed.items };
    expect(hiddenNewSeatSets(placed, stored, sets)).toEqual([]);
    const withNew = ok(placeSeat(ok(placeSeat(placed, DESK, 5, 5)), DESK, 7, 5));
    expect(hiddenNewSeatSets(withNew, stored, sets)).toEqual(["Alpha"]);
    const trayed = { ...placed, tray: [{ id: T, code: "R-2", set: CHAIR }] };
    const back = ok(placeFromTray(trayed, T, 6, 3));
    expect(hiddenNewSeatSets(back, trayed, sets)).toEqual(["Zeta"]);
    expect(hiddenNewSeatSets(ok(placeSeat(placed, BOTH, 5, 5)), stored, sets)).toEqual([]);
  });
});

describe("draft per mode", () => {
  it("draftFromLayout keeps seatShapes on items and tray; a missing entry means Standard", () => {
    const d = draftFromLayout(
      room({ seats: [{ id: A, code: "R-1", sprite: "chair.office", x: 1, y: 1, rotation: 0 }] }),
      [{ id: T, code: "R-2" }],
      { [A]: CHAIR, [T]: DESK },
    );
    expect(d.items[0]!.set).toEqual(CHAIR);
    expect(d.tray[0]!.set).toEqual(DESK);
    const plain = draftFromLayout(room(), [{ id: T, code: "R-2" }]);
    expect(plain.tray[0]).toEqual({ id: T, code: "R-2" });
  });

  it("placeSeat desk_chair equals placeItem(desk.single) except the set", () => {
    const a = ok(placeSeat(empty(), BOTH, 2, 2));
    const b = ok(placeItem(empty(), "desk.single", 2, 2));
    expect({ ...a.items[0], set: undefined }).toEqual({ ...b.items[0], set: undefined });
    expect(b.items[0]!.set).toBeUndefined();
  });

  it("placeSeat desk only: the spot tile off the grid is out of bounds, under a blocker an overlap", () => {
    expect(placeSeat(empty(), DESK, 10, 6).ok).toBe(true);
    expect(placeSeat(empty(), DESK, 10, 7)).toEqual({ ok: false, code: "layout_out_of_bounds" });
  });

  it("placeSeat chair only: corners ok, sprite is the chair, a blocker is an overlap, never fixture_on_desk", () => {
    for (const [x, y] of [
      [0, 0],
      [11, 7],
    ] as const) {
      const d = ok(placeSeat(empty(), CHAIR, x, y));
      expect(d.items[0]!.sprite).toBe("chair.office");
    }
    const blocked = empty({
      fixtures: [{ id: "", sprite: "plant.large", x: 4, y: 4, rotation: 0 }],
    });
    expect(placeSeat(blocked, CHAIR, 4, 4)).toEqual({ ok: false, code: "layout_overlap" });
  });

  it("chair-only seat: move, rotate through 4 turns, delete keeps {id, code, set} in removed", () => {
    const d0 = draftFromLayout(
      room({ seats: [{ id: A, code: "R-1", sprite: "chair.office", x: 3, y: 3, rotation: 0 }] }),
      [],
      { [A]: CHAIR },
    );
    const key = `s:${A}`;
    const moved = ok(moveItems(d0, [key], 2, 1));
    expect([moved.items[0]!.x, moved.items[0]!.y]).toEqual([5, 4]);
    let d = moved;
    const turns: number[] = [];
    for (let i = 0; i < 4; i++) {
      d = ok(rotateItems(d, [key]));
      turns.push(d.items[0]!.rotation);
    }
    expect(turns).toEqual([90, 180, 270, 0]);
    expect(ok(deleteItems(d, [key])).removed).toEqual([{ id: A, code: "R-1", set: CHAIR }]);
  });

  it("placeFromTray restores the ref's set and uses its anchor sprite", () => {
    const d = draftFromLayout(room(), [{ id: T, code: "R-2" }], { [T]: CHAIR });
    const r = ok(placeFromTray(d, T, 2, 2));
    expect(r.items[0]).toMatchObject({ sprite: "chair.office", set: CHAIR, seatId: T });
  });

  it("tiles: a chair-only seat is hit and boxed by its one tile", () => {
    const d = ok(placeSeat(empty(), CHAIR, 4, 4));
    expect(itemAt(d, 4, 4, registrySpecs)?.key).toBe(d.items[0]!.key);
    expect(itemAt(d, 5, 4, registrySpecs)).toBeNull();
    expect(footprintBox(d.items[0]!, registrySpecs)).toMatchObject({ w: 1, h: 1 });
  });
});

describe("place tool with a set", () => {
  it("tryPlace per mode: key n:<k>, item set = tool set, sprite = anchor", () => {
    for (const [set, sprite] of [
      [BOTH, "desk.single"],
      [DESK, "desk.single"],
      [CHAIR, "chair.office"],
    ] as const) {
      const r = tryPlace(empty(), { kind: "desk", set }, 3, 3);
      expect(r.ok && r.key).toBe("n:0");
      expect(r.ok && r.draft.items[0]).toMatchObject({ sprite, set });
    }
  });

  it("placementPreview: chair-only ghost is 1x1, desk modes 2x1; not ok where the desk-only spot is off the grid", () => {
    const tile = { x: 11, y: 7 };
    expect(placementPreview(empty(), { kind: "desk", set: CHAIR }, tile)).toMatchObject({
      w: 1,
      h: 1,
      ok: true,
    });
    const p = placementPreview(empty(), { kind: "desk", set: DESK }, { x: 11, y: 0 })!;
    expect([p.w, p.h]).toEqual([2, 1]);
    expect(p.ok).toBe(false);
  });

  it("sameTool by set id; reconcileTool drops a set tool whose id is not visible", () => {
    expect(sameTool({ kind: "desk", set: DESK }, { kind: "desk", set: DESK })).toBe(true);
    expect(sameTool({ kind: "desk", set: DESK }, { kind: "desk", set: CHAIR })).toBe(false);
    expect(sameTool({ kind: "desk" }, { kind: "desk" })).toBe(true);
    expect(reconcileTool({ kind: "desk", set: DESK }, empty(), new Set(["x"]))).toBeNull();
    expect(
      reconcileTool({ kind: "desk", set: DESK }, empty(), new Set(["set-desk"])),
    ).not.toBeNull();
    const fx = { kind: "fixture", sprite: "plant.large" } as const;
    expect(reconcileTool(fx, empty(), new Set())).toBe(fx);
  });

  it("a fixture tool with a desk or chair key is layout_unknown_sprite", () => {
    for (const sprite of ["desk.single", "chair.office"]) {
      expect(tryPlace(empty(), { kind: "fixture", sprite }, 1, 1)).toEqual({
        ok: false,
        code: "layout_unknown_sprite",
      });
    }
  });
});

describe("save with sets", () => {
  const place = (d: Draft, set: SeatShapeRef | null, x: number, y: number) =>
    ok(set ? placeSeat(d, set, x, y) : placeItem(d, "desk.single", x, y));

  it("createGroups: interleaved sets give groups in first-appearance order; Standard is null", () => {
    let d = empty();
    d = place(d, DESK, 0, 0);
    d = place(d, null, 0, 2);
    d = place(d, DESK, 0, 4);
    d = place(d, CHAIR, 5, 5);
    const plan = planSave(d);
    if (!plan.ok) throw new Error("plan");
    expect(createGroups(d, plan.createKeys)).toEqual([
      { seatSetId: "set-desk", keys: ["n:0", "n:2"] },
      { seatSetId: null, keys: ["n:1"] },
      { seatSetId: "set-chair", keys: ["n:3"] },
    ]);
  });

  type Added = { n: number; seatSetId: string | null | undefined };
  function fake(refuseSet?: string) {
    const added: Added[] = [];
    const bodies: LayoutSaveValue[] = [];
    let seq = 1;
    const api: SaveApi = {
      remove: async () => ({ ok: true, value: null }),
      add: async (_r, n, seatSetId) => {
        added.push({ n, seatSetId });
        if (seatSetId === refuseSet) return { ok: false, code: "layout_item_hidden" };
        return {
          ok: true,
          value: Array.from({ length: n }, () => {
            const s = seq++;
            return {
              id: `00000000-0000-4000-8000-${(0x2000 + s).toString(16).padStart(12, "0")}`,
              code: `R-${s}`,
              seq: s,
            };
          }),
        };
      },
      saveLayout: async (_r, body) => {
        bodies.push(body);
        return { ok: true, value: { version: 2 } as unknown as MapView };
      },
    };
    return { api, added, bodies };
  }
  const run = (d: Draft, f: ReturnType<typeof fake>, base: Draft = empty()) =>
    runSave({ draft: d, baseline: base, baseVersion: 1, roomId: "r" }, f.api);

  it("two sets: one add per set with its id; the PUT carries every created id", async () => {
    let d = place(empty(), DESK, 0, 0);
    d = place(d, CHAIR, 5, 5);
    d = place(d, DESK, 0, 4);
    const f = fake();
    expect((await run(d, f)).status).toBe("saved");
    expect(f.added).toEqual([
      { n: 2, seatSetId: "set-desk" },
      { n: 1, seatSetId: "set-chair" },
    ]);
    expect(f.bodies[0]!.seats).toHaveLength(3);
    expect(new Set(f.bodies[0]!.seats.map((s) => s.id)).size).toBe(3);
    expect(f.bodies[0]!.seats.find((s) => s.sprite === "chair.office")).toBeDefined();
  });

  it("a refused second group keeps the first group's seats (progress, reset)", async () => {
    let d = place(empty(), DESK, 0, 0);
    d = place(d, CHAIR, 5, 5);
    const out = await run(d, fake("set-chair"));
    if (out.status !== "failed") throw new Error("expected failed");
    expect(out.code).toBe("layout_item_hidden");
    expect(out.detail).toMatchObject({ stage: "create", created: 1 });
    expect(out.progress?.reset).toBe(true);
    expect(out.progress?.draft.items.filter((i) => i.seatId !== null)).toHaveLength(1);
  });

  it("Standard-only save: seatSetId null on every add; the PUT body is the usual one", async () => {
    const d = place(empty(), null, 0, 0);
    const f = fake();
    await run(d, f);
    expect(f.added).toEqual([{ n: 1, seatSetId: null }]);
    expect(f.bodies[0]!.seats).toHaveLength(1);
    expect(f.bodies[0]!.seats[0]).not.toHaveProperty("seatSetId");
  });

  it("a refused DELETE of a chair-only seat restores it with its set (map, else tray)", () => {
    const base = draftFromLayout(
      room({ seats: [{ id: A, code: "R-1", sprite: "chair.office", x: 3, y: 3, rotation: 0 }] }),
      [],
      { [A]: CHAIR },
    );
    const gone = ok(deleteItems(base, [`s:${A}`]));
    const back = restoreRemovedSeat(gone, base, A);
    expect(back.items[0]).toMatchObject({ seatId: A, sprite: "chair.office", set: CHAIR });
    const blocked = ok(placeItem(gone, "plant.large", 3, 3));
    const tray = restoreRemovedSeat(blocked, base, A);
    expect(tray.tray).toEqual([{ id: A, code: "R-1", set: CHAIR }]);
  });
});

describe("editor state with sets", () => {
  const view = (over: Partial<MapView> = {}): MapView =>
    ({
      layout: room({
        seats: [{ id: A, code: "R-1", sprite: "desk.single", x: 2, y: 2, rotation: 0 }],
        fixtures: [{ id: "", sprite: "door", x: 0, y: 3, rotation: 0 }],
      }),
      version: 3,
      unplaced: [],
      items: [],
      seatDevices: {},
      truncated: false,
      ...over,
    }) as unknown as MapView;

  it("a Standard view with seatShapes is not dirty and saves like one without", () => {
    const plain = initEditor(view());
    const withShapes = initEditor(view({ seatShapes: { [A]: { ...STANDARD_REF, setId: "def" } } }));
    expect(isDirty(withShapes.baseline, withShapes.history.present)).toBe(false);
    expect(editorFlags(withShapes).dirty).toBe(false);
    const a = savePayload(plain);
    const b = savePayload(withShapes);
    expect(a.ok && b.ok && b.value).toEqual(a.ok && a.value);
  });

  it("place a chair-only set, then savePayload is ok (shapes reach the dry run)", () => {
    let s = initEditor(view(), [], [dto("set-chair", "chair")]);
    s = editorReducer(s, { type: "arm", tool: { kind: "desk", set: CHAIR } });
    s = editorReducer(s, { type: "place", x: 6, y: 5 });
    expect(s.history.present.items.some((i) => i.sprite === "chair.office")).toBe(true);
    expect(savePayload(s).ok).toBe(true);
    expect(validateLayoutSave((savePayload(s) as { value: unknown }).value).ok).toBe(false);
  });

  it("seatSets action stores the sets and disarms a set that became hidden; a fixture tool stays", () => {
    let s = initEditor(view(), [], [dto("set-desk", "desk")]);
    s = editorReducer(s, { type: "arm", tool: { kind: "desk", set: DESK } });
    s = editorReducer(s, { type: "seatSets", sets: [dto("set-desk", "desk", { hidden: true })] });
    expect(s.tool).toBeNull();
    expect(s.seatSets).toHaveLength(1);
    s = editorReducer(s, { type: "arm", tool: { kind: "fixture", sprite: "plant.large" } });
    s = editorReducer(s, { type: "seatSets", sets: [] });
    expect(s.tool).toEqual({ kind: "fixture", sprite: "plant.large" });
  });

  it("a new seat of a hidden set is refused with layout_item_hidden; saveBlock is invalid", () => {
    let s = initEditor(view(), [], [dto("set-desk", "desk")]);
    s = editorReducer(s, { type: "arm", tool: { kind: "desk", set: DESK } });
    s = editorReducer(s, { type: "place", x: 6, y: 5 });
    expect(savePayload(s).ok).toBe(true);
    s = editorReducer(s, { type: "seatSets", sets: [dto("set-desk", "desk", { hidden: true })] });
    expect(savePayload(s)).toEqual({ ok: false, reason: "invalid", code: "layout_item_hidden" });
    expect(editorFlags(s).saveBlock).toBe("invalid");
    expect(editorFlags(s).canSave).toBe(false);
  });
});

describe("reachability with shapes", () => {
  it("a chair-only seat beside a door is reachable", () => {
    const d = draftFromLayout(
      room({
        w: 7,
        h: 5,
        seats: [{ id: A, code: "R-1", sprite: "chair.office", x: 3, y: 2, rotation: 0 }],
        fixtures: [{ id: "", sprite: "door", x: 0, y: 0, rotation: 0 }],
      }),
      [],
      { [A]: CHAIR },
    );
    expect(draftWarnings(d, registrySpecs)).toEqual({ noDoor: false, unreachable: [] });
  });
});

describe("switching a placed seat's set (SIM-112)", () => {
  const ROTS = [0, 90, 180, 270] as const;
  const seatLayout = (sprite: string, x: number, y: number, rotation: 0 | 90 | 180 | 270) =>
    room({ seats: [{ id: A, code: "Phòng-01", sprite, x, y, rotation }] });
  const fromSet = (set: SeatShapeRef, x = 4, y = 3, rotation: 0 | 90 | 180 | 270 = 0) =>
    draftFromLayout(
      seatLayout(set.mode === "chair" ? "chair.office" : "desk.single", x, y, rotation),
      [],
      { [A]: set },
    );
  const spotOf = (d: Draft) => {
    const i = d.items[0]!;
    return seatPartsOf(i, seatSetOf(i), registryFootprints)!.spot;
  };
  const sw = (d: Draft, set: SeatShapeRef) => switchSeatSet(d, `s:${A}`, set, registrySpecs);

  it("desk+chair → desk-only keeps x, y, rotation, key, seatId, code; sprite = desk key; set = target", () => {
    for (const rotation of ROTS) {
      const d = ok(sw(fromSet(BOTH, 4, 3, rotation), DESK));
      expect(d.items[0]).toEqual({
        key: `s:${A}`,
        kind: "seat",
        sprite: "desk.single",
        x: 4,
        y: 3,
        rotation,
        seatId: A,
        code: "Phòng-01",
        set: DESK,
      });
    }
  });

  it("desk+chair → chair-only puts the chair on the old chair spot facing the way the person faced", () => {
    for (const rotation of ROTS) {
      const before = fromSet(BOTH, 4, 3, rotation);
      const d = ok(sw(before, CHAIR));
      const spot = spotOf(before);
      expect(d.items[0]).toMatchObject({ sprite: "chair.office", x: spot.x, y: spot.y, seatId: A });
      expect(spotOf(d)).toEqual({ ...spot, pose: "sit" });
    }
    expect(ok(sw(fromSet(BOTH), CHAIR)).items[0]).toMatchObject({ x: 4, y: 4, rotation: 180 });
  });

  it("chair-only → desk+chair places the desk so its chair spot is the old chair tile (90/270 use the swapped footprint)", () => {
    for (const rotation of ROTS) {
      const before = fromSet(CHAIR, 5, 4, rotation);
      const d = ok(sw(before, BOTH));
      expect(spotOf(d)).toEqual({ ...spotOf(before), pose: "sit" });
      expect(d.items[0]).toMatchObject({ sprite: "desk.single", seatId: A, code: "Phòng-01" });
    }
    expect(ok(sw(fromSet(CHAIR, 5, 4, 0), BOTH)).items[0]).toMatchObject({
      x: 5,
      y: 5,
      rotation: 180,
    });
  });

  it("round trip A → B → A gives back x, y, rotation and the baseline set object; isDirty false", () => {
    const base = fromSet(BOTH, 4, 3, 90);
    const there = ok(sw(base, CHAIR));
    expect(isDirty(base, there)).toBe(true);
    const back = ok(sw(there, BOTH));
    expect(back.items[0]).toMatchObject({ x: 4, y: 3, rotation: 90, sprite: "desk.single" });
    expect(isDirty(base, back)).toBe(false);
  });

  it("chair-only → desk refused when the desk leaves the grid or overlaps a blocker or another seat's chair spot; draft unchanged", () => {
    const edge = fromSet(CHAIR, 4, 7, 0);
    expect(sw(edge, BOTH)).toEqual({ ok: false, code: "layout_out_of_bounds" });
    const blocked = draftFromLayout(
      room({
        seats: [
          { id: A, code: "R-1", sprite: "chair.office", x: 3, y: 3, rotation: 0 },
          { id: T, code: "R-2", sprite: "desk.single", x: 3, y: 4, rotation: 0 },
        ],
      }),
      [],
      { [A]: CHAIR, [T]: DESK },
    );
    expect(sw(blocked, DESK)).toEqual({ ok: false, code: "layout_overlap" });
    expect(blocked.items[0]).toMatchObject({ sprite: "chair.office", x: 3, y: 3 });
    const spotTaken = draftFromLayout(
      room({
        seats: [
          { id: A, code: "R-1", sprite: "chair.office", x: 3, y: 3, rotation: 0 },
          { id: T, code: "R-2", sprite: "desk.single", x: 3, y: 5, rotation: 180 },
        ],
      }),
      [],
      { [A]: CHAIR, [T]: BOTH },
    );
    expect(sw(spotTaken, BOTH)).toEqual({ ok: false, code: "layout_overlap" });
  });

  it("desk → chair-only frees the desk tiles (a fixture placed there afterwards is allowed)", () => {
    const d = ok(sw(fromSet(BOTH), CHAIR));
    expect(placeItem(d, "plant.small", 4, 3).ok).toBe(true);
    expect(placeItem(fromSet(BOTH), "plant.small", 4, 3).ok).toBe(false);
  });

  it("same set returns ok with the identical draft object; a fixture key and an unknown key are refused", () => {
    const d = fromSet(BOTH);
    expect(sw(d, BOTH)).toEqual({ ok: true, draft: d });
    expect((sw(d, BOTH) as { draft: Draft }).draft).toBe(d);
    const withFx = ok(placeItem(d, "plant.small", 0, 0));
    expect(switchSeatSet(withFx, "f:0", CHAIR)).toEqual({
      ok: false,
      code: "layout_unknown_sprite",
    });
    expect(switchSeatSet(d, "s:nope", CHAIR)).toEqual({ ok: false, code: "layout_unknown_sprite" });
  });

  it("a new desk (seatId null) switches too; createGroups then groups it under the target set", () => {
    const d = ok(placeSeat(empty(), BOTH, 4, 3));
    const sw2 = ok(switchSeatSet(d, "n:0", DESK));
    expect(sw2.items[0]).toMatchObject({ seatId: null, set: DESK });
    expect(createGroups(sw2, ["n:0"])).toEqual([{ seatSetId: "set-desk", keys: ["n:0"] }]);
  });

  describe("in the editor state", () => {
    const U_BOTH = "00000000-0000-4000-8000-0000000000b1";
    const U_DESK = "00000000-0000-4000-8000-0000000000b2";
    const U_CHAIR = "00000000-0000-4000-8000-0000000000b3";
    const sets = [
      dto(U_BOTH, "desk_chair", { isDefault: true, name: "Bàn đứng" }),
      dto(U_DESK, "desk"),
      dto(U_CHAIR, "chair"),
    ];
    const view = (): MapView =>
      ({
        layout: seatLayout("desk.single", 4, 3, 0),
        version: 3,
        unplaced: [],
        items: [],
        seatDevices: {},
        truncated: false,
        seatShapes: { [A]: ref(U_BOTH, "desk_chair") },
      }) as unknown as MapView;
    const picked = () =>
      editorReducer(initEditor(view(), [], sets), {
        type: "select",
        key: `s:${A}`,
        additive: false,
      });

    it("one selected seat: history +1, notice done switched, selection kept; undo restores sprite, x, y, rotation and set", () => {
      const s0 = picked();
      const s1 = editorReducer(s0, { type: "switchSet", setId: U_CHAIR });
      expect(s1.history.past).toHaveLength(s0.history.past.length + 1);
      expect(s1.notice).toEqual({ kind: "done", what: "switched" });
      expect(s1.selection).toEqual([`s:${A}`]);
      expect(s1.history.present.items[0]).toMatchObject({
        sprite: "chair.office",
        set: ref(U_CHAIR, "chair"),
      });
      const back = editorReducer(s1, { type: "undo" });
      expect(back.history.present.items[0]).toEqual(s0.history.present.items[0]);
    });

    it("ignores: frozen, 0 or 2 selected, a fixture, an unknown or hidden target, the same set (state identical)", () => {
      const s0 = picked();
      const act = { type: "switchSet", setId: U_CHAIR } as const;
      expect(editorReducer({ ...s0, readOnly: true }, act)).toEqual({ ...s0, readOnly: true });
      expect(editorReducer({ ...s0, save: { status: "saving" } }, act)).toEqual({
        ...s0,
        save: { status: "saving" },
      });
      expect(editorReducer(editorReducer(s0, { type: "selectNone" }), act).history).toBe(
        s0.history,
      );
      const two = { ...s0, selection: [`s:${A}`, "f:0"] };
      expect(editorReducer(two, act)).toBe(two);
      const fx = { ...s0, selection: ["f:0"] };
      expect(editorReducer(fx, act)).toBe(fx);
      expect(editorReducer(s0, { type: "switchSet", setId: "nope" })).toBe(s0);
      const hidden = { ...s0, seatSets: [dto(U_CHAIR, "chair", { hidden: true })] };
      expect(editorReducer(hidden, act)).toBe(hidden);
      expect(editorReducer(s0, { type: "switchSet", setId: U_BOTH })).toBe(s0);
    });

    it("a refused fit: notice refused with the rule code; history, dirty and selection unchanged", () => {
      const v = {
        ...view(),
        layout: seatLayout("chair.office", 4, 7, 0),
        seatShapes: { [A]: ref(U_CHAIR, "chair") },
      };
      const s0 = editorReducer(initEditor(v, [], sets), {
        type: "select",
        key: `s:${A}`,
        additive: false,
      });
      const s1 = editorReducer(s0, { type: "switchSet", setId: U_BOTH });
      expect(s1.notice).toEqual({ kind: "refused", code: "layout_out_of_bounds" });
      expect(s1.history).toBe(s0.history);
      expect(s1.selection).toEqual(s0.selection);
      expect(editorFlags(s1).dirty).toBe(false);
    });

    it("savePayload after a switch is ok and its body carries seatSetId only on the switched seat", () => {
      const v = {
        ...view(),
        layout: room({
          seats: [
            { id: A, code: "R-1", sprite: "desk.single", x: 4, y: 3, rotation: 0 },
            { id: T, code: "R-2", sprite: "desk.single", x: 8, y: 3, rotation: 0 },
          ],
        }),
        seatShapes: { [A]: ref(U_BOTH, "desk_chair"), [T]: ref(U_BOTH, "desk_chair") },
      } as MapView;
      let s = editorReducer(initEditor(v, [], sets), {
        type: "select",
        key: `s:${A}`,
        additive: false,
      });
      s = editorReducer(s, { type: "switchSet", setId: U_DESK });
      const r = savePayload(s);
      if (!r.ok) throw new Error(JSON.stringify(r));
      expect(r.value.seats.map((x) => x.seatSetId)).toEqual([U_DESK, undefined]);
      expect(Object.keys(r.value.seats[1]!).sort()).toEqual(["id", "rotation", "sprite", "x", "y"]);
    });

    it("hiddenNewSeatSets reports a placed seat switched to a set that is now hidden; an unswitched placed seat of a hidden set is not", () => {
      const s = editorReducer(picked(), { type: "switchSet", setId: U_DESK });
      const hiddenSets = [
        dto(U_BOTH, "desk_chair", { hidden: true, name: "Old" }),
        dto(U_DESK, "desk", { hidden: true, name: "Gone" }),
      ];
      const draft = s.history.present;
      expect(hiddenNewSeatSets(draft, s.baseline, hiddenSets)).toEqual(["Gone"]);
      expect(hiddenNewSeatSets(s.baseline, s.baseline, hiddenSets)).toEqual([]);
    });
  });
});

describe("draftSeatArt", () => {
  const withArt = (d: SeatSetDto): SeatSetDto => {
    const art = emptySetArt();
    art.desk.s = { hasImage: true, imageVersion: 2 };
    return { ...d, art };
  };
  const seatsDraft = (set?: SeatShapeRef): Draft => {
    const base = draftFromLayout(
      room({ seats: [{ id: A, code: "A1", sprite: "desk.single", x: 1, y: 1, rotation: 0 }] }),
      [],
    );
    return { ...base, items: base.items.map((i) => ({ ...i, set })) };
  };

  it("uses the draft seat's set; a null set uses the default set; sets without art are absent", () => {
    const a = withArt(dto("set-a", "desk_chair", { isDefault: true }));
    const b = withArt(dto("set-b", "desk"));
    const bare = dto("set-bare", "desk");
    expect(draftSeatArt(seatsDraft(), [a, b])[A]).toMatchObject({ setId: "set-a" });
    expect(draftSeatArt(seatsDraft(ref("set-b", "desk")), [a, b])[A]).toMatchObject({
      setId: "set-b",
    });
    expect(draftSeatArt(seatsDraft(ref("set-bare", "desk")), [a, bare])).toEqual({});
    expect(draftSeatArt(seatsDraft(), [dto("d", "desk_chair", { isDefault: true })])).toEqual({});
  });
});
