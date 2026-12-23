import { describe, expect, it } from "vitest";
import { ARENA_KEY, arenaRect, arenaStandTile } from "./arena";
import { catalogSpecs, registrySpecs } from "./item-spec";
import type { WalkGrid } from "./walk-path";

const specs = catalogSpecs([], registrySpecs);
const at = (x: number, y: number) => ({ id: "a", sprite: ARENA_KEY, x, y, rotation: 0 as const });

describe("arenaRect", () => {
  it("is the 3 x 2 footprint of the placed arena", () => {
    expect(arenaRect([at(4, 2)], specs)).toEqual({ tileX: 4, tileY: 2, w: 3, h: 2 });
  });

  it("null when none is placed", () => {
    expect(arenaRect([{ ...at(0, 0), sprite: "sofa" }], specs)).toBeNull();
  });

  it("an arena at the room edge keeps its tile", () => {
    expect(arenaRect([at(0, 0)], specs)).toEqual({ tileX: 0, tileY: 0, w: 3, h: 2 });
  });
});

/** A 12 x 8 grid with the 3 x 2 arena at (6, 2); `walls` are more blocked tiles. */
function grid(walls: string[] = [], o: Partial<WalkGrid> = {}): WalkGrid {
  const w = 12;
  const h = 8;
  const free = new Uint8Array(w * h).fill(1);
  const blocked = new Uint8Array(w * h);
  const shut = [...walls];
  for (let y = 2; y < 4; y++) for (let x = 6; x < 9; x++) shut.push(`${x},${y}`);
  for (const key of shut) {
    const [x, y] = key.split(",").map(Number);
    free[y! * w + x!] = 0;
    blocked[y! * w + x!] = 1;
  }
  return { w, h, blocked, free, entries: [], chairs: {}, spots: {}, sitSpots: {}, ...o };
}
const rect = { tileX: 6, tileY: 2, w: 3, h: 2 };
const none = new Set<string>();
const stand = (g: WalkGrid, x: number, y: number, avoid = none) =>
  arenaStandTile(g, rect, { x, y }, avoid, {});

describe("arenaStandTile", () => {
  it("arenaStandTile: the shortest reachable free tile within 2 tiles", () => {
    expect(stand(grid(), 0, 2)).toEqual({ x: 4, y: 2 });
    expect(stand(grid(), 7, 7)).toEqual({ x: 7, y: 5 });
    // (4, 0) and the tiles of the same walk length tie: the first in row-major order.
    expect(stand(grid(), 0, 0)).toEqual({ x: 4, y: 0 });
    // Already within reach: stay.
    expect(stand(grid(), 9, 3)).toEqual({ x: 9, y: 3 });
  });

  it("arenaStandTile: never a seat spot or sit spot, occupied tiles only as a last resort", () => {
    const g = grid([], {
      spots: { s1: { x: 4, y: 2, dir: "s", pose: "sit" } },
      sitSpots: { "4,1": { x: 4, y: 1, dir: "s" } as WalkGrid["sitSpots"][string] },
    });
    g.free[2 * 12 + 4] = 0;
    g.free[1 * 12 + 4] = 0;
    const own = arenaStandTile(g, rect, { x: 0, y: 2 }, none, { ownSeatId: "s1" });
    expect(own).toEqual({ x: 4, y: 3 });
    expect(stand(grid(), 0, 2, new Set(["4,2"]))).toEqual({ x: 4, y: 1 });
    const all = new Set<string>();
    for (let y = 0; y < 8; y++) for (let x = 0; x < 12; x++) all.add(`${x},${y}`);
    expect(stand(grid(), 0, 2, all)).toEqual({ x: 4, y: 2 });
  });

  it("arenaStandTile: null when nothing within 2 tiles can be reached", () => {
    const walls = Array.from({ length: 8 }, (_, y) => `2,${y}`);
    expect(stand(grid(walls), 0, 2)).toBeNull();
  });
});
