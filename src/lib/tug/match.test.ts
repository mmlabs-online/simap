import { describe, expect, it } from "vitest";
import { createTugMatch, tugReplay, tugStep, type TugMatch, type TugSetup } from "@/lib/tug/match";
import { tugSchedule } from "@/lib/tug/schedule";

/** A tap (press and release in one tick) every `step` ticks before `to`. */
function every(step: number, to = 300): number[] {
  const input: number[] = [];
  for (let t = 0; t < to; t += step) input.push(t, t);
  return input;
}

const setup = (over: Partial<TugSetup> = {}): TugSetup => ({
  version: 1,
  opponent: "cat",
  seed: 1,
  mode: "tap",
  ...over,
});

function replay(input: unknown, over: Partial<TugSetup> = {}) {
  const result = tugReplay({ ...setup(over), input });
  if (!result.ok) throw new Error(result.error);
  return result;
}

/** The rope's movement on each tick, tick 0 first. */
function moves(positions: number[]): number[] {
  return positions.map((pos, i) => pos - (positions[i - 1] ?? 0));
}

describe("golden matches, rules version 1", () => {
  it("cat, tapping every tick: the whole rope", () => {
    const r = replay(every(1));
    expect([r.winner, r.endTick, r.pos]).toEqual(["member", 62, 1034]);
    // Ticks 0..9 pull (40 - 6); ticks 10..19 are over the tap limit (-6).
    expect(r.positions).toEqual([
      34, 68, 102, 136, 170, 204, 238, 272, 306, 340, 334, 328, 322, 316, 310, 304, 298, 292, 286,
      280, 314, 348, 382, 416, 450, 484, 518, 552, 586, 620, 614, 608, 602, 596, 590, 584, 578, 572,
      566, 560, 594, 634, 674, 714, 754, 794, 834, 874, 914, 954, 954, 954, 954, 954, 954, 954, 954,
      954, 954, 954, 994, 1034,
    ]);
  });

  it.each([
    ["buffalo", 2, "tap", every(4), "machine", 44, -1130, [35]],
    ["monkey", 3, "tap", every(3), "machine", 134, -1066, [37, -474, -868]],
    ["elephant", 4, "tap", every(4), "machine", 300, -58, [36, 316, 572]],
    ["dragon", 5, "tap", every(3), "machine", 57, -1022, [34, -202]],
    ["dragon", 6, "hold", [0], "machine", 52, -1008, [-6, -858]],
  ] as const)("%s, seed %i, %s", (opponent, seed, mode, input, winner, endTick, pos, at) => {
    const r = replay(input, { opponent, seed, mode });
    expect([r.winner, r.endTick, r.pos]).toEqual([winner, endTick, pos]);
    expect([0, 50, 100].filter((t) => t < endTick).map((t) => r.positions[t])).toEqual(at);
  });

  it("replay equals stepping tick by tick", () => {
    const input = [0, 0, 3, 9, 12, 12, 30, 80, 81, 81, 200];
    const whole = replay(input, { opponent: "monkey" });
    let match: TugMatch = createTugMatch(setup({ opponent: "monkey" }));
    const positions: number[] = [];
    while (!match.winner) {
      const tick = match.tick;
      match = tugStep(
        match,
        input.flatMap((at, i) => (at === tick ? [i % 2 === 0] : [])),
      );
      positions.push(match.pos);
    }
    expect(positions).toEqual(whole.positions);
    expect([match.winner, match.tick]).toEqual([whole.winner, whole.endTick]);
    expect(tugStep(match, [true])).toBe(match);
  });
});

describe("tap, hold and brace", () => {
  it("a release within 3 ticks pulls 40, after 4 it pulls nothing", () => {
    expect(moves(replay([0, 3]).positions)[3]).toBe(34);
    expect(moves(replay([0, 4]).positions).slice(0, 5)).toEqual([-6, -6, -6, -6, -6]);
  });

  it("braces once down for 4 ticks and divides the force by 10, rounded up", () => {
    expect(moves(replay([0]).positions).slice(0, 7)).toEqual([-6, -6, -6, -6, -1, -1, -1]);
  });

  it("ignores a repeated press or release", () => {
    let match = createTugMatch(setup());
    match = tugStep(match, [false, true, true]);
    expect([match.down, match.pos]).toEqual([true, -6]);
  });

  it("a braced yank loses 140, an unbraced one 1400", () => {
    const over = { opponent: "buffalo" as const };
    const yank = tugSchedule(1, "buffalo", 1)[0]!;
    const lead = every(1, yank.actAt - 4);
    const loss = (input: number[]) => {
      const r = replay(input, over);
      return r.positions[yank.actAt - 1]! - r.positions[yank.endAt - 1]!;
    };
    expect(loss(lead)).toBe(1400);
    expect(loss([...lead, yank.actAt - 4])).toBe(140);
  });

  it("an 11th tap inside 20 ticks is ignored, and counts again after the window", () => {
    const input = [...every(1, 11), 19, 19, 20, 20];
    const m = moves(replay(input).positions);
    expect(m[9]).toBe(34);
    expect(m[10]).toBe(-6);
    expect(m[19]).toBe(-6);
    expect(m[20]).toBe(34);
  });
});

describe("how a match ends", () => {
  it("crossing the member's line wins at once", () => {
    const r = replay(every(1));
    expect(r.winner).toBe("member");
    expect(r.pos).toBeGreaterThanOrEqual(1000);
    expect(r.endTick).toBeLessThan(300);
  });

  it("crossing the machine's line loses at once", () => {
    const r = replay([], { opponent: "buffalo" });
    expect(r.winner).toBe("machine");
    expect(r.pos).toBeLessThanOrEqual(-1000);
    expect(r.endTick).toBeLessThan(300);
  });

  it.each([
    ["member's side", every(7), 1, "member", 436],
    ["machine's side", every(12), 1, "machine", -284],
    ["exactly the middle", [...every(10, 291), 291], 7, "machine", 0],
  ] as const)("time up with the marker on the %s", (_, input, seed, winner, pos) => {
    const r = replay(input, { seed });
    expect([r.winner, r.endTick, r.pos]).toEqual([winner, 300, pos]);
  });

  it("ignores events after the end", () => {
    expect(replay([...every(1), 299])).toEqual(replay(every(1)));
  });
});

describe("input validation", () => {
  it.each([
    ["a non-integer", [1.5]],
    ["a negative tick", [-1]],
    ["tick 300", [300]],
    ["a decreasing list", [3, 2]],
    ["more than 1000 entries", new Array<number>(1001).fill(0)],
    ["a sparse array", new Array<number>(2)],
    ["strings", ["1"]],
    ["a string", "0"],
    ["null", null],
    ["an object", {}],
  ])("rejects %s", (_, input) => {
    expect(tugReplay({ ...setup(), input })).toEqual({ ok: false, error: "invalid_timeline" });
  });

  it("rejects an unknown rules version and a seed that is not a uint32", () => {
    expect(tugReplay({ ...setup({ version: 2 }), input: [] })).toEqual({
      ok: false,
      error: "unknown_rules",
    });
    expect(() => createTugMatch(setup({ version: 2 }))).toThrow(RangeError);
    for (const seed of [-1, 1.5, 2 ** 32]) {
      expect(() => createTugMatch(setup({ seed }))).toThrow(RangeError);
    }
  });

  it("accepts an empty list, 1000 entries and a press that is never released", () => {
    expect(tugReplay({ ...setup(), input: [] }).ok).toBe(true);
    expect(tugReplay({ ...setup(), input: new Array<number>(1000).fill(0) }).ok).toBe(true);
    expect(tugReplay({ ...setup(), input: [5] }).ok).toBe(true);
  });
});

describe("hold to play", () => {
  const over = { mode: "hold" as const };
  /** The ticks on which a pull landed, against the cat (every other move is -6, -1 or 0). */
  const pullTicks = (input: number[]) =>
    moves(replay(input, over).positions).flatMap((move, t) => (move > 0 ? [t] : []));

  it("pulls 6 times in 20 ticks while down", () => {
    expect(pullTicks([0]).filter((t) => t < 20)).toHaveLength(6);
    expect(pullTicks([0]).filter((t) => t >= 20 && t < 40)).toHaveLength(6);
  });

  it("toggling fast never pulls more than 6 times a second", () => {
    const toggle = Array.from({ length: 300 }, (_, t) => t);
    const ticks = pullTicks(toggle);
    expect(ticks.length).toBeGreaterThan(0);
    for (const from of ticks) {
      expect(ticks.filter((t) => t >= from && t < from + 20).length).toBeLessThanOrEqual(6);
    }
    expect(pullTicks(every(1))).toEqual([]);
  });

  it("is braced from tick 0 while up, and again 4 ticks after letting go", () => {
    expect(moves(replay([], over).positions).slice(0, 5)).toEqual([-1, -1, -1, -1, -1]);
    expect(moves(replay([10, 12], over).positions).slice(10, 17)).toEqual([
      -6, -6, -6, -6, -6, -6, -1,
    ]);
  });
});
