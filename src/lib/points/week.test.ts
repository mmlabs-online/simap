import { describe, expect, it } from "vitest";
import { addDaysIso, weekEarnMonthsUtc7, weekWindowUtc7 } from "@/lib/points/week";

describe("weekWindowUtc7", () => {
  it("Sunday 23:59 UTC+7 is in the week of 2026-12-07; Monday 00:00 UTC+7 starts 2026-12-14", () => {
    expect(weekWindowUtc7(new Date("2026-12-13T16:59:59.999Z")).weekStart).toBe("2026-12-07");
    expect(weekWindowUtc7(new Date("2026-12-13T17:00:00Z")).weekStart).toBe("2026-12-14");
  });

  it("from/to are Monday 00:00 UTC+7 instants", () => {
    const w = weekWindowUtc7(new Date("2026-12-09T05:00:00Z"));
    expect(w.from).toBe("2026-12-06T17:00:00.000Z");
    expect(w.to).toBe("2026-12-13T17:00:00.000Z");
  });

  it("week of Thu 2026-12-31 spans 2026-12-28..2027-01-04 and touches two earn months", () => {
    const now = new Date("2026-12-31T05:00:00Z");
    expect(weekWindowUtc7(now).weekStart).toBe("2026-12-28");
    expect(weekEarnMonthsUtc7(now)).toEqual(["2026-12-01", "2027-01-01"]);
  });

  it("a mid-month week touches one earn month", () => {
    expect(weekEarnMonthsUtc7(new Date("2026-12-09T05:00:00Z"))).toEqual(["2026-12-01"]);
  });

  it("throws RangeError on an invalid Date", () => {
    expect(() => weekWindowUtc7(new Date("x"))).toThrow(RangeError);
  });
});

describe("weekWindowUtc7 (D226 ranking weeks)", () => {
  it("Thursday 2026-12-17 is in the week of Monday 2026-12-14", () => {
    expect(weekWindowUtc7(new Date("2026-12-17T05:00:00Z")).weekStart).toBe("2026-12-14");
  });

  it("a UTC Sunday evening that is already Monday in UTC+7 starts the next week", () => {
    expect(weekWindowUtc7(new Date("2026-12-20T16:59:59Z")).weekStart).toBe("2026-12-14");
    expect(weekWindowUtc7(new Date("2026-12-20T20:00:00Z")).weekStart).toBe("2026-12-21");
  });

  it("the window is exactly 7 days", () => {
    const w = weekWindowUtc7(new Date("2026-12-17T05:00:00Z"));
    expect(Date.parse(w.to) - Date.parse(w.from)).toBe(7 * 24 * 3600_000);
  });
});

describe("addDaysIso", () => {
  it("crosses month and year ends", () => {
    expect(addDaysIso("2026-12-28", 7)).toBe("2027-01-04");
    expect(addDaysIso("2026-12-14", 6)).toBe("2026-12-20");
    expect(addDaysIso("2026-03-01", -1)).toBe("2026-02-28");
  });
});
