import { describe, expect, it } from "vitest";
import {
  opponentByNo,
  playTimes,
  sentTooEarly,
  TUG_MATCH_MS,
  TUG_RESULT_MS,
  TUG_WIN_SHOW_MS,
} from "./play";

const START = new Date("2026-12-29T05:00:00.000Z");
const at = (ms: number) => new Date(START.getTime() + ms);

describe("tug play times", () => {
  it("18 s match, 120 s for the result, a win shows 5 s", () => {
    expect([TUG_MATCH_MS, TUG_RESULT_MS, TUG_WIN_SHOW_MS]).toEqual([18_000, 120_000, 5000]);
    expect(playTimes(START)).toEqual({ matchEndsAt: at(18_000), resultUntil: at(138_000) });
  });

  it("a result is too early until the countdown and its ticks have passed", () => {
    for (const endTick of [1, 137, 300]) {
      const needed = 3000 + endTick * 50;
      expect(sentTooEarly(START, endTick, at(needed - 1))).toBe(true);
      expect(sentTooEarly(START, endTick, at(needed))).toBe(false);
    }
  });

  it("finds the five opponents by number", () => {
    expect([1, 2, 3, 4, 5].map((no) => opponentByNo(no)?.id)).toEqual([
      "cat",
      "buffalo",
      "monkey",
      "elephant",
      "dragon",
    ]);
    expect(opponentByNo(0)).toBeNull();
    expect(opponentByNo(6)).toBeNull();
  });
});
