import { describe, expect, it } from "vitest";
import type { SeatHistoryDay } from "@/lib/dashboard/seat-history";
import {
  CHART,
  emptyKind,
  niceTicks,
  noDataBefore,
  seriesPath,
  summarizeSeatUsage,
  xAt,
  xTickIndices,
  yAt,
} from "./seat-usage-chart";

const d = (day: string, total: number | null, assigned: number | null, disabled = false) =>
  ({ day, total, assigned, ...(disabled ? { disabled: true as const } : {}) }) as SeatHistoryDay;

describe("niceTicks", () => {
  it.each([
    [0, [0, 1]],
    [1, [0, 1]],
    [7, [0, 2, 4, 6, 8]],
    [52, [0, 20, 40, 60]],
    [84, [0, 50, 100]],
    [1000, [0, 500, 1000]],
  ])("%s", (max, ticks) => expect(niceTicks(max)).toEqual(ticks));
  it("integer steps only", () => {
    for (const max of [1, 2, 3, 9, 13, 99, 250]) {
      const t = niceTicks(max);
      expect(t.every((v) => Number.isInteger(v))).toBe(true);
      expect(t[t.length - 1]).toBeGreaterThanOrEqual(max);
      expect(t.length).toBeLessThanOrEqual(5);
    }
  });
});

describe("scales", () => {
  it("xAt", () => {
    expect(xAt(0, 30)).toBe(0);
    expect(xAt(29, 30)).toBe(CHART.w);
    expect(xAt(0, 1)).toBe(CHART.w / 2);
  });
  it("yAt", () => {
    expect(yAt(0, 10)).toBe(CHART.h - 4);
    expect(yAt(10, 10)).toBe(4);
    expect(Number.isNaN(yAt(0, 0))).toBe(false);
  });
});

describe("seriesPath", () => {
  it("all data is one subpath of n points", () => {
    const p = seriesPath([d("a", 4, 1), d("b", 4, 2), d("c", 4, 3)], "assigned", 4);
    expect(p.match(/M/g)).toHaveLength(1);
    expect(p.match(/L/g)).toHaveLength(2);
  });
  it("splits at null and disabled days", () => {
    const days = [d("a", 4, 1), d("b", null, null), d("c", 4, 2), d("d", 0, 0, true), d("e", 4, 3)];
    const p = seriesPath(days, "total", 4);
    expect(p.match(/M/g)).toHaveLength(3);
    expect(p).not.toContain(`${r(yAt(0, 4))}`);
    expect(p).not.toContain("NaN");
  });
  it("isolated data day is a zero-length subpath", () => {
    expect(seriesPath([d("a", null, null), d("b", 2, 1), d("c", null, null)], "total", 2)).toBe(
      "M500 4 L500 4",
    );
  });
  it("all null is empty", () => {
    expect(seriesPath([d("a", null, null)], "total", 1)).toBe("");
  });
});
const r = (n: number) => Math.round(n * 10) / 10;

describe("xTickIndices", () => {
  it("30 days", () => expect(xTickIndices(30, 5)).toEqual([0, 7, 15, 22, 29]));
  it("few points", () => expect(xTickIndices(3, 5)).toEqual([0, 1, 2]));
});

describe("noDataBefore", () => {
  it("later day with data", () =>
    expect(noDataBefore([d("a", null, null), d("b", null, null), d("c", 1, 0)])).toBe("c"));
  it("day 0 has data", () => expect(noDataBefore([d("a", 1, 0)])).toBeNull());
  it("all null", () => expect(noDataBefore([d("a", null, null)])).toBeNull());
});

describe("emptyKind", () => {
  it("all null", () => expect(emptyKind([d("a", null, null)])).toBe("no-data"));
  it("zero or disabled", () =>
    expect(emptyKind([d("a", null, null), d("b", 0, 0), d("c", 0, 0, true)])).toBe("no-seats"));
  it("otherwise null", () => expect(emptyKind([d("a", 0, 0), d("b", 3, 1)])).toBeNull());
});

describe("summarizeSeatUsage", () => {
  it("first, last, peak (latest on ties), disabled", () => {
    const s = summarizeSeatUsage([
      d("a", null, null),
      d("b", 5, 3),
      d("c", 0, 0, true),
      d("d", 5, 3),
      d("e", 6, 1),
    ])!;
    expect(s.first.day).toBe("b");
    expect(s.last.day).toBe("e");
    expect(s.peak.day).toBe("d");
    expect(s.disabledDays).toBe(1);
  });
  it("null for all null", () => expect(summarizeSeatUsage([d("a", null, null)])).toBeNull());
});
