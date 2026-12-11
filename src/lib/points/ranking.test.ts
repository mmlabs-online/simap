import { describe, expect, it } from "vitest";
import { previousEarnMonth, rankingMonth, rankRows, topAndOwn, type RankRow } from "./ranking";

const r = (memberId: string, displayName: string, earned: number): RankRow => ({
  memberId,
  displayName,
  earned,
});

describe("previousEarnMonth", () => {
  it("rolls over the year", () => {
    expect(previousEarnMonth("2026-12-01")).toBe("2026-11-01");
    expect(previousEarnMonth("2026-01-01")).toBe("2025-12-01");
  });
  it("throws on a non month start", () => {
    for (const s of ["2026-13-01", "2026-12-02", "x"]) expect(() => previousEarnMonth(s)).toThrow();
  });
});

describe("rankingMonth", () => {
  it("current is the UTC+7 month", () => {
    expect(rankingMonth("current", new Date("2026-12-15T00:00:00Z"))).toBe("2026-12-01");
  });
  it("previous at the UTC+7 year boundary", () => {
    // 2026-12-31T17:30Z is 1 Jan 2027 in UTC+7
    const now = new Date("2026-12-31T17:30:00Z");
    expect(rankingMonth("current", now)).toBe("2027-01-01");
    expect(rankingMonth("previous", now)).toBe("2026-12-01");
  });
});

describe("rankRows", () => {
  it("drops earned 0 and negative", () => {
    expect(
      rankRows([r("a", "A", 0), r("b", "B", -3), r("c", "C", 4)]).map((x) => x.memberId),
    ).toEqual(["c"]);
  });
  it("ties share a rank (1, 1, 3) and the next score skips", () => {
    const out = rankRows([
      r("a", "A", 10),
      r("b", "B", 10),
      r("c", "C", 7),
      r("d", "D", 7),
      r("e", "E", 1),
    ]);
    expect(out.map((x) => x.rank)).toEqual([1, 1, 3, 3, 5]);
  });
  it("tied rows are ordered by folded display name, then raw name, then id", () => {
    const names = ["Hà", "Đức", "Bình", "Ánh"];
    const out = rankRows(names.map((n, i) => r(`m${i}`, n, 5)));
    expect(out.map((x) => x.displayName)).toEqual(["Ánh", "Bình", "Đức", "Hà"]);
    const same = rankRows([r("z", "An", 5), r("y", "An", 5), r("x", "an", 5)]);
    expect(same.map((x) => x.memberId)).toEqual(["y", "z", "x"]);
  });
});

describe("topAndOwn", () => {
  const many = (n: number) =>
    Array.from({ length: n }, (_, i) => r(`m${i + 1}`, `N${String(i).padStart(2, "0")}`, 100 - i));
  it("own inside the top 10 is flagged", () => {
    const { top, own } = topAndOwn(rankRows(many(12)), "m3");
    expect(top).toHaveLength(10);
    expect(top.filter((t) => t.isMe).map((t) => t.memberId)).toEqual(["m3"]);
    expect(own).toEqual({ rank: 3, points: 98 });
  });
  it("own outside the top 10", () => {
    const { top, own } = topAndOwn(rankRows(many(12)), "m12");
    expect(top).toHaveLength(10);
    expect(top.some((t) => t.isMe)).toBe(false);
    expect(own).toEqual({ rank: 12, points: 89 });
  });
  it("a tie across position 10 cuts at 10 rows and keeps the shared rank", () => {
    const rows = [...many(9), r("m10", "Q10", 50), r("m11", "Q11", 50)];
    const { top, own } = topAndOwn(rankRows(rows), "m11");
    expect(top).toHaveLength(10);
    expect(top[9].rank).toBe(10);
    expect(own).toEqual({ rank: 10, points: 50 });
  });
  it("not listed is Not ranked yet; no member id gives null", () => {
    const ranked = rankRows(many(2));
    expect(topAndOwn(ranked, "nobody").own).toEqual({ rank: null, points: 0 });
    expect(topAndOwn(ranked, null).own).toBeNull();
  });
});
