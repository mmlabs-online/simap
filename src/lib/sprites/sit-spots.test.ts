import { describe, expect, it } from "vitest";
import { LIBRARY_ITEMS } from "@/lib/map-items/library";
import { SIT_RULES, sitSpotsOf, type SitRule } from "./sit-spots";

describe("sitSpotsOf", () => {
  it("sofa 2x1 gives 2 spots facing south, keyed by tile", () => {
    expect(sitSpotsOf("sofa", 3, 1, 2, 1, 0)).toEqual([
      { x: 3, y: 1, dir: "s" },
      { x: 4, y: 1, dir: "s" },
    ]);
  });
  it("SIM-252 sofa: rotation 90 on a 1x2 footprint at (4,2) gives [(4,2,e),(4,3,e)]; rotation 270 gives the same tiles facing w; rotation 0 on 2x1 still gives the bottom row facing s; a resized sofa 3x1 at rotation 90 (footprint 1x3) gives 3 spots facing e", () => {
    expect(sitSpotsOf("sofa", 4, 2, 1, 2, 90)).toEqual([
      { x: 4, y: 2, dir: "e" },
      { x: 4, y: 3, dir: "e" },
    ]);
    expect(sitSpotsOf("sofa", 4, 2, 1, 2, 270)).toEqual([
      { x: 4, y: 2, dir: "w" },
      { x: 4, y: 3, dir: "w" },
    ]);
    expect(sitSpotsOf("sofa", 3, 1, 2, 1, 0)).toEqual([
      { x: 3, y: 1, dir: "s" },
      { x: 4, y: 1, dir: "s" },
    ]);
    const tall = sitSpotsOf("sofa", 4, 2, 1, 3, 90);
    expect(tall).toHaveLength(3);
    expect(tall.every((s) => s.dir === "e")).toBe(true);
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
  it("SIM-303: the large xì dách set gives the seven chairs of GAM-13; the old table gives none", () => {
    expect(sitSpotsOf("table.xidach.large", 2, 3, 7, 5, 0)).toEqual([
      { x: 5, y: 3, dir: "s", chair: 0 },
      { x: 3, y: 3, dir: "s", chair: 1 },
      { x: 7, y: 3, dir: "s", chair: 2 },
      { x: 2, y: 5, dir: "e", chair: 3 },
      { x: 8, y: 5, dir: "w", chair: 4 },
      { x: 4, y: 7, dir: "n", chair: 5 },
      { x: 6, y: 7, dir: "n", chair: 6 },
    ]);
    expect(sitSpotsOf("table.xidach", 2, 3, 3, 2, 0)).toEqual([]);
  });
  it("unknown key gives no spots", () => {
    expect(sitSpotsOf("desk.single", 0, 0, 1, 1, 0)).toEqual([]);
    expect(sitSpotsOf(null, 0, 0, 1, 1, 0)).toEqual([]);
  });
  it("chair.public: one spot on its own tile facing the direction of its rotation", () => {
    for (const [r, dir] of [
      [0, "s"],
      [90, "e"],
      [180, "n"],
      [270, "w"],
    ] as const)
      expect(sitSpotsOf("chair.public", 4, 2, 1, 1, r)).toEqual([{ x: 4, y: 2, dir }]);
  });
  it("SIM-300: scene.tet.bench at (3,4) has three spots on its front row, all facing s", () => {
    const bench = { dir: "s", scene: "3,4" };
    expect(sitSpotsOf("scene.tet.bench", 3, 4, 3, 2, 0)).toEqual([
      { x: 3, y: 5, ...bench },
      { x: 4, y: 5, ...bench },
      { x: 5, y: 5, ...bench },
    ]);
  });
  it("SIM-298: scene.tet has three standing spots on its front row, facing s", () => {
    const stand = { dir: "s", pose: "stand", scene: "3,4" };
    expect(sitSpotsOf("scene.tet", 3, 4, 3, 2, 0)).toEqual([
      { x: 3, y: 5, ...stand },
      { x: 4, y: 5, ...stand },
      { x: 5, y: 5, ...stand },
    ]);
  });
  it("only chair.public, sofa and the two Tết scenes have sit rules, all library keys (LAY-07)", () => {
    expect(Object.keys(SIT_RULES).sort()).toEqual([
      "chair.public",
      "scene.tet",
      "scene.tet.bench",
      "sofa",
    ]);
    const lib = new Set(LIBRARY_ITEMS.map((i) => i.builtinKey));
    for (const k of Object.keys(SIT_RULES)) expect(lib.has(k)).toBe(true);
  });
});
