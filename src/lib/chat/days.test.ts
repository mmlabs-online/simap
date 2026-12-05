import { fromAvatarLook } from "@/lib/sprites/character";
import { derivedChoice, lookFromChoice } from "@/lib/sprites/pixel-look";
import { describe, expect, it } from "vitest";
import { groupByDay } from "./days";
import type { ChatMessageDto } from "./types";

const msg = (id: string, createdAt: string): ChatMessageDto => ({
  id,
  author: {
    memberId: "m1",
    displayName: "An",
    character: fromAvatarLook(lookFromChoice(derivedChoice("t"))),
    hasPhoto: false,
    photoVersion: 0,
  },
  createdAt,
  body: "x",
  deleted: false,
});
const NOW = new Date("2026-12-01T05:00:00Z"); // 12:00 on 2026-12-01 in UTC+7

describe("groupByDay", () => {
  it("16:59:59Z and 17:00:00Z fall on different UTC+7 days", () => {
    const g = groupByDay([msg("1", "2026-11-30T16:59:59Z"), msg("2", "2026-11-30T17:00:00Z")], NOW);
    expect(g.map((x) => x.dayKey)).toEqual(["2026-11-30", "2026-12-01"]);
  });
  it("today and yesterday are relative to now in UTC+7, not local time", () => {
    // 17:30Z on 30 Nov is already 1 Dec 00:30 in UTC+7.
    const late = new Date("2026-11-30T17:30:00Z");
    const g = groupByDay(
      [msg("1", "2026-11-30T10:00:00Z"), msg("2", "2026-11-30T17:10:00Z")],
      late,
    );
    expect(g[0].day).toEqual({ kind: "yesterday" });
    expect(g[1].day).toEqual({ kind: "today" });
  });
  it("an older day gets a short date text", () => {
    const g = groupByDay([msg("1", "2026-11-24T05:00:00Z")], NOW);
    expect(g[0].day).toEqual({ kind: "date", text: "Tue 24 Nov" });
  });
  it("one group per day, in order", () => {
    const g = groupByDay(
      [
        msg("1", "2026-12-01T01:00:00Z"),
        msg("2", "2026-12-01T02:00:00Z"),
        msg("3", "2026-12-01T03:00:00Z"),
      ],
      NOW,
    );
    expect(g).toHaveLength(1);
    expect(g[0].messages.map((m) => m.id)).toEqual(["1", "2", "3"]);
  });
  it("empty list gives no groups", () => {
    expect(groupByDay([], NOW)).toEqual([]);
  });
});
