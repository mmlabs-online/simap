import { describe, expect, it } from "vitest";
import { CATALOG } from "@/lib/layout-ai/test-catalog";
import { catalogSpecs, registrySpecs } from "@/lib/sprites/item-spec";
import type { FloorZone, Rotation } from "@/lib/sprites/layout";
import { checkLayoutRulesSpec } from "@/lib/validate/layout";
import { minimumGridSize, resizeFloors, savedLayoutMinimum } from "./resize";

const specs = catalogSpecs(CATALOG, registrySpecs);
const floor = (x: number, y: number, w: number, h: number): FloorZone => ({
  sprite: "floor.wood",
  x,
  y,
  w,
  h,
});
const lay = (
  seats: { sprite: string; x: number; y: number; rotation: Rotation; shape?: never }[] = [],
  fixtures: { sprite: string; x: number; y: number; rotation: Rotation }[] = [],
) => ({ w: 20, h: 20, floors: [], seats, fixtures });

describe("minimumGridSize", () => {
  it("an empty layout is 1x1", () => {
    expect(minimumGridSize(lay(), specs)).toEqual({ w: 1, h: 1 });
  });
  it("a fixture footprint swaps at rotation 90", () => {
    const at = (rotation: Rotation) =>
      minimumGridSize(lay([], [{ sprite: "table.coffee", x: 3, y: 2, rotation }]), specs);
    expect(at(0)).toEqual({ w: 5, h: 3 });
    expect(at(90)).toEqual({ w: 4, h: 4 });
  });
  it("a Standard seat counts its desk and the chair spot at each rotation", () => {
    const at = (rotation: Rotation) =>
      minimumGridSize(lay([{ sprite: "desk.single", x: 1, y: 1, rotation }]), specs);
    expect(at(0)).toEqual({ w: 3, h: 3 });
    expect(at(90)).toEqual({ w: 3, h: 3 });
    expect(at(180)).toEqual({ w: 3, h: 2 });
    expect(at(270)).toEqual({ w: 2, h: 3 });
  });
  it("a chair-only seat counts its own tile", () => {
    const shape = { mode: "chair", deskKey: null, chairKey: "chair.office", setId: null } as never;
    const seat = { sprite: "chair.office", x: 4, y: 5, rotation: 0 as Rotation, shape };
    expect(minimumGridSize(lay([seat]), specs)).toEqual({ w: 5, h: 6 });
  });
  it("floors are ignored", () => {
    expect(minimumGridSize({ ...lay(), floors: [floor(0, 0, 20, 20)] }, specs)).toEqual({
      w: 1,
      h: 1,
    });
  });
  it("is the smallest size where checkLayoutRulesSpec passes", () => {
    const layouts = [
      lay([{ sprite: "desk.single", x: 2, y: 3, rotation: 0 }]),
      lay(
        [{ sprite: "desk.single", x: 1, y: 2, rotation: 270 }],
        [{ sprite: "table.coffee", x: 5, y: 0, rotation: 0 }],
      ),
    ];
    for (const l of layouts) {
      const min = minimumGridSize(l, specs);
      expect(checkLayoutRulesSpec({ ...l, ...min }, specs)).toEqual({ ok: true });
      expect(checkLayoutRulesSpec({ ...l, w: min.w - 1, h: min.h }, specs).ok).toBe(false);
      expect(checkLayoutRulesSpec({ ...l, w: min.w, h: min.h - 1 }, specs).ok).toBe(false);
    }
  });
});

describe("resizeFloors", () => {
  const from = { w: 10, h: 8 };
  it("a full-room zone stretches on grow and on shrink", () => {
    expect(resizeFloors([floor(0, 0, 10, 8)], from, { w: 14, h: 9 })).toEqual([floor(0, 0, 14, 9)]);
    expect(resizeFloors([floor(0, 0, 10, 8)], from, { w: 4, h: 3 })).toEqual([floor(0, 0, 4, 3)]);
  });
  it("a partial zone is clipped, one outside is dropped, one touching the edge is kept", () => {
    const out = resizeFloors(
      [floor(4, 4, 5, 4), floor(8, 0, 2, 2), floor(0, 0, 6, 6), floor(5, 0, 1, 1)],
      from,
      { w: 6, h: 6 },
    );
    expect(out).toEqual([floor(4, 4, 2, 2), floor(0, 0, 6, 6), floor(5, 0, 1, 1)]);
  });
  it("does not mutate its input", () => {
    const zones = [floor(0, 0, 10, 8), floor(4, 4, 5, 4)];
    const copy = structuredClone(zones);
    resizeFloors(zones, from, { w: 5, h: 5 });
    expect(zones).toEqual(copy);
  });
});

describe("savedLayoutMinimum", () => {
  const seat = {
    id: "s1",
    code: "C-01",
    sprite: "desk.single",
    x: 3,
    y: 2,
    rotation: 0 as Rotation,
  };
  const layout = { w: 20, h: 20, floors: [], seats: [seat], fixtures: [] };
  it("an unsaved room is 1x1 whatever the layout", () => {
    expect(savedLayoutMinimum({ saved: false, layout, seatShapes: {} }, specs)).toEqual({
      w: 1,
      h: 1,
    });
  });
  it("a saved room equals minimumGridSize and honours a chair-only seat shape", () => {
    const plain = savedLayoutMinimum({ saved: true, layout, seatShapes: {} }, specs);
    expect(plain).toEqual(minimumGridSize(layout, specs));
    const chair = savedLayoutMinimum(
      {
        saved: true,
        layout: { ...layout, seats: [{ ...seat, sprite: "chair.office" }] },
        seatShapes: { s1: { mode: "chair", deskKey: null, chairKey: "chair.office", setId: null } },
      },
      specs,
    );
    expect(chair).not.toEqual(plain);
  });
});
