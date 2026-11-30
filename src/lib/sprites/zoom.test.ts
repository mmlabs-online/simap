import { describe, expect, it } from "vitest";
import {
  allowedZooms,
  anchorScroll,
  clampZoom,
  fitsCanvas,
  stepZoom,
  wheelGate,
  wheelZoomStep,
} from "./zoom";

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

describe("wheelZoomStep", () => {
  it("wheel up goes to the next higher level, down to the next lower", () => {
    expect(wheelZoomStep(2, [1, 2, 3, 4], -100)).toBe(3);
    expect(wheelZoomStep(2, [1, 2, 3, 4], 100)).toBe(1);
  });
  it("is null at the ends, for no delta and for no allowed level", () => {
    expect(wheelZoomStep(1, [1, 2, 3, 4], 100)).toBeNull();
    expect(wheelZoomStep(4, [1, 2, 3, 4], -100)).toBeNull();
    expect(wheelZoomStep(2, [1, 2, 3, 4], 0)).toBeNull();
    expect(wheelZoomStep(1, [], -100)).toBeNull();
  });
  it("respects a limited allowed list", () => {
    expect(wheelZoomStep(2, [1, 2], -100)).toBeNull();
    expect(wheelZoomStep(1, [1, 2], -100)).toBe(2);
  });
});

describe("wheelGate", () => {
  it("passes the first event, blocks within 150 ms, passes at 150 ms", () => {
    expect(wheelGate(null, 0)).toBe(true);
    expect(wheelGate(0, 50)).toBe(false);
    expect(wheelGate(0, 149)).toBe(false);
    expect(wheelGate(0, 150)).toBe(true);
    expect(wheelGate(0, 160)).toBe(true);
  });
});

describe("anchorScroll", () => {
  const under = (s: { left: number; top: number }, p: { x: number; y: number }, z: number) => ({
    x: (s.left + p.x) / z,
    y: (s.top + p.y) / z,
  });
  it.each([
    [1, 2],
    [2, 3],
    [3, 2],
  ])("keeps the content point under the pointer for %i to %i", (from, to) => {
    const scroll = { left: 120, top: 80 };
    const pointer = { x: 200, y: 150 };
    const next = anchorScroll({ scroll, pointer, from, to });
    const a = under(scroll, pointer, from);
    const b = under(next, pointer, to);
    expect(b.x).toBeCloseTo(a.x);
    expect(b.y).toBeCloseTo(a.y);
  });
  it("clamps at 0 and returns the same scroll for the same level", () => {
    expect(
      anchorScroll({ scroll: { left: 0, top: 0 }, pointer: { x: 100, y: 100 }, from: 3, to: 1 }),
    ).toEqual({
      left: 0,
      top: 0,
    });
    expect(
      anchorScroll({ scroll: { left: 5, top: 7 }, pointer: { x: 1, y: 2 }, from: 2, to: 2 }),
    ).toEqual({
      left: 5,
      top: 7,
    });
  });
});
