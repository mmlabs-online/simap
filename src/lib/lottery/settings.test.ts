import { describe, expect, it } from "vitest";
import {
  LOTTERY_SETTINGS_DEFAULTS,
  LOTTERY_SETTINGS_SELECT,
  lotterySettingsFromRow,
} from "./settings";

describe("LOTTERY_SETTINGS_SELECT", () => {
  it("reads draw_interval_minutes directly (no coalesce) and never names draw_interval_hours", () => {
    expect(LOTTERY_SETTINGS_SELECT).toContain("draw_interval_minutes as interval_minutes");
    expect(LOTTERY_SETTINGS_SELECT).not.toContain("coalesce");
    expect(LOTTERY_SETTINGS_SELECT).not.toContain("draw_interval_hours");
  });
});

describe("lotterySettingsFromRow", () => {
  it("maps interval_minutes to intervalMinutes; no row = defaults (240)", () => {
    expect(lotterySettingsFromRow({ interval_minutes: 90 })).toMatchObject({
      intervalMinutes: 90,
    });
    expect(lotterySettingsFromRow(undefined).intervalMinutes).toBe(240);
  });
});
