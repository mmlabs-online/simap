import { describe, expect, it } from "vitest";
import { containFit } from "./image-fit";

describe("containFit", () => {
  it("wide image in a square grid is centred vertically", () => {
    expect(containFit(200, 100, 20, 20)).toEqual({ x: 0, y: 5, w: 20, h: 10 });
  });
  it("tall image is centred horizontally", () => {
    expect(containFit(100, 200, 20, 20)).toEqual({ x: 5, y: 0, w: 10, h: 20 });
  });
  it("same aspect fills the grid", () => {
    expect(containFit(400, 300, 16, 12)).toEqual({ x: 0, y: 0, w: 16, h: 12 });
  });
  it("1x2048 extreme stays inside the grid", () => {
    const r = containFit(1, 2048, 10, 20);
    expect(r.h).toBe(20);
    expect(r.x).toBeCloseTo((10 - r.w) / 2, 10);
    expect(r.w).toBeGreaterThan(0);
    expect(r.w).toBeLessThan(0.01);
  });
});
