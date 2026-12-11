import { describe, expect, it } from "vitest";
import { endOfWorkDate, msUntilNextWorkDate, workDateUtc7 } from "./work-date";

describe("workDateUtc7", () => {
  it.each([
    ["2026-11-26T16:59:59.999Z", "2026-11-26"],
    ["2026-11-26T17:00:00.000Z", "2026-11-27"],
    ["2026-11-30T17:00:00.000Z", "2026-12-01"],
    ["2026-12-31T17:00:00.000Z", "2027-01-01"],
    ["2028-02-28T17:00:00.000Z", "2028-02-29"],
  ])("%s -> %s", (iso, day) => {
    expect(workDateUtc7(new Date(iso))).toBe(day);
  });

  it("throws on an invalid Date", () => {
    expect(() => workDateUtc7(new Date("nope"))).toThrow();
  });
});

describe("msUntilNextWorkDate", () => {
  it.each([
    ["2026-11-26T16:59:59.000Z", 1000],
    ["2026-11-26T17:00:00.000Z", 86_400_000],
    ["2026-11-26T05:00:00.000Z", 12 * 3600_000],
    ["2026-11-26T17:00:00.001Z", 86_400_000 - 1],
  ])("%s -> %d ms", (iso, ms) => {
    expect(msUntilNextWorkDate(new Date(iso))).toBe(ms);
  });

  it("throws on an invalid Date", () => {
    expect(() => msUntilNextWorkDate(new Date("x"))).toThrow(RangeError);
  });
});

describe("endOfWorkDate", () => {
  it("2026-12-08 → 2026-12-08T17:00:00Z; workDateUtc7(end-1) is the same date, workDateUtc7(end) the next; malformed throws", () => {
    const end = endOfWorkDate("2026-12-08");
    expect(new Date(end).toISOString()).toBe("2026-12-08T17:00:00.000Z");
    expect(workDateUtc7(new Date(end - 1))).toBe("2026-12-08");
    expect(workDateUtc7(new Date(end))).toBe("2026-12-09");
    expect(() => endOfWorkDate("2026-12-8")).toThrow(RangeError);
    expect(() => endOfWorkDate("2026-13-45")).toThrow(RangeError);
    expect(() => endOfWorkDate("")).toThrow(RangeError);
  });
});
