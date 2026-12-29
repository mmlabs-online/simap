import { describe, expect, it } from "vitest";
import type { SeatShape } from "@/lib/seat-sets/shape";
import { checkLayoutRulesSpec, validateLayoutSaveSpec } from "@/lib/validate/layout";
import { compilePlan } from "./compile";
import { ruleCode } from "./compile-gate";
import { COMPILE_CATALOG, group, row, seat, testCtx, testPlan } from "./test-catalog";
import type { CompileContext, CompileResult, PlanItem } from "./types";

const item = (id: string, key: string, x: number, y: number): PlanItem => ({
  id,
  item: key,
  x,
  y,
  facing: "s",
});
const plant = (id: string, x: number, y: number) => item(id, "plant.cactus", x, y);
const rug = (id: string, x: number, y: number) => item(id, "rug", x, y);
const errs = (r: CompileResult) => r.errors.map((e) => `${e.ref}:${e.code}`);
const placeholder = (i: number) => `00000000-0000-4000-8000-${i.toString(16).padStart(12, "0")}`;
/** The save body of a result, as the editor would send it (placeholder ids), for the save's own validator. */
const saveBody = (r: CompileResult) => ({
  baseVersion: 0,
  w: r.result.w,
  h: r.result.h,
  floors: r.result.floors,
  seats: r.result.seats.map((s, i) => ({
    id: placeholder(i),
    sprite: s.sprite,
    x: s.x,
    y: s.y,
    rotation: s.rotation,
  })),
  fixtures: r.result.fixtures,
});
const deepFreeze = <T>(v: T): T => {
  if (typeof v === "object" && v !== null && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const k of Object.values(v)) deepFreeze(k);
  }
  return v;
};

const ctx = (over?: Parameters<typeof testCtx>[2]) => testCtx(12, 10, over);
const full = () =>
  testPlan({
    doors: [{ id: "door1", wall: "s", offset: 5, item: "door" }],
    windows: [{ id: "win1", wall: "n", offset: 3, item: "window.single" }],
    floorZones: [{ id: "fl1", item: "floor.wood", x: 1, y: 2, w: 4, h: 3 }],
    deskGroups: [group("g1", { x: 2, y: 3, rows: 1, cols: 3 })],
    furniture: [item("t1", "table.coffee", 6, 6)],
    decor: [item("b1", "custom.3", 4, 0)],
  });

describe("compilePlan: valid plans", () => {
  it("valid plan passes checkLayoutRulesSpec and validateLayoutSaveSpec", () => {
    const c = ctx({ seats: [seat(1), seat(2)] });
    const r = compilePlan(full(), c);
    expect(r.errors).toEqual([]);
    expect(r.result.seats).toHaveLength(3);
    const shapes: Record<string, SeatShape> = {};
    r.result.seats.forEach((_, i) => (shapes[placeholder(i)] = seat(1).set));
    expect(validateLayoutSaveSpec(saveBody(r), c.specs, shapes).ok).toBe(true);
    const body = saveBody(r);
    const rules = checkLayoutRulesSpec(
      { ...body, seats: body.seats.map((s) => ({ ...s, shape: seat(1).set })) },
      c.specs,
    );
    expect(rules).toEqual({ ok: true });
  });

  it("every fixture and floor key is visible (brief or visible wall key)", () => {
    const c = ctx();
    const r = compilePlan(full(), c);
    const visible = new Set([...c.brief.items.map((i) => i.key), ...c.visibleWalls]);
    for (const s of [...r.result.fixtures, ...r.result.floors])
      expect(visible.has(s.sprite)).toBe(true);
    expect(r.result.fixtures.some((f) => f.sprite === "door" && f.rotation === 0)).toBe(true);
  });

  it("no perimeter: no walls, interior = whole grid; openings are refused", () => {
    const c = ctx({ perimeter: false });
    const r = compilePlan(
      testPlan({
        doors: [{ id: "d", wall: "s", offset: 5, item: "door" }],
        deskGroups: [group("g1", { x: 0, y: 0 })],
      }),
      c,
    );
    expect(errs(r)).toEqual(["d:no_perimeter"]);
    expect(r.result.fixtures).toEqual([]);
    expect(r.result.seats).toHaveLength(2);
  });

  it("empty plan: walls only; zero existing seats", () => {
    const r = compilePlan(testPlan(), ctx());
    expect(r.errors).toEqual([]);
    expect(r.result.seats).toEqual([]);
    expect(r.result.fixtures).toHaveLength(12 * 2 + 7 * 2 + 12);
    expect(r.soft).toEqual([]);
  });

  it("frame decides the ring: plan perimeter false still gets the frame's walls", () => {
    const r = compilePlan(testPlan({ walls: { perimeter: false } }), ctx());
    expect(r.result.fixtures.length).toBeGreaterThan(0);
  });

  it("an opening replaces the wall tiles it covers", () => {
    const r = compilePlan(full(), ctx());
    const at = (x: number, y: number) => r.result.fixtures.filter((f) => f.x === x && f.y === y);
    expect(at(5, 8).map((f) => f.sprite)).toEqual(["door"]);
    expect(at(5, 9)).toEqual([]);
    expect(at(3, 1).map((f) => f.sprite)).toEqual(["window.single"]);
    expect(at(4, 1).map((f) => f.sprite)).toEqual(["wall.face"]);
  });
});

describe("compilePlan: failing items", () => {
  it("overlap is attributed to the later item, hint names the earlier ref", () => {
    const r = compilePlan(testPlan({ furniture: [plant("p1", 4, 4), plant("p2", 4, 4)] }), ctx());
    expect(r.errors).toEqual([{ ref: "p2", code: "overlap", hint: "overlaps p1" }]);
    expect(r.result.fixtures.filter((f) => f.sprite === "plant.cactus")).toHaveLength(1);
  });

  it("fixture_on_desk", () => {
    const r = compilePlan(
      testPlan({ deskGroups: [group("g1", { cols: 1 })], furniture: [rug("r1", 2, 3)] }),
      ctx(),
    );
    expect(errs(r)).toEqual(["r1:fixture_on_desk"]);
  });

  it("chair spot on a blocking item", () => {
    const r = compilePlan(
      testPlan({ deskGroups: [group("g1", { cols: 1 })], furniture: [plant("p1", 2, 4)] }),
      ctx(),
    );
    expect(r.errors).toEqual([{ ref: "p1", code: "overlap", hint: "overlaps g1" }]);
  });

  it("desk group box outside the interior -> outside_room", () => {
    const r = compilePlan(testPlan({ deskGroups: [group("g1", { x: 9, cols: 2 })] }), ctx());
    expect(errs(r)).toEqual(["g1:outside_room"]);
    expect(r.result.seats).toEqual([]);
  });

  it("atomic group drop: one desk overlapping an earlier group drops the whole group", () => {
    const r = compilePlan(
      testPlan({
        deskGroups: [group("g1", { x: 2, y: 3, cols: 1 }), group("g2", { x: 3, y: 3, cols: 3 })],
      }),
      ctx(),
    );
    expect(errs(r)).toEqual(["g2:overlap"]);
    expect(r.result.seats).toHaveLength(1);
  });

  it("unknown seat set", () => {
    const r = compilePlan(testPlan({ deskGroups: [group("g1", { seatSet: "Nope" })] }), ctx());
    expect(errs(r)).toEqual(["g1:unknown_seat_set"]);
  });

  it("blocks_aisle for a blocking plant and for another group; non-blocking rug on an aisle is fine", () => {
    const base = { x: 2, y: 3, rows: 2, cols: 2 };
    expect(
      errs(
        compilePlan(
          testPlan({ deskGroups: [group("g1", base)], furniture: [plant("p", 3, 5)] }),
          ctx(),
        ),
      ),
    ).toEqual(["p:blocks_aisle"]);
    expect(
      errs(
        compilePlan(
          testPlan({
            deskGroups: [group("g1", base), group("g2", { x: 6, y: 5, cols: 1, facing: "w" })],
          }),
          ctx(),
        ),
      ),
    ).toEqual([]);
    expect(
      errs(
        compilePlan(
          testPlan({ deskGroups: [group("g1", base), group("g2", { x: 3, y: 5, cols: 1 })] }),
          ctx(),
        ),
      ),
    ).toEqual(["g2:blocks_aisle"]);
    const ok = compilePlan(
      testPlan({ deskGroups: [group("g1", base)], furniture: [rug("r", 2, 5)] }),
      ctx(),
    );
    expect(ok.errors).toEqual([]);
  });

  it("blocks_door for an item on the entry tile", () => {
    const d = { id: "door1", wall: "s" as const, offset: 5, item: "door" };
    const r = compilePlan(testPlan({ doors: [d], furniture: [plant("p", 5, 7)] }), ctx());
    expect(errs(r)).toEqual(["p:blocks_door"]);
    const inner = compilePlan(testPlan({ doors: [d], furniture: [plant("p", 5, 8)] }), ctx());
    expect(errs(inner)).toEqual(["p:blocks_door"]);
    expect(
      compilePlan(testPlan({ doors: [d], furniture: [rug("r", 4, 7)] }), ctx()).errors,
    ).toEqual([]);
  });

  it("opening_too_deep and overlapping openings", () => {
    const r = compilePlan(
      testPlan({
        windows: [
          { id: "w1", wall: "e", offset: 4, item: "window.double" },
          { id: "w2", wall: "n", offset: 3, item: "window.single" },
          { id: "w3", wall: "n", offset: 3, item: "window.single" },
        ],
      }),
      ctx(),
    );
    expect(errs(r)).toEqual(["w1:opening_too_deep", "w3:overlap"]);
  });

  it("wall-layer decor on the ring: non-blocking ok, blocking -> overlap", () => {
    const decor = [item("b1", "custom.3", 0, 5)];
    expect(compilePlan(testPlan({ decor }), ctx()).errors).toEqual([]);
    const items = COMPILE_CATALOG.map((i) =>
      i.builtinKey === "custom.3"
        ? { ...i, custom: { kind: "wall" as const, blocks: true, directional: false } }
        : i,
    );
    const r = compilePlan(testPlan({ decor }), testCtx(12, 10, { items }));
    expect(r.errors).toEqual([{ ref: "b1", code: "overlap", hint: "overlaps wall" }]);
  });

  it("limit when fixtures exceed LAYOUT_LIMITS.fixtures", () => {
    const furniture: PlanItem[] = [];
    for (let y = 2; y < 63 && furniture.length < 1900; y++) {
      for (let x = 1; x < 63 && furniture.length < 1900; x++)
        furniture.push(plant(`p${y}_${x}`, x, y));
    }
    const r = compilePlan(testPlan({ furniture }), testCtx(64, 64));
    expect(r.result.fixtures).toHaveLength(2000);
    expect(r.errors).toHaveLength(1900 - (2000 - (64 * 2 + 61 * 2 + 64)));
    expect(new Set(r.errors.map((e) => e.code))).toEqual(new Set(["limit"]));
  });
});

describe("compilePlan: seats", () => {
  const four = () => testPlan({ deskGroups: [group("g1", { cols: 4 })] });

  it("reused seats keep id, code and own set (hidden set too); new seats null with group setId", () => {
    const hiddenSet = { ...seat(1).set, setId: "set-hidden" };
    const r = compilePlan(
      four(),
      ctx({ seats: [seat(1), seat(2, { mode: "desk" }), seat(3, { set: hiddenSet })] }),
    );
    expect(r.errors).toEqual([]);
    expect(r.result.seats.map((s) => [s.seatId, s.code, s.setId, s.sprite])).toEqual([
      ["seat-1", "A-01", "set-std", "desk.single"],
      ["seat-2", "A-02", "set-desk", "desk.single"],
      ["seat-3", "A-03", "set-hidden", "desk.single"],
      [null, null, "set-std", "desk.single"],
    ]);
    expect(r.result.seats.map((s) => s.x)).toEqual([2, 4, 6, 8]);
  });

  it("surplus removed, protected never removed", () => {
    const seats = [seat(1), seat(2), seat(3), seat(4, { hasDevice: true })];
    const r = compilePlan(testPlan({ deskGroups: [group("g1", { cols: 2 })] }), ctx({ seats }));
    expect(r.result.seats.map((s) => s.seatId)).toEqual(["seat-1", "seat-4"]);
    expect(r.result.removedSeatIds).toEqual(["seat-2", "seat-3"]);
    expect(r.result.unplacedSeatIds).toEqual([]);
  });

  it("too_few_desks error with counts; unplacedSeatIds set", () => {
    const seats = [seat(1, { hasDevice: true }), seat(2, { hasPendingRequest: true }), seat(3)];
    const r = compilePlan(testPlan({ deskGroups: [group("g1", { cols: 1 })] }), ctx({ seats }));
    expect(r.errors).toEqual([
      {
        ref: "deskGroups",
        code: "too_few_desks",
        hint: "desk:1 chair:0 more needed for seats with devices or requests",
      },
    ]);
    expect(r.result.unplacedSeatIds).toEqual(["seat-2"]);
    expect(r.result.removedSeatIds).toEqual(["seat-3"]);
  });

  it("dropped group's slots get no seats (mapSeats sees placed slots only)", () => {
    const seats = [seat(1), seat(2), seat(3), seat(4), seat(5)];
    const r = compilePlan(
      testPlan({ deskGroups: [group("g1", { cols: 1 }), group("g2", { x: 2, y: 3, cols: 2 })] }),
      ctx({ seats }),
    );
    expect(errs(r)).toEqual(["g2:overlap"]);
    expect(r.result.seats.map((s) => s.seatId)).toEqual(["seat-1"]);
    expect(r.result.removedSeatIds).toEqual(["seat-2", "seat-3", "seat-4", "seat-5"]);
  });
});

describe("compilePlan: soft warnings", () => {
  it("no_door soft warning, nothing dropped", () => {
    const r = compilePlan(testPlan({ deskGroups: [group("g1")] }), ctx());
    expect(r.errors).toEqual([]);
    expect(r.soft).toEqual([{ code: "no_door" }]);
    expect(r.result.seats).toHaveLength(2);
  });

  it("unreachable_seat ref = slot key", () => {
    const plan = testPlan({
      doors: [{ id: "door1", wall: "s", offset: 8, item: "door" }],
      deskGroups: [group("g1", { x: 5, y: 3, cols: 1 })],
      furniture: [plant("a", 4, 4), plant("b", 6, 4), plant("c", 5, 5)],
    });
    const r = compilePlan(plan, ctx({ seats: [seat(1)] }));
    expect(r.errors).toEqual([]);
    expect(r.soft).toEqual([{ code: "unreachable_seat", ref: "g1:0", detail: "A-01" }]);
    expect(compilePlan({ ...plan, furniture: [] }, ctx()).soft).toEqual([]);
  });

  it("walls_missing when wall keys are hidden", () => {
    const items = COMPILE_CATALOG.map((i) => (i.group === "wall" ? { ...i, hidden: true } : i));
    const r = compilePlan(testPlan(), testCtx(12, 10, { items }));
    expect(r.result.fixtures).toEqual([]);
    expect(r.soft).toHaveLength(1);
    expect(r.soft[0].code).toBe("walls_missing");
  });
});

describe("compilePlan: purity", () => {
  it("deterministic (twice deep-equal); inputs deep-frozen", () => {
    const c: CompileContext = deepFreeze(ctx({ seats: [seat(1), seat(2, { hasDevice: true })] }));
    const plan = deepFreeze(full());
    const a = compilePlan(plan, c);
    const b = compilePlan(plan, c);
    expect(a).toEqual(b);
    expect(a.errors).toEqual([]);
  });
});

describe("compilePlan: custom rows", () => {
  const compile = (plan: ReturnType<typeof testPlan>, c = ctx({ seats: [seat(1)] })) => ({
    c,
    r: compilePlan(plan, c),
  });

  it("shown custom furniture and floor compile, pass checkLayoutRulesSpec and validateLayoutSaveSpec", () => {
    const { c, r } = compile(
      testPlan({
        floorZones: [{ id: "fl1", item: "custom.2", x: 1, y: 2, w: 3, h: 3 }],
        furniture: [item("c1", "custom.1", 6, 6)],
      }),
    );
    expect(r.errors).toEqual([]);
    expect(r.result.fixtures.some((f) => f.sprite === "custom.1")).toBe(true);
    expect(r.result.floors.some((f) => f.sprite === "custom.2")).toBe(true);
    const body = saveBody(r);
    expect(checkLayoutRulesSpec({ ...body, seats: [] }, c.specs)).toEqual({ ok: true });
    expect(validateLayoutSaveSpec(body, c.specs, {}).ok).toBe(true);
  });

  it("directional custom takes the facing rotation, non-directional gets 0", () => {
    const { r } = compile(
      testPlan({
        furniture: [
          { id: "c1", item: "custom.1", x: 6, y: 6, facing: "e" },
          { id: "c2", item: "custom.3", x: 3, y: 3, facing: "e" },
        ],
      }),
    );
    expect(r.errors).toEqual([]);
    expect(r.result.fixtures.find((f) => f.sprite === "custom.1")?.rotation).toBe(90);
    expect(r.result.fixtures.find((f) => f.sprite === "custom.3")?.rotation).toBe(0);
  });

  it("a hidden custom key in a plan is refused and absent from the result", () => {
    const hidden = row("custom.4", "Secret", "Work", 1, 1, {
      hidden: true,
      custom: { kind: "furniture", blocks: true, directional: false },
    });
    const { r } = compile(
      testPlan({ furniture: [item("h1", "custom.4", 6, 6)] }),
      ctx({ items: [...COMPILE_CATALOG, hidden] }),
    );
    expect(errs(r)).toContain("h1:not_in_palette");
    expect(r.result.fixtures.some((f) => f.sprite === "custom.4")).toBe(false);
  });
});

describe("compilePlan: kiosk (SIM-218)", () => {
  const kioskRow = row("kiosk.lottery", "kiosk lottery", "games", 2, 1, { fixedSize: true });
  const withKiosk = () => ctx({ items: [...COMPILE_CATALOG, kioskRow] });

  it("a plan naming kiosk.lottery in furniture or decor places no kiosk", () => {
    for (const key of ["furniture", "decor"] as const) {
      const r = compilePlan(testPlan({ [key]: [item("k", "kiosk.lottery", 3, 3)] }), withKiosk());
      expect(errs(r)).toContain("k:not_in_palette");
      expect(r.result.fixtures.some((f) => f.sprite === "kiosk.lottery")).toBe(false);
    }
  });

  it("ruleCode maps kiosk_limit to limit", () => {
    expect(ruleCode({ ok: false, code: "kiosk_limit" })).toBe("limit");
  });
});

describe("compilePlan: pet arena (SIM-263)", () => {
  const arenaRow = row("arena.pet", "arena pet", "games", 3, 2, { fixedSize: true });
  const withArena = () => ctx({ items: [...COMPILE_CATALOG, arenaRow] });

  it("a plan naming arena.pet in furniture or decor places no arena", () => {
    for (const key of ["furniture", "decor"] as const) {
      const r = compilePlan(testPlan({ [key]: [item("a", "arena.pet", 3, 3)] }), withArena());
      expect(errs(r)).toContain("a:not_in_palette");
      expect(r.result.fixtures.some((f) => f.sprite === "arena.pet")).toBe(false);
    }
  });

  it("ruleCode maps arena_limit to limit", () => {
    expect(ruleCode({ ok: false, code: "arena_limit" })).toBe("limit");
  });
});

describe("ruleCode: xì dách table (SIM-282)", () => {
  it("maps xidach_table_limit to limit", () => {
    expect(ruleCode({ ok: false, code: "xidach_table_limit" })).toBe("limit");
  });
});

describe("ruleCode: tug-of-war machine (SIM-292)", () => {
  it("maps tug_machine_limit to limit", () => {
    expect(ruleCode({ ok: false, code: "tug_machine_limit" })).toBe("limit");
  });
});

describe("compilePlan: xì dách table (SIM-280)", () => {
  const tableRow = row("table.xidach", "table xidach", "games", 3, 2, { fixedSize: true });
  const withTable = () => ctx({ items: [...COMPILE_CATALOG, tableRow] });

  it("a plan naming table.xidach in furniture or decor places no table", () => {
    for (const key of ["furniture", "decor"] as const) {
      const r = compilePlan(testPlan({ [key]: [item("x", "table.xidach", 3, 3)] }), withTable());
      expect(errs(r)).toContain("x:not_in_palette");
      expect(r.result.fixtures.some((f) => f.sprite === "table.xidach")).toBe(false);
    }
  });
});

describe("compilePlan: tug-of-war machine (SIM-290)", () => {
  const machineRow = row("machine.tug", "machine tug", "games", 2, 1, { fixedSize: true });
  const withMachine = () => ctx({ items: [...COMPILE_CATALOG, machineRow] });

  it("a plan naming machine.tug in furniture or decor places no machine", () => {
    for (const key of ["furniture", "decor"] as const) {
      const r = compilePlan(testPlan({ [key]: [item("x", "machine.tug", 3, 3)] }), withMachine());
      expect(errs(r)).toContain("x:not_in_palette");
      expect(r.result.fixtures.some((f) => f.sprite === "machine.tug")).toBe(false);
    }
  });
});

describe("compilePlan: Tết corner (SIM-297)", () => {
  const sceneRow = row("scene.tet", "Tết corner", "decor", 3, 2, { fixedSize: true });
  const withScene = () => ctx({ items: [...COMPILE_CATALOG, sceneRow] });

  it("a plan naming scene.tet in furniture or decor places no scene", () => {
    for (const key of ["furniture", "decor"] as const) {
      const r = compilePlan(testPlan({ [key]: [item("x", "scene.tet", 3, 3)] }), withScene());
      expect(errs(r)).toContain("x:not_in_palette");
      expect(r.result.fixtures.some((f) => f.sprite === "scene.tet")).toBe(false);
    }
  });

  it("maps scene_limit to limit", () => {
    expect(ruleCode({ ok: false, code: "scene_limit" })).toBe("limit");
  });
});

describe("compilePlan: Tết bamboo bench (SIM-300)", () => {
  const benchRow = row("scene.tet.bench", "Tết bamboo bench", "decor", 3, 2, { fixedSize: true });
  const withBench = () => ctx({ items: [...COMPILE_CATALOG, benchRow] });

  it("a plan naming scene.tet.bench in furniture or decor places no bench", () => {
    for (const key of ["furniture", "decor"] as const) {
      const r = compilePlan(testPlan({ [key]: [item("x", "scene.tet.bench", 3, 3)] }), withBench());
      expect(errs(r)).toContain("x:not_in_palette");
      expect(r.result.fixtures.some((f) => f.sprite === "scene.tet.bench")).toBe(false);
    }
  });
});
