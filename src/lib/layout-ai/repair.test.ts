import { describe, expect, it } from "vitest";
import {
  AI_REPAIR_LIMIT,
  finishRepair,
  formatErrorsForModel,
  repairStep,
  startRepair,
  type RepairState,
  type RepairStep,
} from "./repair";
import { seat, testCtx } from "./test-catalog";
import type { ModelError } from "./types";

const raw = (over: Record<string, unknown> = {}) => ({
  summary: "A room",
  walls: { perimeter: true },
  doors: [],
  windows: [],
  floorZones: [],
  deskGroups: [],
  furniture: [],
  decor: [],
  ...over,
});
const plant = (id: string, x = 4, y = 4) => ({ id, item: "plant.cactus", x, y, facing: "s" });
const clashing = () => raw({ furniture: [plant("p1"), plant("p2")] });
const desks = (cols: number) => ({
  id: "g1",
  seatSet: "",
  x: 2,
  y: 3,
  rows: 1,
  cols,
  facing: "n",
  aisle: 1,
});
const ctx = () => testCtx(12, 10);
const expectRepair = (s: RepairStep) => {
  if (s.kind !== "repair") throw new Error(`expected repair, got ${s.kind}`);
  return s;
};
const expectDone = (s: RepairStep) => {
  if (s.kind !== "done") throw new Error(`expected done, got ${s.kind}`);
  return s.result;
};

describe("repairStep", () => {
  it("fake model: errors, errors, errors -> repair, repair, done with dropped_item", () => {
    expect(AI_REPAIR_LIMIT).toBe(2);
    const s0 = startRepair(ctx());
    const s1 = expectRepair(repairStep(s0, clashing()));
    expect(s1.state.round).toBe(1);
    expect(s1.message).toBe("p2: overlap overlaps p1");
    const s2 = expectRepair(repairStep(s1.state, clashing()));
    expect(s2.state.round).toBe(2);
    const result = expectDone(repairStep(s2.state, clashing()));
    expect(result.warnings).toEqual([{ code: "dropped_item", ref: "p2", detail: "overlap" }]);
    expect(result.fixtures.filter((f) => f.sprite === "plant.cactus")).toHaveLength(1);
    expect(result.summary).toBe("A room");
  });

  it("clean first output -> done at round 0; summary passed through", () => {
    const result = expectDone(
      repairStep(startRepair(ctx()), raw({ summary: "  Cozy\u0007 office " })),
    );
    expect(result.warnings).toEqual([]);
    expect(result.summary).toBe("Cozy office");
  });

  it("errors then clean -> done at round 1 with no warnings", () => {
    const s1 = expectRepair(repairStep(startRepair(ctx()), clashing()));
    const result = expectDone(repairStep(s1.state, raw({ furniture: [plant("p1")] })));
    expect(result.warnings).toEqual([]);
  });

  it("bad_output for non-plan output; state unchanged", () => {
    const state = Object.freeze(startRepair(ctx()));
    expect(repairStep(state, "garbage")).toEqual({ kind: "bad_output", field: "root" });
    expect(repairStep(state, { ...raw(), doors: "no" })).toEqual({
      kind: "bad_output",
      field: "doors",
    });
    expect(state.round).toBe(0);
  });

  it("canRepair:false finishes at round 0 with dropped_item", () => {
    const result = expectDone(repairStep(startRepair(ctx()), clashing(), { canRepair: false }));
    expect(result.warnings).toEqual([{ code: "dropped_item", ref: "p2", detail: "overlap" }]);
  });

  it("finishRepair null at start; after a repair-round bad_output returns the last compile", () => {
    const s0 = startRepair(ctx());
    expect(finishRepair(s0)).toBeNull();
    const s1 = expectRepair(repairStep(s0, clashing())).state;
    expect(repairStep(s1, 42).kind).toBe("bad_output");
    const result = finishRepair(s1);
    expect(result?.warnings).toEqual([{ code: "dropped_item", ref: "p2", detail: "overlap" }]);
    expect(result?.summary).toBe("A room");
  });

  it("too_few_desks warning keeps unplacedSeatIds", () => {
    const c = testCtx(12, 10, {
      seats: [seat(1, { hasDevice: true }), seat(2, { hasDevice: true })],
    });
    const out = raw({ deskGroups: [desks(1)] });
    let state: RepairState = startRepair(c);
    state = expectRepair(repairStep(state, out)).state;
    expect(expectRepair(repairStep(state, out)).message).toContain(
      "deskGroups: too_few_desks desk:1 chair:0",
    );
    state = expectRepair(repairStep(state, out)).state;
    const result = expectDone(repairStep(state, out));
    expect(result.unplacedSeatIds).toEqual(["seat-2"]);
    expect(result.warnings).toEqual([
      { code: "too_few_desks", detail: "desk:1 chair:0" },
      { code: "no_door" },
    ]);
  });

  it("soft warnings alone -> done at round 0", () => {
    const result = expectDone(repairStep(startRepair(ctx()), raw({ deskGroups: [desks(2)] })));
    expect(result.warnings).toEqual([{ code: "no_door" }]);
  });

  it("parse issues and compile errors merged in one message", () => {
    const bad = raw({
      furniture: [plant("p1"), plant("p2"), { id: "q", item: "nope", x: 5, y: 5, facing: "s" }],
    });
    const s = expectRepair(repairStep(startRepair(ctx()), bad));
    expect(s.message.split("\n")).toEqual([
      "p2: overlap overlaps p1",
      "q: not_in_palette item is not a shown catalog item",
    ]);
    const done = expectDone(repairStep(s.state, bad, { canRepair: false }));
    expect(done.warnings.map((w) => w.ref)).toEqual(["p2", "q"]);
  });
});

describe("formatErrorsForModel", () => {
  const e = (ref: string, code: ModelError["code"], hint = "h"): ModelError => ({
    ref,
    code,
    hint,
  });

  it("format sorted by ref then code; soft lines after errors", () => {
    const text = formatErrorsForModel(
      [e("b", "overlap"), e("a", "outside_room"), e("a", "bad_facing")],
      [{ code: "no_door" }, { code: "unreachable_seat", ref: "g:0", detail: "A-01" }],
    );
    expect(text.split("\n")).toEqual([
      "a: bad_facing h",
      "a: outside_room h",
      "b: overlap h",
      "plan: no_door",
      "g:0: unreachable_seat A-01",
    ]);
    expect(formatErrorsForModel([])).toBe("");
  });

  it("20-line cap with +N more; 2,000-byte cap never cuts a line", () => {
    const many = Array.from({ length: 25 }, (_, i) =>
      e(`i${String(i).padStart(2, "0")}`, "overlap"),
    );
    const lines = formatErrorsForModel(many).split("\n");
    expect(lines).toHaveLength(21);
    expect(lines[20]).toBe("+5 more");
    const long = Array.from({ length: 15 }, (_, i) =>
      e(`r${String(i).padStart(2, "0")}`, "overlap", "é".repeat(80)),
    );
    const text = formatErrorsForModel(long);
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(2000);
    const out = text.split("\n");
    expect(out.at(-1)).toMatch(/^\+\d+ more$/);
    expect(out.slice(0, -1).every((l) => l.endsWith("é".repeat(80)))).toBe(true);
    expect(out.length - 1 + Number(/\d+/.exec(out.at(-1)!)![0])).toBe(15);
  });
});
