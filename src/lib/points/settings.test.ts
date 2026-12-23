import { describe, expect, it } from "vitest";
import {
  CUTOFF_STEP_MINUTES,
  LIMIT_KEYS,
  LIMIT_MIN,
  MUSIC_PRICE_MAX,
  MUSIC_PRICE_MIN,
  POINTS_DEFAULTS,
  POINTS_SETTINGS_COLUMNS,
  POINTS_VALUE_MAX,
  POINTS_VALUE_MIN,
  pointsSettingsFromRow,
  SETTINGS_INT_MAX,
  withLegacyBudgetKey,
} from "./settings";

describe("points settings", () => {
  it("POINTS_DEFAULTS equal the spec values", () => {
    expect(POINTS_DEFAULTS).toEqual({
      enabled: false,
      checkinOn: false,
      checkinPoints: 2,
      checkinEarlyOn: true,
      checkinEarlyPoints: 5,
      deviceReturnOnTimeOn: true,
      deviceReturnOnTimePoints: 5,
      profileCompleteOn: true,
      profileCompletePoints: 5,
      checkinCutoffMinutes: 540,
      kudosPoints: 5,
      kudosWeeklyBudget: 3,
      kudosPairLimit: 2,
      managerGrantCap: 50,
      managerWeeklyBudget: 300,
      adminGrantCap: 500,
      musicUploadPrice: 1,
      musicQueuePrice: 1,
      musicSkipPrice: 2,
      eventRankingOn: false,
    });
  });

  it("pointsSettingsFromRow(undefined) equals POINTS_DEFAULTS (a fresh copy, not the same object)", () => {
    const s = pointsSettingsFromRow(undefined);
    expect(s).toEqual(POINTS_DEFAULTS);
    expect(s).not.toBe(POINTS_DEFAULTS);
  });

  it("pointsSettingsFromRow maps every snake column of a full row", () => {
    const row: Record<string, unknown> = {};
    let i = 100;
    for (const col of Object.values(POINTS_SETTINGS_COLUMNS)) row[col] = i++;
    const s = pointsSettingsFromRow(row) as Record<string, unknown>;
    for (const [key, col] of Object.entries(POINTS_SETTINGS_COLUMNS)) expect(s[key]).toBe(row[col]);
    expect(Object.keys(s).sort()).toEqual(Object.keys(POINTS_DEFAULTS).sort());
  });

  it("every default lies inside its bound constant", () => {
    const d = POINTS_DEFAULTS;
    for (const p of [
      d.checkinEarlyPoints,
      d.deviceReturnOnTimePoints,
      d.profileCompletePoints,
      d.kudosPoints,
      d.managerGrantCap,
      d.adminGrantCap,
    ]) {
      expect(p).toBeGreaterThanOrEqual(POINTS_VALUE_MIN);
      expect(p).toBeLessThanOrEqual(POINTS_VALUE_MAX);
    }
    for (const p of [d.musicUploadPrice, d.musicQueuePrice, d.musicSkipPrice]) {
      expect(p).toBeGreaterThanOrEqual(MUSIC_PRICE_MIN);
      expect(p).toBeLessThanOrEqual(MUSIC_PRICE_MAX);
    }
    for (const k of LIMIT_KEYS) {
      expect(d[k]).toBeGreaterThanOrEqual(LIMIT_MIN[k]);
      expect(d[k]).toBeLessThanOrEqual(SETTINGS_INT_MAX);
    }
    expect(d.checkinCutoffMinutes % CUTOFF_STEP_MINUTES).toBe(0);
    expect(d.checkinCutoffMinutes).toBeLessThanOrEqual(1425);
  });

  it("withLegacyBudgetKey adds managerMonthlyBudget equal to managerWeeklyBudget and keeps other fields", () => {
    const v = withLegacyBudgetKey({ ...POINTS_DEFAULTS, managerWeeklyBudget: 120 });
    expect(v.managerMonthlyBudget).toBe(120);
    expect(v.managerWeeklyBudget).toBe(120);
    expect(v.kudosPairLimit).toBe(POINTS_DEFAULTS.kudosPairLimit);
  });
});
