import { describe, expect, it } from "vitest";
import { clampPanelWidth, panelMaxPx, panelWidthForKey } from "./checkin-panel-width";

describe("panelMaxPx", () => {
  it("is half the viewport, and the minimum on narrow viewports", () => {
    expect(panelMaxPx(1280)).toBe(640);
    expect(panelMaxPx(1920)).toBe(960);
    expect(panelMaxPx(500)).toBe(300);
  });
});

describe("clampPanelWidth", () => {
  it("clamps to the bounds and keeps in-range widths", () => {
    expect(clampPanelWidth(100, 1280)).toBe(300);
    expect(clampPanelWidth(900, 1280)).toBe(640);
    expect(clampPanelWidth(400, 1280)).toBe(400);
    expect(clampPanelWidth(Number.NaN, 1280)).toBe(300);
    expect(clampPanelWidth(Infinity, 1280)).toBe(300);
  });
  it("shrinks to the new max when the window shrinks, never below 300", () => {
    expect(clampPanelWidth(900, 1000)).toBe(500);
    expect(clampPanelWidth(900, 500)).toBe(300);
  });
});

describe("panelWidthForKey", () => {
  it("steps with the arrows, clamped at both bounds", () => {
    expect(panelWidthForKey("ArrowRight", 400, 1280)).toBe(432);
    expect(panelWidthForKey("ArrowLeft", 400, 1280)).toBe(368);
    expect(panelWidthForKey("ArrowLeft", 300, 1280)).toBe(300);
    expect(panelWidthForKey("ArrowRight", 640, 1280)).toBe(640);
  });
  it("Home and End jump to the bounds; other keys are ignored", () => {
    expect(panelWidthForKey("Home", 400, 1280)).toBe(300);
    expect(panelWidthForKey("End", 400, 1280)).toBe(640);
    expect(panelWidthForKey("a", 400, 1280)).toBeNull();
  });
});
