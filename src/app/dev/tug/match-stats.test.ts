import { describe, expect, it } from "vitest";
import { playTugBot, TUG_BOTS } from "@/lib/tug/bots";
import { TUG_OPPONENTS, TUG_RULES_VERSION, type TugOpponentId } from "@/lib/tug/rules";
import { tugSchedule } from "@/lib/tug/schedule";
import { matchStats } from "./match-stats";

const setup = (opponent: TugOpponentId, mode: "tap" | "hold" = "tap") => ({
  version: TUG_RULES_VERSION,
  opponent,
  seed: 7,
  mode,
});

describe("match stats", () => {
  it.each(TUG_OPPONENTS)("no presses against $id: lost, nothing done", ({ id }) => {
    const s = matchStats(setup(id), []);
    expect(s).toMatchObject({ winner: "machine", pulls: 0, braces: 0, answered: 0, napsUsed: 0 });
    // Only what started before the end counts.
    const started = tugSchedule(1, id, 7).filter((e) => e.actAt < s.seconds * 20);
    expect(s.warnings).toBe(started.filter((e) => ["yank", "burst"].includes(e.kind)).length);
    expect(s.naps).toBe(started.filter((e) => e.kind === "nap").length);
  });

  it.each(TUG_OPPONENTS)("a bot that braces in time against $id", ({ id }) => {
    const bot = playTugBot(TUG_BOTS.react6, setup(id));
    const s = matchStats(setup(id), bot.input);
    expect(s.winner).toBe(bot.winner);
    expect(s.seconds).toBe(bot.endTick / 20);
    expect(s.answered).toBe(s.warnings);
    expect(s.pulls).toBeGreaterThan(0);
    expect(s.perSecond).toBeCloseTo(s.pulls / s.seconds, 0);
  });

  it("counts a nap as used when a pull falls in it", () => {
    const nap = tugSchedule(1, "cat", 7).find((e) => e.kind === "nap")!;
    const s = matchStats(setup("cat"), [nap.actAt, nap.actAt]);
    expect(s).toMatchObject({ pulls: 1, napsUsed: 1 });
  });

  it("does not count the brace that Hold to play starts with", () => {
    expect(matchStats(setup("cat", "hold"), []).braces).toBe(0);
    expect(matchStats(setup("cat", "hold"), [0, 10]).braces).toBe(1);
  });
});
