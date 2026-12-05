import { fromAvatarLook } from "@/lib/sprites/character";
import { derivedChoice, lookFromChoice } from "@/lib/sprites/pixel-look";
import { describe, expect, it } from "vitest";
import { groupByDay } from "./days";
import { markRuns } from "./runs";
import type { ChatMessageDto } from "./types";

const msg = (id: string, who: string, at = "2026-12-02T05:00:00.000Z", deleted = false) =>
  ({
    id,
    author: {
      memberId: who,
      displayName: who,
      character: fromAvatarLook(lookFromChoice(derivedChoice("t"))),
      hasPhoto: false,
      photoVersion: 0,
    },
    createdAt: at,
    body: deleted ? null : "hi",
    deleted,
  }) as ChatMessageDto;

describe("markRuns", () => {
  it("gives [] for an empty list", () => {
    expect(markRuns([])).toEqual([]);
  });
  it("marks only the first of one author's messages", () => {
    expect(markRuns([msg("1", "a"), msg("2", "a"), msg("3", "a")]).map((r) => r.first)).toEqual([
      true,
      false,
      false,
    ]);
  });
  it("starts a new run after another author", () => {
    const r = markRuns([msg("1", "a"), msg("2", "a"), msg("3", "b"), msg("4", "a")]);
    expect(r.map((x) => x.first)).toEqual([true, false, true, true]);
  });
  it("keeps a deleted message inside the run", () => {
    const r = markRuns([msg("1", "a"), msg("2", "a", undefined, true), msg("3", "a")]);
    expect(r.map((x) => x.first)).toEqual([true, false, false]);
  });
  it("restarts per day group", () => {
    const groups = groupByDay(
      [msg("1", "a", "2026-12-01T05:00:00.000Z"), msg("2", "a", "2026-12-02T05:00:00.000Z")],
      new Date("2026-12-02T06:00:00.000Z"),
    );
    expect(groups).toHaveLength(2);
    expect(groups.flatMap((g) => markRuns(g.messages).map((x) => x.first))).toEqual([true, true]);
  });
});
