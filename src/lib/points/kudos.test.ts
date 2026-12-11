import { describe, expect, it } from "vitest";
import { checkKudosLimits, kudosWindowsUtc7, remainingKudos } from "./kudos";

const w = (iso: string) => kudosWindowsUtc7(new Date(iso));

describe("kudosWindowsUtc7", () => {
  it("Sunday 16:59:59Z is still the previous Monday; 17:00Z starts the next week (Monday 00:00 UTC+7)", () => {
    expect(w("2026-12-13T16:59:59Z").weekStart).toBe("2026-12-07");
    expect(w("2026-12-13T17:00:00Z").weekStart).toBe("2026-12-14");
  });
  it("Monday 00:00Z is that Monday (07:00 UTC+7); Sunday 23:59Z is already Monday UTC+7", () => {
    expect(w("2026-12-07T00:00:00Z").weekStart).toBe("2026-12-07");
    expect(w("2026-12-06T23:59:00Z").weekStart).toBe("2026-12-07");
  });
  it("year boundary and ISO week 53", () => {
    expect(w("2026-12-31T05:00:00Z").weekStart).toBe("2026-12-28");
    expect(w("2027-01-03T16:59:00Z").weekStart).toBe("2026-12-28");
    expect(w("2027-01-03T17:00:00Z").weekStart).toBe("2027-01-04");
  });
  it("resetsAt is the next Monday 00:00 UTC+7 = Sunday 17:00Z", () => {
    expect(w("2026-12-09T10:00:00Z").resetsAt).toBe("2026-12-13T17:00:00.000Z");
    expect(w("2026-12-13T17:00:00Z").resetsAt).toBe("2026-12-20T17:00:00.000Z");
  });
  it("the pair window is the UTC+7 calendar month", () => {
    const m = w("2026-12-09T10:00:00Z");
    expect(m.pairFrom).toBe("2026-11-30T17:00:00.000Z");
    expect(m.pairTo).toBe("2026-12-31T17:00:00.000Z");
    expect(w("2026-11-30T17:00:00Z").pairFrom).toBe("2026-11-30T17:00:00.000Z");
    expect(w("2026-11-30T16:59:59Z").pairTo).toBe("2026-11-30T17:00:00.000Z");
  });
  it("December rolls over to January", () => {
    const m = w("2026-12-31T17:00:00Z");
    expect(m.pairFrom).toBe("2026-12-31T17:00:00.000Z");
    expect(m.pairTo).toBe("2027-01-31T17:00:00.000Z");
  });
  it("throws on an invalid Date", () => {
    expect(() => kudosWindowsUtc7(new Date("x"))).toThrow(RangeError);
  });
});

describe("checkKudosLimits", () => {
  const ok = { self: false, weeklyBudget: 3, usedThisWeek: 0, pairLimit: 2, pairCount: 0 };
  it("below both limits is ok", () => {
    expect(checkKudosLimits(ok)).toEqual({ ok: true });
    expect(checkKudosLimits({ ...ok, usedThisWeek: 2, pairCount: 1 })).toEqual({ ok: true });
  });
  it("self wins over budget and pair", () => {
    expect(checkKudosLimits({ ...ok, self: true, usedThisWeek: 9, pairCount: 9 })).toEqual({
      ok: false,
      code: "self_kudos",
    });
  });
  it("budget 0 and used = budget refuse with remaining 0", () => {
    const want = { ok: false, code: "kudos_budget", remaining: 0 };
    expect(checkKudosLimits({ ...ok, weeklyBudget: 0 })).toEqual({ ...want, cap: 0 });
    expect(checkKudosLimits({ ...ok, usedThisWeek: 3 })).toEqual({ ...want, cap: 3 });
  });
  it("used above the budget (lowered mid-week) refuses, remaining never negative", () => {
    expect(checkKudosLimits({ ...ok, usedThisWeek: 5 })).toEqual({
      ok: false,
      code: "kudos_budget",
      cap: 3,
      remaining: 0,
    });
  });
  it("pair count at the limit refuses; the budget is checked before the pair", () => {
    expect(checkKudosLimits({ ...ok, pairCount: 2 })).toEqual({
      ok: false,
      code: "kudos_pair_limit",
      cap: 2,
    });
    expect(checkKudosLimits({ ...ok, usedThisWeek: 3, pairCount: 2 })).toMatchObject({
      code: "kudos_budget",
    });
  });
});

describe("remainingKudos", () => {
  it("is never negative", () => {
    expect(remainingKudos(3, 1)).toBe(2);
    expect(remainingKudos(3, 3)).toBe(0);
    expect(remainingKudos(3, 7)).toBe(0);
  });
});
