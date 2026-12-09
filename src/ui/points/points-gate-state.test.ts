import { describe, expect, it } from "vitest";
import { gateFromSettings, isPointsOn } from "./points-gate-state";

describe("gateFromSettings", () => {
  it("only enabled:true is on; enabled:false and every error fail closed", () => {
    expect(gateFromSettings({ ok: true, value: { enabled: true } })).toBe("on");
    expect(gateFromSettings({ ok: true, value: { enabled: false } })).toBe("off");
    expect(gateFromSettings({ ok: false })).toBe("off");
  });

  it("isPointsOn is true only for on", () => {
    expect(isPointsOn("on")).toBe(true);
    expect(isPointsOn("off")).toBe(false);
    expect(isPointsOn("unknown")).toBe(false);
  });
});
