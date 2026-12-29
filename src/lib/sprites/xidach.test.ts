import { describe, expect, it } from "vitest";
import { registrySpecs } from "./item-spec";
import {
  OFFERED_XIDACH_TABLE,
  XIDACH_CHAIRS,
  XIDACH_LARGE_KEY,
  XIDACH_LARGE_PARTS,
  XIDACH_TABLE_KEY,
  coversXidachSet,
  footprintBlocks,
  retiredXidachTable,
  xidachTableRect,
} from "./xidach";

const at = (sprite: string) => ({ id: "t", sprite, x: 4, y: 3, rotation: 0 as const });

describe("xidachTableRect", () => {
  it("is the placed table's footprint in tiles, or null without one", () => {
    expect(xidachTableRect([at(XIDACH_TABLE_KEY)], registrySpecs)).toEqual({
      key: XIDACH_TABLE_KEY,
      tileX: 4,
      tileY: 3,
      w: 3,
      h: 2,
    });
    expect(xidachTableRect([at(XIDACH_LARGE_KEY)], registrySpecs)).toEqual({
      key: XIDACH_LARGE_KEY,
      tileX: 4,
      tileY: 3,
      w: 7,
      h: 5,
    });
    expect(xidachTableRect([], registrySpecs)).toBeNull();
  });
});

describe("offered table (GAM-13)", () => {
  it("until SIM-304 the old table is offered and the large one is retired", () => {
    expect(OFFERED_XIDACH_TABLE).toBe(XIDACH_TABLE_KEY);
    expect(retiredXidachTable()).toBe(XIDACH_LARGE_KEY);
  });

  it("the other key is retired, for both values", () => {
    expect(retiredXidachTable(XIDACH_TABLE_KEY)).toBe(XIDACH_LARGE_KEY);
    expect(retiredXidachTable(XIDACH_LARGE_KEY)).toBe(XIDACH_TABLE_KEY);
  });
});

describe("the large set (GAM-13 Chairs)", () => {
  const tiles = Array.from({ length: 35 }, (_, i) => ({ dx: i % 7, dy: Math.floor(i / 7) }));
  const open = tiles.filter((t) => !footprintBlocks(XIDACH_LARGE_KEY, t.dx, t.dy));

  it("has the seven chairs of the spec, the banker first, then seats 1 to 6", () => {
    expect(XIDACH_CHAIRS.map((c) => [c.x, c.y, c.dir])).toEqual([
      [3, 0, "s"],
      [1, 0, "s"],
      [5, 0, "s"],
      [0, 2, "e"],
      [6, 2, "w"],
      [2, 4, "n"],
      [4, 4, "n"],
    ]);
  });

  it("blocks 22 tiles (top and chairs) and leaves these 13 open", () => {
    expect(tiles.length - open.length).toBe(22);
    expect(open.map((t) => `${t.dx},${t.dy}`)).toEqual([
      "0,0",
      "2,0",
      "4,0",
      "6,0",
      "0,1",
      "6,1",
      "0,3",
      "6,3",
      "0,4",
      "1,4",
      "3,4",
      "5,4",
      "6,4",
    ]);
  });

  it("every tile of any other item blocks", () => {
    for (const t of tiles) expect(footprintBlocks(XIDACH_TABLE_KEY, t.dx, t.dy)).toBe(true);
  });

  it("covers its 35 tiles only; an old table covers none", () => {
    const set = [at(XIDACH_LARGE_KEY)];
    const one = (x: number, y: number) => coversXidachSet(set, { x, y, w: 1, d: 1 });
    expect([one(4, 3), one(10, 7)]).toEqual([true, true]);
    expect([one(3, 3), one(11, 3), one(4, 2), one(4, 8)]).toEqual([false, false, false, false]);
    expect(coversXidachSet(set, { x: 2, y: 3, w: 3, d: 1 })).toBe(true);
    expect(coversXidachSet([at(XIDACH_TABLE_KEY)], { x: 4, y: 3, w: 1, d: 1 })).toBe(false);
  });
});

describe("XIDACH_LARGE_PARTS (SIM-302.1)", () => {
  it("is the top, a chair facing its way on every chair tile and a backrest on the lower two", () => {
    const at = (name: string) =>
      XIDACH_LARGE_PARTS.filter((p) => p.frame === `${XIDACH_LARGE_KEY}.${name}`).map((p) => [
        p.x,
        p.y,
      ]);
    expect(at("top")).toEqual([[1, 1]]);
    for (const dir of ["s", "e", "w", "n"] as const) {
      expect(at(`chair-${dir}`)).toEqual(
        XIDACH_CHAIRS.filter((c) => c.dir === dir).map((c) => [c.x, c.y]),
      );
    }
    expect(at("chair-n-back")).toEqual(at("chair-n"));
    expect(XIDACH_LARGE_PARTS.filter((p) => p.front).map((p) => p.frame)).toEqual(
      at("chair-n").map(() => `${XIDACH_LARGE_KEY}.chair-n-back`),
    );
    expect(new Set(XIDACH_LARGE_PARTS.map((p) => p.id)).size).toBe(XIDACH_LARGE_PARTS.length);
  });
});
