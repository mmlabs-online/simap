import { describe, expect, it } from "vitest";
import { allowedZooms, clampZoom, fitsCanvas, stepZoom } from "./zoom";

describe("allowedZooms", () => {
  it("a 20 x 15 tile room allows 1, 2, 3 and 4", () => {
    expect(allowedZooms({ w: 20 * 32, h: 15 * 32 })).toEqual([1, 2, 3, 4]);
  });
  it("2048 x 2048 px allows 1 and 2 (2 is exactly at the area cap); 4096 x 4097 allows none", () => {
    expect(allowedZooms({ w: 2048, h: 2048 })).toEqual([1, 2]);
    expect(allowedZooms({ w: 2048, h: 2049 })).toEqual([1]);
    expect(allowedZooms({ w: 4096, h: 4097 })).toEqual([]);
  });
  it("a 2048 x 32 px strip is limited by the side cap", () => {
    expect(allowedZooms({ w: 2048, h: 32 })).toEqual([1, 2, 3, 4]);
    expect(fitsCanvas(8192, 128)).toBe(true);
    expect(fitsCanvas(2049 * 4, 128)).toBe(false);
    expect(allowedZooms({ w: 2049, h: 32 })).toEqual([1, 2, 3]);
  });
});

describe("clampZoom", () => {
  it("keeps an allowed level, drops to the largest allowed below it, null for none", () => {
    expect(clampZoom(3, [2, 3, 4])).toBe(3);
    expect(clampZoom(4, [2, 3])).toBe(3);
    expect(clampZoom(4, [2])).toBe(2);
    expect(clampZoom(2, [])).toBeNull();
  });
});

describe("stepZoom", () => {
  it("steps one allowed level up and down", () => {
    expect(stepZoom(1, [1, 2, 3, 4], 1)).toBe(2);
    expect(stepZoom(3, [1, 2, 3, 4], -1)).toBe(2);
  });
  it("returns null at the ends and for an empty allowed", () => {
    expect(stepZoom(1, [1, 2, 3, 4], -1)).toBeNull();
    expect(stepZoom(4, [1, 2, 3, 4], 1)).toBeNull();
    expect(stepZoom(2, [1, 2], 1)).toBeNull();
    expect(stepZoom(1, [], 1)).toBeNull();
  });
  it("steps from a zoom that is not in allowed", () => {
    expect(stepZoom(3, [1, 2], -1)).toBe(2);
    expect(stepZoom(3, [1, 2], 1)).toBeNull();
  });
});
