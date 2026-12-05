import { describe, expect, it } from "vitest";
import { TINTS, msToNextBand, tintBandAt, tintStyle, type TintBand } from "./time-tint";

const H = 3_600_000;
/** Epoch ms for a UTC+7 wall time on 2026-12-03 (hour/min/sec in UTC+7). */
const at7 = (h: number, m = 0, s = 0) => Date.UTC(2026, 11, 3, h - 7, m, s);

const expected = (h: number): TintBand =>
  h >= 5 && h < 9 ? "morning" : h >= 9 && h < 17 ? "day" : h >= 17 && h < 20 ? "evening" : "night";

describe("time tint", () => {
  it("band by UTC+7 hour", () => {
    for (let h = 0; h < 24; h++) expect(tintBandAt(at7(h, 30))).toBe(expected(h));
    expect(tintBandAt(at7(4, 59, 59))).toBe("night");
    expect(tintBandAt(at7(5))).toBe("morning");
    expect(tintBandAt(at7(8, 59, 59))).toBe("morning");
    expect(tintBandAt(at7(9))).toBe("day");
    expect(tintBandAt(at7(16, 59, 59))).toBe("day");
    expect(tintBandAt(at7(17))).toBe("evening");
    expect(tintBandAt(at7(19, 59, 59))).toBe("evening");
    expect(tintBandAt(at7(20))).toBe("night");
  });

  it("converts from UTC, not the local zone", () => {
    expect(tintBandAt(Date.UTC(2026, 11, 3, 22, 0, 0))).toBe("morning"); // 05:00 next day
    expect(tintBandAt(Date.UTC(2026, 11, 3, 16, 59, 59))).toBe("night"); // 23:59:59
    expect(tintBandAt(Date.UTC(2026, 11, 3, 17, 0, 0))).toBe("night"); // 00:00 next day
    expect(tintBandAt(Date.UTC(2026, 11, 3, 2, 0, 0))).toBe("day"); // 09:00
    expect(tintBandAt(-8 * 3_600_000)).toBe("night"); // 23:00 on 1969-12-31 still wraps
  });

  it("msToNextBand", () => {
    expect(msToNextBand(at7(4, 59, 59))).toBe(1000);
    expect(msToNextBand(at7(5))).toBe(4 * H);
    expect(msToNextBand(at7(17))).toBe(3 * H);
    expect(msToNextBand(at7(20))).toBe(9 * H); // night to 05:00 across midnight
    expect(msToNextBand(at7(23, 59, 59))).toBe(5 * H + 1000);
    expect(msToNextBand(at7(0))).toBe(5 * H);
    for (let h = 0; h < 24; h++) {
      const ms = msToNextBand(at7(h, 17));
      expect(ms).toBeGreaterThan(0);
      expect(ms).toBeLessThanOrEqual(24 * H);
      expect(tintBandAt(at7(h, 17) + ms)).not.toBe(tintBandAt(at7(h, 17)));
    }
  });

  it("tint alphas", () => {
    for (const t of Object.values(TINTS)) expect(t.alpha).toBeLessThanOrEqual(0.2);
    expect(Math.min(...Object.values(TINTS).map((t) => t.alpha))).toBe(TINTS.day.alpha);
  });

  it("tintStyle is an rgba string", () => {
    expect(tintStyle("night")).toBe("rgba(32, 42, 58, 0.2)");
    expect(tintStyle("evening")).toBe("rgba(232, 106, 90, 0.14)");
  });
});
