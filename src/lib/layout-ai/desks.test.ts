import { describe, expect, it } from "vitest";
import type { SeatShapeRef } from "@/lib/seat-sets/shape";
import { toShapeRef } from "@/lib/layout-editor/seat-sets";
import { deskGeometry, expandDeskGroup } from "./desks";
import { SEAT_SETS, group, testCtx } from "./test-catalog";
import type { Facing } from "./types";

const { specs } = testCtx(10, 10);
const shapeOf = (id: string) => toShapeRef(SEAT_SETS.find((s) => s.id === id)!)!;
const std = shapeOf("set-std");
const deskOnly = shapeOf("set-desk");
const chair = shapeOf("set-chair");
const t = (x: number, y: number) => ({ x, y });

describe("deskGeometry", () => {
  it("facing table: n/e/s/w x desk_chair, desk, chair -> rotation, desk tiles, spot", () => {
    const table: [
      Facing,
      number,
      ReturnType<typeof t>[],
      ReturnType<typeof t>,
      ReturnType<typeof t>,
    ][] = [
      ["n", 0, [t(0, 0), t(1, 0)], t(0, 1), t(0, 0)],
      ["s", 180, [t(0, 1), t(1, 1)], t(0, 0), t(0, 1)],
      ["e", 270, [t(1, 0), t(1, 1)], t(0, 0), t(1, 0)],
      ["w", 90, [t(0, 0), t(0, 1)], t(1, 0), t(0, 0)],
    ];
    for (const shape of [std, deskOnly]) {
      for (const [facing, rotation, desk, spot, anchor] of table) {
        const fit = deskGeometry(shape, facing, specs);
        if (!fit.ok) throw new Error(fit.code);
        expect(fit.unit, `${shape.mode} ${facing}`).toMatchObject({
          rotation,
          desk,
          spot,
          anchor,
          w: 2,
          d: 2,
          sprite: "desk.single",
        });
      }
    }
    for (const [facing, rotation] of [
      ["n", 180],
      ["e", 90],
      ["s", 0],
      ["w", 270],
    ] as const) {
      const fit = deskGeometry(chair, facing, specs);
      expect(fit.ok && fit.unit).toMatchObject({
        rotation,
        desk: [],
        spot: t(0, 0),
        w: 1,
        d: 1,
        sprite: "chair.office",
      });
    }
  });

  it("not_in_palette for a sprite without a spec", () => {
    const missing = { ...std, deskKey: "nope" } as SeatShapeRef;
    expect(deskGeometry(missing, "n", specs)).toEqual({ ok: false, code: "not_in_palette" });
  });
});

describe("expandDeskGroup", () => {
  const expand = (over: Parameters<typeof group>[1], shape: SeatShapeRef = std) => {
    const r = expandDeskGroup(group("g", over), shape, specs);
    if (!r.ok) throw new Error(r.code);
    return r;
  };

  it("rows, cols and aisle geometry for n and e facings; box size", () => {
    const n = expand({ x: 2, y: 3, rows: 2, cols: 3, facing: "n", aisle: 1 });
    expect(n.box).toEqual({ x: 2, y: 3, w: 6, h: 5 });
    expect(n.placements.map((p) => [p.x, p.y, p.rotation])).toEqual([
      [2, 3, 0],
      [4, 3, 0],
      [6, 3, 0],
      [2, 6, 0],
      [4, 6, 0],
      [6, 6, 0],
    ]);
    const e = expand({ x: 2, y: 3, rows: 2, cols: 3, facing: "e", aisle: 1 });
    expect(e.box).toEqual({ x: 2, y: 3, w: 5, h: 6 });
    expect(e.placements.map((p) => [p.x, p.y, p.rotation])).toEqual([
      [3, 3, 270],
      [3, 5, 270],
      [3, 7, 270],
      [6, 3, 270],
      [6, 5, 270],
      [6, 7, 270],
    ]);
    expect(e.placements[0].spot).toEqual(t(2, 3));
  });

  it("slot keys in row-then-column order; slot set and class", () => {
    const r = expand({ rows: 2, cols: 2 });
    expect(r.slots.map((s) => s.slotKey)).toEqual(["g:0", "g:1", "g:2", "g:3"]);
    expect(r.slots.every((s) => s.seatClass === "desk" && s.set.setId === "set-std")).toBe(true);
    const c = expand({ rows: 1, cols: 2 }, chair);
    expect(c.slots.map((s) => s.seatClass)).toEqual(["chair", "chair"]);
    expect(c.placements.map((p) => p.sprite)).toEqual(["chair.office", "chair.office"]);
  });

  it("aisle tiles between rows only; none for one row", () => {
    const two = expand({ x: 2, y: 3, rows: 2, cols: 2, facing: "n", aisle: 2 });
    expect(two.aisle).toHaveLength(2 * 4);
    expect(two.aisle.every((a) => a.y === 5 || a.y === 6)).toBe(true);
    expect(expand({ rows: 1, cols: 3 }).aisle).toEqual([]);
    const side = expand({ x: 2, y: 3, rows: 2, cols: 1, facing: "w", aisle: 1 });
    expect(side.aisle).toEqual([t(4, 3), t(4, 4)]);
  });
});
