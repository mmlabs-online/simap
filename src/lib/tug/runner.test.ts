import { describe, expect, it } from "vitest";
import { validatePlayResult } from "@/lib/validate/tug";
import { playTugBot, TUG_BOTS } from "@/lib/tug/bots";
import { tugReplay, type TugMode, type TugSetup } from "@/lib/tug/match";
import { sentTooEarly } from "@/lib/tug/play";
import { createTugRunner } from "@/lib/tug/runner";
import {
  TUG_COUNTDOWN_MS,
  TUG_MATCH_TICKS,
  TUG_MAX_EVENTS,
  TUG_OPPONENTS,
  TUG_RULES_VERSION,
} from "@/lib/tug/rules";

const GO = 10_000;
const setup = (p: Partial<TugSetup> = {}): TugSetup => ({
  version: TUG_RULES_VERSION,
  opponent: "cat",
  seed: 7,
  mode: "tap",
  ...p,
});

/** A small seeded generator (mulberry32) for the fuzz. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Without a bound, a player whose `eager` is close to 1 presses thousands of times a step and the test times out. */
const MAX_PRESSES = 50;

/**
 * A live match as the browser plays it: `advance` at irregular gaps with stalls, and between two of them up to
 * `MAX_PRESSES` events stamped anywhere since the last one, also before Go.
 */
function live(s: TugSetup, seed: number) {
  const rnd = random(seed);
  const runner = createTugRunner(s, GO);
  const positions: number[] = [];
  let now = GO - TUG_COUNTDOWN_MS;
  let down = false;
  let seen = 0;
  // How often the player presses differs from match to match, so that both sides win some.
  const eager = rnd();
  let last = now;
  let most = 0;
  let beforeGo = false;
  let stalled = false;
  while (!runner.match().winner) {
    now += rnd() < 0.02 ? 200 + rnd() * 1500 : 5 + rnd() * 60;
    stalled ||= now - last >= 200;
    let at = last;
    let presses = 0;
    for (; presses < MAX_PRESSES && rnd() < eager; presses++) {
      at += rnd() * (now - at);
      down = !down;
      beforeGo ||= at < GO;
      runner.press(down, at);
    }
    most = Math.max(most, presses);
    last = now;
    // One tick at a time, to keep every position.
    for (let t = GO; t <= now; t += 50) {
      runner.advance(t);
      const m = runner.match();
      if (m.tick > seen) {
        positions.push(m.pos);
        seen = m.tick;
      }
    }
    runner.advance(now);
    while (runner.match().tick > seen) {
      positions.push(runner.match().pos);
      seen += 1;
    }
  }
  return { runner, positions, now, most, beforeGo, stalled };
}

/** What the server does with the sent body. */
function server(s: TugSetup, input: number[]) {
  const body = validatePlayResult(JSON.parse(JSON.stringify({ hold: s.mode === "hold", input })));
  if (!body.ok) throw new Error("body refused");
  return tugReplay({ ...s, mode: body.value.hold ? "hold" : "tap", input: body.value.input });
}

const cases = TUG_OPPONENTS.flatMap(({ id }) =>
  (["tap", "hold"] as TugMode[]).map((mode) => [id, mode] as const),
);

describe("live match and replay", () => {
  const winners = new Set<string>();
  const covered = new Set<string>();

  it.each(cases)("live match equals tugReplay: %s, %s mode, 50 seeds", (opponent, mode) => {
    for (let seed = 1; seed <= 50; seed++) {
      const s = setup({ opponent, mode, seed: Math.imul(seed, 0x9e3779b1) >>> 0 });
      const { runner, positions, most, beforeGo, stalled } = live(s, seed);
      expect(most, `seed ${seed}`).toBeLessThanOrEqual(MAX_PRESSES);
      const m = runner.match();
      const replay = server(s, runner.input());
      expect(replay).toEqual({
        ok: true,
        winner: m.winner,
        endTick: m.tick,
        pos: m.pos,
        positions,
      });
      winners.add(m.winner!);
      const input = runner.input();
      if (beforeGo) covered.add("press before Go");
      if (stalled) covered.add("stall");
      if (input.some((tick, i) => tick === input[i - 1])) covered.add("shared tick");
      if (input.length === TUG_MAX_EVENTS) covered.add("full list");
    }
  });

  it("both sides win some of those matches", () => {
    expect([...winners].sort()).toEqual(["machine", "member"]);
  });

  it("those matches cover presses before Go, shared ticks, stalls and a full list", () => {
    expect([...covered].sort()).toEqual(["full list", "press before Go", "shared tick", "stall"]);
  });

  it("the comparison can fail: one recorded entry moved changes the replay", () => {
    let differed = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = setup({ opponent: "buffalo", seed });
      const { runner, positions } = live(s, seed);
      const input = runner.input();
      // Drop the first release and the press after it: one pull fewer, or one long brace.
      const changed = input.filter((_, i) => i !== 1 && i !== 2);
      const replay = server(s, changed);
      if (replay.ok && JSON.stringify(replay.positions) !== JSON.stringify(positions))
        differed += 1;
    }
    expect(differed).toBeGreaterThan(10);
  });

  it("the recorded input is a valid body and is never sent too early at zero latency", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const s = setup({ opponent: "monkey", seed });
      const runner = createTugRunner(s, GO);
      let now = GO;
      while (!runner.match().winner) {
        now += 25;
        if (seed % 2) runner.press(now % 100 === 0, now);
        runner.advance(now);
      }
      const replay = server(s, runner.input());
      expect(replay.ok).toBe(true);
      const startedAt = new Date(GO - TUG_COUNTDOWN_MS);
      expect(sentTooEarly(startedAt, runner.match().tick, new Date(now))).toBe(false);
    }
  });

  it.each(Object.entries(TUG_BOTS))(
    "the %s bot's presses as timestamps give its result",
    (_, b) => {
      for (const { id } of TUG_OPPONENTS) {
        const s = setup({ opponent: id, seed: 1234, mode: b.mode });
        const bot = playTugBot(b, s);
        const runner = createTugRunner(s, GO);
        bot.input.forEach((tick, i) => runner.press(i % 2 === 0, GO + tick * 50 + 10));
        runner.advance(GO + TUG_MATCH_TICKS * 50);
        expect({
          winner: runner.match().winner,
          endTick: runner.match().tick,
          input: runner.input(),
        }).toEqual(bot);
      }
    },
  );
});

describe("events and ticks", () => {
  it("a press and release in one tick are one pull; several pairs keep their order", () => {
    const runner = createTugRunner(setup(), GO);
    runner.press(true, GO + 5);
    runner.press(false, GO + 10);
    runner.press(true, GO + 20);
    runner.press(false, GO + 30);
    runner.advance(GO + 50);
    expect(runner.input()).toEqual([0, 0, 0, 0]);
    expect(runner.pulls()).toBe(2);
    expect(runner.match().pos).toBe(80 - 6);
  });

  it("a repeated state is not recorded", () => {
    const runner = createTugRunner(setup(), GO);
    runner.press(false, GO + 1);
    runner.press(true, GO + 2);
    runner.press(true, GO + 60);
    runner.advance(GO + 100);
    expect(runner.input()).toEqual([0]);
  });

  it.each(["tap", "hold"] as TugMode[])("a button held at Go is a press at tick 0 (%s)", (mode) => {
    const runner = createTugRunner(setup({ mode }), GO);
    runner.press(true, GO - 2000);
    runner.advance(GO + 50);
    expect(runner.input()).toEqual([0]);
    expect(runner.match().down).toBe(true);
  });

  it("a button held at Go keeps its place before the release that follows", () => {
    const runner = createTugRunner(setup(), GO);
    runner.press(true, GO - 500);
    runner.press(false, GO + 120);
    runner.advance(GO + 200);
    expect(runner.input()).toEqual([0, 2]);
  });

  it("a tap that ended before Go is nothing", () => {
    const runner = createTugRunner(setup(), GO);
    runner.press(true, GO - 500);
    runner.press(false, GO - 400);
    runner.advance(GO + 100);
    expect(runner.input()).toEqual([]);
    expect(runner.pulls()).toBe(0);
  });

  it("a tick is not played before it has passed", () => {
    const runner = createTugRunner(setup(), GO);
    runner.advance(GO + 49);
    expect(runner.match().tick).toBe(0);
    runner.advance(GO + 50);
    expect(runner.match().tick).toBe(1);
  });

  it("a late event goes to the next unplayed tick", () => {
    const runner = createTugRunner(setup(), GO);
    runner.advance(GO + 500);
    runner.press(true, GO + 60);
    runner.press(false, GO + 70);
    runner.advance(GO + 600);
    expect(runner.input()).toEqual([10, 10]);
  });

  it("events from tick 300 on or after a winner are dropped", () => {
    const late = createTugRunner(setup(), GO);
    late.press(true, GO + TUG_MATCH_TICKS * 50);
    late.advance(GO + 60_000);
    expect(late.input()).toEqual([]);
    expect(late.match().winner).toBe("machine");
    late.press(true, GO + 100);
    late.advance(GO + 70_000);
    expect(late.input()).toEqual([]);
  });

  it("records at most 1000 entries and plays no more than it records", () => {
    const runner = createTugRunner(setup({ mode: "hold" }), GO);
    for (let i = 0; i < 600; i++) {
      runner.press(true, GO + 1);
      runner.press(false, GO + 2);
    }
    runner.press(true, GO + 3);
    runner.advance(GO + 60_000);
    const input = runner.input();
    expect(input).toHaveLength(TUG_MAX_EVENTS);
    expect(server(setup({ mode: "hold" }), input)).toMatchObject({
      ok: true,
      endTick: runner.match().tick,
      pos: runner.match().pos,
    });
  });

  it("a 5 s stall is caught up in one advance", () => {
    const runner = createTugRunner(setup({ opponent: "elephant" }), GO);
    runner.advance(GO + 5000);
    expect(runner.match().tick).toBe(100);
  });
});
