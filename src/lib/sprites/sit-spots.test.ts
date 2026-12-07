import { describe, expect, it } from "vitest";
import { SIT_RULES, sitSpotsOf, type SitRule } from "./sit-spots";

describe("sitSpotsOf", () => {
  it("sofa 2x1 gives 2 spots facing south, keyed by tile", () => {
    expect(sitSpotsOf("sofa", 3, 1, 2, 1, 0)).toEqual([
      { x: 3, y: 1, dir: "s" },
      { x: 4, y: 1, dir: "s" },
    ]);
  });
  it("resized sofa (w=4) gives 4 spots", () => {
    expect(sitSpotsOf("sofa", 0, 0, 4, 1, 0)).toHaveLength(4);
  });
  it("sofa 3x2: spots only on the front row", () => {
    const spots = sitSpotsOf("sofa", 1, 1, 3, 2, 0);
    expect(spots.map((s) => [s.x, s.y])).toEqual([
      [1, 2],
      [2, 2],
      [3, 2],
    ]);
  });
  it("rotation rule: 1x1 item at 90 faces east", () => {
    (SIT_RULES as Record<string, SitRule>).__rot = { dir: "rotation" };
    try {
      expect(sitSpotsOf("__rot", 2, 2, 1, 1, 90)).toEqual([{ x: 2, y: 2, dir: "e" }]);
    } finally {
      delete (SIT_RULES as Record<string, unknown>).__rot;
    }
  });
  it("unknown key gives no spots", () => {
    expect(sitSpotsOf("desk.single", 0, 0, 1, 1, 0)).toEqual([]);
    expect(sitSpotsOf(null, 0, 0, 1, 1, 0)).toEqual([]);
  });
});
