import { describe, expect, it } from "vitest";
import { roomFrame } from "./frame";
import { AI_MIN_GRID, fitSuggestedSize } from "./size-fit";

describe("fitSuggestedSize", () => {
  const none = { w: 1, h: 1 };
  it("raises a size below the frame minimum", () => {
    expect(fitSuggestedSize({ w: 1, h: 2 }, none)).toEqual({ w: 3, h: 4, adjusted: true });
  });
  it("raises a size below the room minimum", () => {
    expect(fitSuggestedSize({ w: 6, h: 6 }, { w: 9, h: 5 })).toEqual({
      w: 9,
      h: 6,
      adjusted: true,
    });
  });
  it("leaves a size within bounds unchanged", () => {
    expect(fitSuggestedSize({ w: 12, h: 10 }, { w: 4, h: 4 })).toEqual({
      w: 12,
      h: 10,
      adjusted: false,
    });
  });
  it("never goes above 64", () => {
    expect(fitSuggestedSize({ w: 64, h: 64 }, { w: 70, h: 70 })).toMatchObject({ w: 64, h: 64 });
  });
  it("AI_MIN_GRID is the smallest size with a free interior", () => {
    expect(roomFrame(AI_MIN_GRID.w, AI_MIN_GRID.h, true).interior).not.toBeNull();
    expect(roomFrame(AI_MIN_GRID.w - 1, AI_MIN_GRID.h, true).interior).toBeNull();
    expect(roomFrame(AI_MIN_GRID.w, AI_MIN_GRID.h - 1, true).interior).toBeNull();
  });
});
