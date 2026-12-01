import { describe, expect, it } from "vitest";
import {
  allowedZooms,
  anchorScroll,
  canvasSize,
  clampZoom,
  fitFloor,
  fitZoom,
  fitsCanvas,
  frameInner,
  formatZoom,
  isZoomLimited,
  roundZoom,
  screenRect,
  stepZoom,
  wheelGate,
  wheelZoomStep,
  zoomLevels,
} from "./zoom";

const ALL = zoomLevels();

describe("zoomLevels with a lower bound (D91)", () => {
  it("with min 0.1: 40 levels from 0.1 to 4.0, each equal to its literal", () => {
    const l = zoomLevels(0.1);
    expect(l).toHaveLength(40);
    expect(l[0]).toBe(0.1);
    expect(l[2]).toBe(0.3);
    expect(l[6]).toBe(0.7);
    expect(l.at(-1)).toBe(4);
  });
  it("default is unchanged (1.0 to 4.0)", () => {
    expect(zoomLevels()).toHaveLength(31);
    expect(zoomLevels()[0]).toBe(1);
    expect(zoomLevels(1)).toEqual(zoomLevels());
  });
  it("allowedZooms with min 0.4 starts at 0.4; budget still cuts the top (2400x2400 -> last 1.7)", () => {
    const a = allowedZooms({ w: 2400, h: 2400 }, 0.4);
    expect(a[0]).toBe(0.4);
    expect(a.at(-1)).toBe(1.7);
  });
  it("4096x4097 with min 0.1 is non-empty, last below 1.0", () => {
    const a = allowedZooms({ w: 4096, h: 4097 }, 0.1);
    expect(a.length).toBeGreaterThan(0);
    expect(a.at(-1)).toBeLessThan(1);
  });
});

describe("fitZoom", () => {
  it("small room zooms in: 320x224 bounds in a 1000x700 frame -> 3.1", () => {
    expect(fitZoom({ w: 320, h: 224 }, { w: 1000, h: 700 })).toBe(3.1);
  });
  it("big room goes below 1.0: 3200x2400 in 1000x700 -> 0.2", () => {
    expect(fitZoom({ w: 3200, h: 2400 }, { w: 1000, h: 700 })).toBe(0.2);
  });
  it("wide room is width-bound; tall room is height-bound", () => {
    expect(fitZoom({ w: 1000, h: 100 }, { w: 500, h: 500 })).toBe(0.5);
    expect(fitZoom({ w: 100, h: 1000 }, { w: 500, h: 500 })).toBe(0.5);
  });
  it("caps at 4.0 for a tiny room and at the canvas budget (2400x2400, huge frame -> 1.7)", () => {
    expect(fitZoom({ w: 10, h: 10 }, { w: 1000, h: 1000 })).toBe(4);
    expect(fitZoom({ w: 2400, h: 2400 }, { w: 9000, h: 9000 })).toBe(1.7);
  });
  it("exact fit is not rounded down by float noise", () => {
    expect(fitZoom({ w: 640, h: 480 }, { w: 640, h: 480 })).toBe(1);
    expect(fitZoom({ w: 330, h: 10 }, { w: 1000, h: 1000 })).toBe(3);
  });
  it("floors at 0.1 when nothing fits", () => {
    expect(fitZoom({ w: 10000, h: 10000 }, { w: 10, h: 10 })).toBe(0.1);
  });
  it("returns null for a zero frame or zero bounds", () => {
    expect(fitZoom({ w: 100, h: 100 }, { w: 0, h: 500 })).toBeNull();
    expect(fitZoom({ w: 100, h: 100 }, { w: 500, h: 0 })).toBeNull();
    expect(fitZoom({ w: 0, h: 100 }, { w: 500, h: 500 })).toBeNull();
  });
  it("the result fits the frame and the next level does not", () => {
    const cases = [
      [
        { w: 320, h: 224 },
        { w: 1000, h: 700 },
      ],
      [
        { w: 1234, h: 777 },
        { w: 390, h: 590 },
      ],
      [
        { w: 640, h: 480 },
        { w: 800, h: 300 },
      ],
    ] as const;
    for (const [b, f] of cases) {
      const z = fitZoom(b, f);
      expect(z).not.toBeNull();
      const c = canvasSize(b, z!);
      expect(c.w <= f.w && c.h <= f.h).toBe(true);
      const next = allowedZooms(b, 0.1).find((x) => x > z!);
      if (next !== undefined) {
        const n = canvasSize(b, next);
        expect(n.w <= f.w && n.h <= f.h).toBe(false);
      }
    }
  });
});

describe("fitFloor", () => {
  it("min(1, fit): 0.4 -> 0.4, 2.3 -> 1.0, null -> 1.0", () => {
    expect(fitFloor(0.4)).toBe(0.4);
    expect(fitFloor(2.3)).toBe(1);
    expect(fitFloor(null)).toBe(1);
  });
});

describe("frameInner", () => {
  it("max-height none uses clientHeight; a px cap gives the floor minus borders; width is clientWidth", () => {
    expect(
      frameInner({ clientWidth: 300, clientHeight: 400, offsetHeight: 402, maxHeight: "none" }),
    ).toEqual({ w: 300, h: 400 });
    expect(
      frameInner({ clientWidth: 300, clientHeight: 0, offsetHeight: 2, maxHeight: "590.4px" }),
    ).toEqual({ w: 300, h: 588 });
  });
});

describe("zoomLevels", () => {
  it("is 1.0 to 4.0 in 31 tenths, each equal to its literal", () => {
    expect(ALL).toHaveLength(31);
    expect(ALL[0]).toBe(1);
    expect(ALL[30]).toBe(4);
    expect(ALL[1]).toBe(1.1);
    expect(ALL[2]).toBe(1.2);
    expect(ALL[17]).toBe(2.7);
    expect(ALL[23]).toBe(3.3);
  });
});

describe("roundZoom", () => {
  it("rounds to one decimal without drift", () => {
    expect(roundZoom(1.1 + 0.1)).toBe(1.2);
    expect(roundZoom(0.1 * 3 + 1)).toBe(1.3);
    expect(roundZoom(2.6999999)).toBe(2.7);
  });
});

describe("allowedZooms", () => {
  it("a 20 x 15 tile room allows all 31", () => {
    expect(allowedZooms({ w: 20 * 32, h: 15 * 32 })).toEqual(ALL);
  });
  it("2048 x 2048 px stops at 2.0; 2400 x 2400 px stops at 1.7; 4096 x 4097 allows none", () => {
    expect(allowedZooms({ w: 2048, h: 2048 }).at(-1)).toBe(2);
    expect(allowedZooms({ w: 2048, h: 2049 }).at(-1)).toBe(1.9);
    expect(allowedZooms({ w: 2400, h: 2400 }).at(-1)).toBe(1.7);
    expect(allowedZooms({ w: 4096, h: 4097 })).toEqual([]);
  });
  it("a 2048 x 32 px strip is limited by the side cap", () => {
    expect(allowedZooms({ w: 2048, h: 32 })).toEqual(ALL);
    expect(fitsCanvas(8192, 128)).toBe(true);
    expect(fitsCanvas(2049 * 4, 128)).toBe(false);
    expect(allowedZooms({ w: 2049, h: 32 }).at(-1)).toBe(3.9);
  });
  it("is a prefix of zoomLevels and every level fits with the rounded size", () => {
    for (const b of [
      { w: 2400, h: 2400 },
      { w: 2049, h: 32 },
      { w: 1500, h: 900 },
    ]) {
      const a = allowedZooms(b);
      expect(a).toEqual(ALL.slice(0, a.length));
      for (const z of a) {
        const c = canvasSize(b, z);
        expect(fitsCanvas(c.w, c.h)).toBe(true);
      }
    }
  });
});

describe("isZoomLimited", () => {
  it("false for all 31, true for a cap of 2.3, true for none", () => {
    expect(isZoomLimited(ALL)).toBe(false);
    expect(isZoomLimited(ALL.slice(0, 14))).toBe(true);
    expect(isZoomLimited([])).toBe(true);
  });
});

describe("canvasSize", () => {
  it("rounds to whole pixels and equals bounds * z at an integer zoom", () => {
    expect(canvasSize({ w: 330, h: 260 }, 1.1)).toEqual({ w: 363, h: 286 });
    expect(canvasSize({ w: 330, h: 260 }, 1.3)).toEqual({ w: 429, h: 338 });
    expect(canvasSize({ w: 330, h: 260 }, 3)).toEqual({ w: 990, h: 780 });
  });
});

describe("screenRect", () => {
  const bounds = { x: 0, y: 0, w: 320, h: 64 };
  it("adjacent tiles share edges at 1.1, 1.3 and 2.7; the last tile ends at the canvas size", () => {
    for (const z of [1.1, 1.3, 2.7]) {
      let prevRight = 0;
      for (let n = 0; n < 10; n++) {
        const r = screenRect({ x: n * 32, y: 0, w: 32, h: 32 }, bounds, z);
        expect(Number.isInteger(r.left) && Number.isInteger(r.width)).toBe(true);
        expect(r.left).toBe(prevRight);
        prevRight = r.left + r.width;
      }
      expect(prevRight).toBe(canvasSize(bounds, z).w);
    }
  });
  it("handles a negative origin and equals (x - bx) * z at an integer zoom", () => {
    const b = { x: -40, y: -8, w: 360, h: 72 };
    expect(screenRect({ x: 0, y: 0, w: 32, h: 32 }, b, 3)).toEqual({
      left: 120,
      top: 24,
      width: 96,
      height: 96,
    });
    const r = screenRect({ x: -40, y: -8, w: 32, h: 32 }, b, 1.3);
    expect(r.left).toBe(0);
    expect(r.top).toBe(0);
  });
});

describe("formatZoom", () => {
  it("shows one decimal", () => {
    expect(formatZoom(1)).toBe("1.0");
    expect(formatZoom(1.3)).toBe("1.3");
    expect(formatZoom(4)).toBe("4.0");
  });
});

describe("clampZoom", () => {
  it("keeps an allowed level, drops to the largest allowed below it, null for none", () => {
    expect(clampZoom(2, ALL.slice(0, 9))).toBe(1.8);
    expect(clampZoom(2, ALL)).toBe(2);
    expect(clampZoom(1.25, ALL)).toBe(1.2);
    expect(clampZoom(0.5, ALL)).toBe(1);
    expect(clampZoom(2, [])).toBeNull();
  });
});

describe("stepZoom", () => {
  it("steps 0.1 up and down", () => {
    expect(stepZoom(1, ALL, 1)).toBe(1.1);
    expect(stepZoom(1.2, ALL, -1)).toBe(1.1);
    expect(stepZoom(2.6, ALL, 1)).toBe(2.7);
  });
  it("returns null below 1.0, at the cap and for an empty allowed", () => {
    expect(stepZoom(1, ALL, -1)).toBeNull();
    expect(stepZoom(4, ALL, 1)).toBeNull();
    expect(stepZoom(2.3, ALL.slice(0, 14), 1)).toBeNull();
    expect(stepZoom(1, [], 1)).toBeNull();
  });
  it("works from an unrounded 1.2000000000000002", () => {
    expect(stepZoom(1.1 + 0.1, ALL, 1)).toBe(1.3);
    expect(stepZoom(1.1 + 0.1, ALL, -1)).toBe(1.1);
  });
});

describe("wheelZoomStep", () => {
  it("wheel up goes 0.1 in, down 0.1 out", () => {
    expect(wheelZoomStep(1.2, ALL, -100)).toBe(1.3);
    expect(wheelZoomStep(1.2, ALL, 100)).toBe(1.1);
  });
  it("is null at the ends, at a fractional cap, for no delta and NaN", () => {
    expect(wheelZoomStep(1, ALL, 100)).toBeNull();
    expect(wheelZoomStep(4, ALL, -100)).toBeNull();
    expect(wheelZoomStep(2.3, ALL.slice(0, 14), -100)).toBeNull();
    expect(wheelZoomStep(2, ALL, 0)).toBeNull();
    expect(wheelZoomStep(2, ALL, NaN)).toBeNull();
    expect(wheelZoomStep(1, [], -100)).toBeNull();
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

describe("anchorScroll fractional", () => {
  it("keeps the content point under the pointer within 1 px against the rounded layout", () => {
    const bounds = { w: 640, h: 480 };
    for (const [from, to] of [
      [1.2, 1.3],
      [2.6, 2.7],
    ]) {
      const scroll = { left: 100, top: 60 };
      const pointer = { x: 200, y: 150 };
      const next = anchorScroll({ scroll, pointer, from, to });
      const c = canvasSize(bounds, to);
      // content point (room px) before, and the screen position it has in the rounded layout after
      const roomX = (scroll.left + pointer.x) / from;
      const roomY = (scroll.top + pointer.y) / from;
      const screenX = roomX * (c.w / bounds.w) - next.left;
      const screenY = roomY * (c.h / bounds.h) - next.top;
      expect(Math.abs(screenX - pointer.x)).toBeLessThan(1);
      expect(Math.abs(screenY - pointer.y)).toBeLessThan(1);
    }
  });
});
