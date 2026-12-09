import { describe, expect, it } from "vitest";
import { earnMonthUtc7 } from "./month";

describe("earnMonthUtc7", () => {
  it("2026-11-30T16:59:59.999Z -> 2026-11-01, 2026-11-30T17:00:00Z -> 2026-12-01", () => {
    expect(earnMonthUtc7(new Date("2026-11-30T16:59:59.999Z"))).toBe("2026-11-01");
    expect(earnMonthUtc7(new Date("2026-11-30T17:00:00Z"))).toBe("2026-12-01");
  });

  it("year rollover: 2026-12-31T17:00:00Z -> 2027-01-01; 2026-12-31T16:59:59Z -> 2026-12-01", () => {
    expect(earnMonthUtc7(new Date("2026-12-31T17:00:00Z"))).toBe("2027-01-01");
    expect(earnMonthUtc7(new Date("2026-12-31T16:59:59Z"))).toBe("2026-12-01");
  });

  it("invalid Date throws RangeError", () => {
    expect(() => earnMonthUtc7(new Date(NaN))).toThrow(RangeError);
  });
});
