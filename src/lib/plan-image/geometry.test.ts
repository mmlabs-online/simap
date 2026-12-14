import { describe, expect, it } from "vitest";
import { planRect, planUploadSize } from "./geometry";

describe("planRect", () => {
  it("contains a wide image, centred vertically", () => {
    expect(planRect(10, 6, 2000, 500)).toEqual({ x: 0, y: 56, w: 320, h: 80 });
  });
  it("contains a tall image, centred horizontally", () => {
    expect(planRect(10, 6, 500, 2000)).toEqual({ x: 136, y: 0, w: 48, h: 192 });
  });
  it("fills an exact-aspect grid", () => {
    expect(planRect(10, 6, 640, 384)).toEqual({ x: 0, y: 0, w: 320, h: 192 });
  });
  it("square image on a non-square grid", () => {
    expect(planRect(10, 6, 100, 100)).toEqual({ x: 64, y: 0, w: 192, h: 192 });
  });
  it("refits when the grid changes", () => {
    expect(planRect(20, 6, 640, 384)).not.toEqual(planRect(10, 6, 640, 384));
  });
  it("returns null for zero, negative or non-finite sizes", () => {
    expect(planRect(0, 6, 10, 10)).toBeNull();
    expect(planRect(10, -1, 10, 10)).toBeNull();
    expect(planRect(10, 6, 0, 10)).toBeNull();
    expect(planRect(10, 6, 10, Number.NaN)).toBeNull();
    expect(planRect(Number.POSITIVE_INFINITY, 6, 10, 10)).toBeNull();
  });
});

describe("planUploadSize", () => {
  it("caps the long edge at 2048 and never upscales", () => {
    expect(planUploadSize(4096, 1024)).toEqual({ width: 2048, height: 512 });
    expect(planUploadSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(planUploadSize(1, 5000).width).toBeGreaterThanOrEqual(1);
  });
});
