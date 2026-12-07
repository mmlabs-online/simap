import { describe, expect, it } from "vitest";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout } from "./layout";
import { fallbackTile } from "./sit-fallback";
import { walkGrid } from "./walk-path";

const layout = (fixtures: RoomLayout["fixtures"], w = 9, h = 5): RoomLayout => ({
  w,
  h,
  floors: [],
  seats: [],
  fixtures,
});
const sofa = (x: number, y: number) => ({
  id: `s${x}${y}`,
  sprite: "sofa",
  x,
  y,
  rotation: 0 as const,
});
const door = { id: "d", sprite: "door", x: 0, y: 0, rotation: 0 as const };
// Sofa at (6,3): sit spots (6,3) and (7,3), facing south.
const grid = walkGrid(layout([door, sofa(6, 3)]), registrySpecs);

describe("fallbackTile", () => {
  it("picks the neighbour closest by path", () => {
    expect(fallbackTile(grid, { x: 6, y: 3 }, { x: 6, y: 0 })).toEqual({ x: 6, y: 2 });
    expect(fallbackTile(grid, { x: 6, y: 3 }, { x: 3, y: 3 })).toEqual({ x: 5, y: 3 });
  });
  it("a tie goes to the tile the spot faces", () => {
    // From the tile itself every neighbour is not equally close; use a start equidistant to (6,4) and (5,3).
    expect(fallbackTile(grid, { x: 6, y: 3 }, { x: 5, y: 4 })).toEqual({ x: 6, y: 4 });
  });
  it("never returns the spot, another sit spot or a taken spot", () => {
    const t = fallbackTile(grid, { x: 6, y: 3 }, { x: 8, y: 3 }, new Set(["6,3", "7,3"]));
    expect(t).not.toEqual({ x: 6, y: 3 });
    expect(t).not.toEqual({ x: 7, y: 3 });
    expect(t).not.toBeNull();
  });
  it("skips out-of-room neighbours", () => {
    const g = walkGrid(layout([door, sofa(0, 4)], 3, 5), registrySpecs);
    const t = fallbackTile(g, { x: 0, y: 4 }, { x: 2, y: 2 });
    expect(t === null || (t.x >= 0 && t.y >= 0 && t.y < 5)).toBe(true);
    expect(t).not.toEqual({ x: 0, y: 5 });
  });
  it("skips unreachable neighbours and returns null when none is left", () => {
    // A 1-row room: the sofa spot has no free neighbour besides blocked sofa tiles.
    const g = walkGrid(layout([sofa(0, 0)], 2, 1), registrySpecs);
    expect(fallbackTile(g, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeNull();
  });
});
