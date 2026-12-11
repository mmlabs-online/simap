import { describe, expect, it } from "vitest";
import { roomFrame } from "./frame";

describe("roomFrame", () => {
  it("interior with perimeter is x1 y2 w-2 h-3", () => {
    expect(roomFrame(10, 8, true).interior).toEqual({ x: 1, y: 2, w: 8, h: 5 });
  });
  it("null below 3x4", () => {
    expect(roomFrame(2, 8, true).interior).toBeNull();
    expect(roomFrame(8, 3, true).interior).toBeNull();
    expect(roomFrame(3, 4, true).interior).toEqual({ x: 1, y: 2, w: 1, h: 1 });
  });
  it("no perimeter = whole grid", () => {
    expect(roomFrame(5, 2, false).interior).toEqual({ x: 0, y: 0, w: 5, h: 2 });
  });
});
