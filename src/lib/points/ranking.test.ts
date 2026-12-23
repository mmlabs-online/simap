import { describe, expect, it } from "vitest";
import {
  EVENT_BOARD_SOURCES,
  EVENT_RANKING_BOARDS,
  EVENT_RANKING_START,
  eventRankingMode,
  RANKING_BOARDS,
  rankRows,
  topAndOwn,
  type RankRow,
} from "./ranking";
import { EARNING_SOURCES } from "./sources";

const r = (memberId: string, displayName: string, points: number): RankRow => ({
  memberId,
  displayName,
  points,
});

describe("RANKING_BOARDS", () => {
  it("is richest, earners, spenders", () => {
    expect([...RANKING_BOARDS]).toEqual(["richest", "earners", "spenders"]);
  });
});

describe("rankRows", () => {
  it("drops points 0 and negative", () => {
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

describe("event ranking (D241)", () => {
  it("has two boards counted from 2026-12-24 00:00 UTC+7", () => {
    expect(EVENT_RANKING_BOARDS).toEqual(["eventRichest", "eventEarners"]);
    expect(new Date(EVENT_RANKING_START).toISOString()).toBe("2026-12-23T17:00:00.000Z");
  });

  it("eventRichest adds every earned source but reversal; eventEarners only received cookies", () => {
    expect([...EVENT_BOARD_SOURCES.eventRichest].sort()).toEqual(
      EARNING_SOURCES.filter((s) => s !== "reversal").sort(),
    );
    for (const s of EVENT_BOARD_SOURCES.eventRichest) {
      expect(s).not.toMatch(/purchase|music|lottery|battle|refund|gift_sent/);
    }
    expect(EVENT_BOARD_SOURCES.eventEarners).toEqual(["kudos", "gift_received"]);
  });

  it("the mode is unknown without settings and off without the key", () => {
    expect(eventRankingMode(null)).toBeNull();
    expect(eventRankingMode({})).toBe(false);
    expect(eventRankingMode({ eventRankingOn: false })).toBe(false);
    expect(eventRankingMode({ eventRankingOn: true })).toBe(true);
  });
});
