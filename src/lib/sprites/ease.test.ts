import { describe, expect, it } from "vitest";
import {
  easeOrigin,
  easeOutCubic,
  easeProgress,
  easeScaleAt,
  keyPanDelta,
  panAt,
  panTarget,
  zoomEaseStart,
} from "./ease";

describe("easeOutCubic", () => {
  it("runs 0 to 1, monotonic, front-loaded, clamped", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
    let last = 0;
    for (let i = 1; i <= 10; i++) {
      const v = easeOutCubic(i / 10);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(2)).toBe(1);
  });
});

describe("easeProgress", () => {
  it("clamps and treats a zero duration as done", () => {
    expect(easeProgress(90, 180)).toBe(0.5);
    expect(easeProgress(-5, 180)).toBe(0);
    expect(easeProgress(500, 180)).toBe(1);
    expect(easeProgress(0, 0)).toBe(1);
  });
});

describe("zoomEaseStart", () => {
  it("is fromVisual / to", () => {
    expect(zoomEaseStart({ fromVisual: 1, to: 1.1 })).toBeCloseTo(1 / 1.1);
    expect(zoomEaseStart({ fromVisual: 2, to: 1.9 })).toBeGreaterThan(1);
    expect(zoomEaseStart({ fromVisual: 1.5, to: 1.5 })).toBe(1);
  });
});

describe("zoom ease end state", () => {
  it("is exactly scale 1 when done", () => {
    expect(easeScaleAt(1 / 1.1, 1)).toBe(1);
    expect(easeScaleAt(1.3, 1)).toBe(1);
    expect(easeScaleAt(0.5, 0)).toBe(0.5);
    expect(easeScaleAt(0.5, 0.5)).toBeCloseTo(0.75);
  });
});

describe("easeOrigin", () => {
  it("returns the wheel anchor in the new layout", () => {
    // zoom 1 -> 2, pointer 100, scroll 0 -> anchored scroll 100: the stage point 200 stays under the pointer.
    expect(easeOrigin({ before: 0, after: 100, ratio: 2 })).toBe(200);
  });
  it("is 0 unanchored and for ratio 1", () => {
    expect(easeOrigin({ before: 40, after: 40, ratio: 1.5 })).toBe(0);
    expect(easeOrigin({ before: 0, after: 10, ratio: 1 })).toBe(0);
  });
  it("is a fixed point of the old to new mapping", () => {
    const before = 30;
    const after = 85;
    const ratio = 1.25;
    const o = easeOrigin({ before, after, ratio });
    const s0 = 1 / ratio;
    const xOld = 70;
    const screenBefore = xOld - before;
    const screenStart = xOld * ratio * s0 + o * (1 - s0) - after;
    expect(screenStart).toBeCloseTo(screenBefore);
  });
});

describe("panTarget", () => {
  it("rounds, clamps and accumulates", () => {
    expect(panTarget({ current: 10, delta: 40.4, max: 500 })).toBe(50);
    expect(panTarget({ current: 10, delta: -40, max: 500 })).toBe(0);
    expect(panTarget({ current: 480, delta: 40, max: 500 })).toBe(500);
    expect(panTarget({ current: 5, delta: 40, max: -20 })).toBe(0);
    const a = panTarget({ current: 0, delta: 40, max: 500 });
    expect(panTarget({ current: a, delta: 40, max: 500 })).toBe(80);
  });
});

describe("pan ease end state", () => {
  it("is a whole pixel every frame and exactly the target at the end", () => {
    for (let i = 0; i < 20; i++) {
      expect(Number.isInteger(panAt({ from: 3, to: 123, k: i / 20 }))).toBe(true);
    }
    expect(panAt({ from: 3, to: 123, k: 1 })).toBe(123);
    expect(panAt({ from: 3, to: 123, k: 0 })).toBe(3);
  });
});

describe("keyPanDelta", () => {
  const client = { w: 400, h: 800 };
  it("maps keys", () => {
    expect(keyPanDelta("ArrowLeft", client)).toEqual({ x: -40, y: 0 });
    expect(keyPanDelta("ArrowDown", client)).toEqual({ x: 0, y: 40 });
    expect(keyPanDelta("PageDown", client)).toEqual({ x: 0, y: 700 });
    expect(keyPanDelta("PageUp", client)).toEqual({ x: 0, y: -700 });
    expect(keyPanDelta("Home", client)?.y).toBe(-Infinity);
    expect(keyPanDelta("End", client)?.y).toBe(Infinity);
    expect(keyPanDelta("a", client)).toBeNull();
  });
  it("Home and End clamp to the ends", () => {
    expect(panTarget({ current: 200, delta: -Infinity, max: 500 })).toBe(0);
    expect(panTarget({ current: 200, delta: Infinity, max: 500 })).toBe(500);
  });
});
