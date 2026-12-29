import { describe, expect, it } from "vitest";
import { registrySpecs } from "./item-spec";
import { XIDACH_TABLE_KEY, xidachTableRect } from "./xidach";

describe("xidachTableRect", () => {
  it("is the placed table's footprint in tiles, or null without one", () => {
    const table = { id: "t", sprite: XIDACH_TABLE_KEY, x: 4, y: 3, rotation: 0 as const };
    expect(xidachTableRect([table], registrySpecs)).toEqual({ tileX: 4, tileY: 3, w: 3, h: 2 });
    expect(xidachTableRect([], registrySpecs)).toBeNull();
  });
});
