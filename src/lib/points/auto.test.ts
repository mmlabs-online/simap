import { describe, expect, it } from "vitest";
import { POINTS_DEFAULTS } from "./settings";
import { POINTS_SOURCES } from "./sources";
import { workDateUtc7 } from "@/lib/presence/work-date";
import {
  AUTO_SOURCES,
  autoRuleOn,
  autoRulePoints,
  beforeCutoff,
  isProfileComplete,
  isReturnOnTime,
  isSkippableDbError,
  workDateStartIso,
} from "./auto";

const d = (s: string) => new Date(s);

describe("beforeCutoff", () => {
  it("cutoff 540 around 09:00 UTC+7 and the midnight edge", () => {
    expect(beforeCutoff(d("2026-12-09T01:59:59.999Z"), 540)).toBe(true);
    expect(beforeCutoff(d("2026-12-09T02:00:00.000Z"), 540)).toBe(false);
    expect(beforeCutoff(d("2026-12-08T17:00:00.000Z"), 540)).toBe(true);
    expect(beforeCutoff(d("2026-12-08T16:59:59.999Z"), 540)).toBe(false);
  });
  it("cutoff 0 never pays; 1425 ends at 23:45", () => {
    expect(beforeCutoff(d("2026-12-08T17:00:00.000Z"), 0)).toBe(false);
    expect(beforeCutoff(d("2026-12-09T16:44:59.000Z"), 1425)).toBe(true);
    expect(beforeCutoff(d("2026-12-09T16:45:00.000Z"), 1425)).toBe(false);
  });
  it("throws on an invalid Date", () => {
    expect(() => beforeCutoff(new Date("x"), 540)).toThrow();
  });
});

describe("isReturnOnTime", () => {
  it("compares the UTC+7 start day with the expiry", () => {
    expect(isReturnOnTime("2026-12-09T16:59:59.999Z", "2026-12-09")).toBe(true);
    expect(isReturnOnTime("2026-12-09T17:00:00.000Z", "2026-12-09")).toBe(false);
    expect(isReturnOnTime("2026-12-08T10:00:00.000Z", "2026-12-09")).toBe(true);
    expect(isReturnOnTime("2026-12-08T10:00:00.000Z", null)).toBe(false);
  });
});

describe("isProfileComplete", () => {
  it("is true only when all three parts are true", () => {
    for (const named of [true, false])
      for (const photo of [true, false])
        for (const look of [true, false])
          expect(isProfileComplete({ named, photo, look })).toBe(named && photo && look);
  });
});

describe("workDateStartIso", () => {
  it("returns the UTC instant of 00:00 UTC+7", () => {
    expect(workDateStartIso("2026-12-09")).toBe("2026-12-08T17:00:00.000Z");
    expect(workDateUtc7(new Date(workDateStartIso("2026-12-09")))).toBe("2026-12-09");
  });
  it("throws on invalid input", () => {
    for (const x of ["2026-13-01", "x", "", "2026-02-30"])
      expect(() => workDateStartIso(x)).toThrow();
  });
});

describe("autoRuleOn / autoRulePoints", () => {
  it("read the keys of each source", () => {
    const s = { ...POINTS_DEFAULTS, deviceReturnOnTimeOn: false, profileCompletePoints: 9 };
    expect(autoRuleOn(POINTS_DEFAULTS, "checkin")).toBe(false);
    expect(autoRulePoints(POINTS_DEFAULTS, "checkin")).toBe(2);
    expect(autoRuleOn(POINTS_DEFAULTS, "checkin_early")).toBe(true);
    expect(autoRuleOn(s, "device_return_on_time")).toBe(false);
    expect(autoRulePoints(s, "profile_complete")).toBe(9);
    expect(autoRulePoints(s, "checkin_early")).toBe(POINTS_DEFAULTS.checkinEarlyPoints);
    expect(autoRulePoints(s, "device_return_on_time")).toBe(
      POINTS_DEFAULTS.deviceReturnOnTimePoints,
    );
  });
  it("AUTO_SOURCES is a subset of POINTS_SOURCES", () => {
    for (const a of AUTO_SOURCES) expect(POINTS_SOURCES).toContain(a);
  });
});

describe("isSkippableDbError", () => {
  it("allows the listed SQLSTATEs only", () => {
    for (const code of ["23505", "23514", "23503", "40P01", "55P03", "57014", "42P01", "42703"])
      expect(isSkippableDbError({ code })).toBe(true);
    for (const code of ["08006", "40001", "22012", "53300"])
      expect(isSkippableDbError({ code })).toBe(false);
    for (const e of [{}, new Error("x"), null, "23505"]) expect(isSkippableDbError(e)).toBe(false);
  });
});
