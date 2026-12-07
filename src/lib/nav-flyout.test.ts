import { describe, expect, it } from "vitest";
import { flyoutPosition } from "./nav-flyout";

describe("flyoutPosition", () => {
  it("places the flyout right of the trigger, top-aligned", () => {
    expect(flyoutPosition({ top: 100, right: 72 }, 200, 800)).toEqual({ top: 100, left: 80 });
  });
  it("clamps up near the viewport bottom", () => {
    expect(flyoutPosition({ top: 700, right: 72 }, 200, 800)).toEqual({ top: 592, left: 80 });
  });
  it("never above the top margin when taller than the viewport", () => {
    expect(flyoutPosition({ top: 300, right: 72 }, 900, 600)).toEqual({ top: 8, left: 80 });
  });
});
