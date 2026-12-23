import { describe, expect, it } from "vitest";
import { ARENA_KEY, arenaRect } from "./arena";
import { catalogSpecs, registrySpecs } from "./item-spec";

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
