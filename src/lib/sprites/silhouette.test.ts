import { describe, expect, it } from "vitest";
import { frontProfile, reachOf } from "./silhouette";

describe("frontProfile", () => {
  it("the front of each row, empty rows are null", () => {
    // 4 x 3: an empty row, a row ending at x 1, one whose last pixel is too faint.
    const alpha = [0, 0, 0, 0, 255, 255, 0, 0, 128, 0, 0, 127];
    const rgba = alpha.flatMap((a) => [0, 0, 0, a]);
    expect(frontProfile(rgba, 4, 3)).toEqual([null, 0, -1]);
  });
});

describe("reachOf", () => {
  // Two pets whose middles are 48 px apart.
  it("1 px overlap in the tightest shared row; lifts shift the rows", () => {
    const a = [8, 2]; // top, bottom
    const b = [null, 3, 5];
    expect(reachOf(a, 0, b, 0)).toEqual({ reach: 48 - 11 + 1, rows: 2, frontA: 8 });
    // One row up, `a`'s bottom meets `b`'s middle row and `a`'s top the empty one.
    expect(reachOf(a, 1, b, 0)).toEqual({ reach: 48 - 5 + 1, rows: 1, frontA: 2 });
  });

  it("no shared row uses the furthest pixels", () => {
    expect(reachOf([8, 2], 10, [3, 5], 0)).toEqual({ reach: 48 - 13 + 1, rows: 0, frontA: 8 });
  });
});
