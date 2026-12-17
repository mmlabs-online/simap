import { describe, expect, it } from "vitest";
import { centreScroll, followScroll } from "./camera-follow";
import { TILE } from "./placement";

const frame = (o: Partial<Record<string, number>> = {}) => ({
  scrollLeft: 0,
  scrollTop: 0,
  clientWidth: 20 * TILE,
  clientHeight: 10 * TILE,
  scrollWidth: 60 * TILE,
  scrollHeight: 40 * TILE,
  ...o,
});
const origin = { x: 0, y: 0 };

describe("followScroll", () => {
  it("is null inside the 2-tile margin", () => {
    expect(followScroll(frame(), { x: 5, y: 4 }, origin, 1)).toBeNull();
  });

  it("near the right and bottom edge scrolls so the character sits 2 tiles in", () => {
    // x = 18: tile ends at 19 tiles, the margin edge is at 18.
    expect(followScroll(frame(), { x: 18, y: 4 }, origin, 1)).toEqual({ left: 1 * TILE, top: 0 });
    expect(followScroll(frame(), { x: 5, y: 8 }, origin, 1)).toEqual({ left: 0, top: 1 * TILE });
  });

  it("near the left and top edge scrolls back, clamped to 0", () => {
    const f = frame({ scrollLeft: 10 * TILE, scrollTop: 5 * TILE });
    expect(followScroll(f, { x: 11, y: 8 }, origin, 1)).toEqual({ left: 9 * TILE, top: 5 * TILE });
    expect(followScroll(frame({ scrollLeft: 2 * TILE }), { x: 1, y: 4 }, origin, 1)).toEqual({
      left: 0,
      top: 0,
    });
  });

  it("is clamped to the scroll range", () => {
    expect(followScroll(frame(), { x: 59, y: 39 }, origin, 1)).toEqual({
      left: 40 * TILE,
      top: 30 * TILE,
    });
  });

  it("scales with zoom and offsets by the bounds origin", () => {
    expect(followScroll(frame(), { x: 9, y: 1 }, origin, 2)).toEqual({ left: 4 * TILE, top: 0 });
    expect(followScroll(frame(), { x: 29, y: 4 }, { x: 10 * TILE, y: 0 }, 1)).toEqual({
      left: 2 * TILE,
      top: 0,
    });
  });
});

describe("centreScroll", () => {
  const fr = {
    scrollLeft: 0,
    scrollTop: 0,
    clientWidth: 200,
    clientHeight: 100,
    scrollWidth: 800,
    scrollHeight: 400,
  };
  it("CF1 centres a tile and clamps at the edges", () => {
    const mid = centreScroll(fr, { x: 20, y: 10 }, { x: 0, y: 0 }, 1);
    expect(mid).toEqual({ left: 20 * TILE + TILE / 2 - 100, top: 10 * TILE + TILE / 2 - 50 });
    expect(centreScroll(fr, { x: 0, y: 0 }, { x: 0, y: 0 }, 1)).toEqual({ left: 0, top: 0 });
    expect(centreScroll(fr, { x: 1000, y: 1000 }, { x: 0, y: 0 }, 1)).toEqual({
      left: 600,
      top: 300,
    });
  });
});
