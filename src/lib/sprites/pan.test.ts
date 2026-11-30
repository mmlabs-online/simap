import { describe, expect, it } from "vitest";
import { DRAG_THRESHOLD_PX, exceedsDragThreshold, panScroll } from "./pan";

const base = {
  start: { left: 100, top: 50 },
  origin: { x: 10, y: 10 },
  max: { left: 400, top: 300 },
};

describe("panScroll", () => {
  it("moves the scroll opposite to the pointer delta", () => {
    expect(panScroll({ ...base, pointer: { x: 40, y: 5 } })).toEqual({ left: 70, top: 55 });
  });

  it("clamps at 0 and at max", () => {
    expect(panScroll({ ...base, pointer: { x: 500, y: 500 } })).toEqual({ left: 0, top: 0 });
    expect(panScroll({ ...base, pointer: { x: -900, y: -900 } })).toEqual({ left: 400, top: 300 });
    expect(panScroll({ ...base, max: { left: -20, top: -5 }, pointer: { x: 0, y: 0 } })).toEqual({
      left: 0,
      top: 0,
    });
  });
});

describe("exceedsDragThreshold", () => {
  const o = { x: 0, y: 0 };
  it("3 px is a click, 4 px is a drag (either axis, diagonal included)", () => {
    expect(DRAG_THRESHOLD_PX).toBe(4);
    expect(exceedsDragThreshold(o, { x: 3, y: 0 })).toBe(false);
    expect(exceedsDragThreshold(o, { x: 0, y: -3 })).toBe(false);
    expect(exceedsDragThreshold(o, { x: 4, y: 0 })).toBe(true);
    expect(exceedsDragThreshold(o, { x: 0, y: 4 })).toBe(true);
    expect(exceedsDragThreshold(o, { x: 3, y: 3 })).toBe(true);
    expect(exceedsDragThreshold(o, { x: 2, y: 2 })).toBe(false);
  });
});
