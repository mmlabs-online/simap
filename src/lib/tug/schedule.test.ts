import { describe, expect, it } from "vitest";
import { tugReplay } from "@/lib/tug/match";
import { TUG_OPPONENTS, tugRules, type TugOpponentId, type TugRange } from "@/lib/tug/rules";
import { tugCue, tugSchedule, type TugEvent } from "@/lib/tug/schedule";

const SEEDS = 1000;
const rules = tugRules(1)!;

function schedules(opponent: TugOpponentId): TugEvent[][] {
  return Array.from({ length: SEEDS }, (_, seed) => tugSchedule(1, opponent, seed));
}

function inRange(value: number, [lo, hi]: TugRange) {
  expect(value).toBeGreaterThanOrEqual(lo);
  expect(value).toBeLessThanOrEqual(hi);
}

describe("tug schedule", () => {
  it.each(TUG_OPPONENTS.map((o) => o.id))(
    "%s warns before every act, acts never overlap and values stay in the table's ranges",
    (id) => {
      const tuning = rules.opponents[id];
      expect(tuning.warn).toBeGreaterThanOrEqual(12);
      for (const events of schedules(id)) {
        expect(events.length).toBeGreaterThan(0);
        events.forEach((e, i) => {
          const previous = events[i - 1];
          expect(e.actAt - e.warnAt).toBe(tuning.warn);
          expect(e.endAt).toBeGreaterThan(e.actAt);
          expect(e.actAt).toBeGreaterThanOrEqual(previous?.endAt ?? 0);
          if ("steps" in tuning) return;
          expect(e.warnAt).toBeLessThan(300);
          inRange(e.warnAt - (previous?.endAt ?? 0), previous ? tuning.gap : tuning.first);
          const act = tuning.acts.find((a) => a.kind === e.kind)!;
          expect(e.force).toBe(act.force);
          inRange(
            e.endAt - e.actAt,
            typeof act.ticks === "number" ? [act.ticks, act.ticks] : act.ticks,
          );
        });
      }
    },
  );

  it("each opponent does its own thing", () => {
    const kinds = (id: TugOpponentId) => [
      ...new Set(
        schedules(id)
          .flat()
          .map((e) => e.kind),
      ),
    ];
    expect(kinds("cat")).toEqual(["nap"]);
    expect(kinds("buffalo")).toEqual(["yank"]);
    expect(kinds("monkey")).toEqual(["burst"]);
    for (const events of schedules("elephant")) {
      expect(events.map((e) => e.force)).toEqual([8, 11, 14, 18]);
      events.forEach((e, i) => inRange(e.actAt - [80, 140, 200, 250][i]!, [-6, 6]));
      expect(events.map((e) => e.endAt)).toEqual([...events.slice(1).map((e) => e.actAt), 300]);
    }
    expect(kinds("dragon").sort()).toEqual(["burst", "nap", "yank"]);
    for (const events of schedules("dragon")) {
      expect(events.slice(0, 2).map((e) => e.kind)).toEqual(["yank", "yank"]);
      events.forEach((e, i) => {
        if (e.kind === "nap") expect(events[i - 1]?.kind).not.toBe("nap");
      });
    }
  });

  it.each([
    ["buffalo", 5],
    ["elephant", 8],
  ] as const)("%s keeps its force of %i during a warning", (opponent, force) => {
    // The second elephant warning comes during the first step; the first buffalo one before any act.
    const event = tugSchedule(1, opponent, 1)[opponent === "elephant" ? 1 : 0]!;
    const input: number[] = [];
    for (let t = 0; t < event.warnAt; t += 4) input.push(t, t);
    const result = tugReplay({ version: 1, opponent, seed: 1, mode: "tap", input });
    if (!result.ok) throw new Error(result.error);
    for (let t = event.warnAt; t < event.actAt; t++) {
      expect(result.positions[t - 1]! - result.positions[t]!).toBe(force);
    }
  });

  it("follows from the seed, over the whole uint32 range", () => {
    for (const seed of [0, 1, 2 ** 32 - 1]) {
      expect(tugSchedule(1, "dragon", seed)).toEqual(tugSchedule(1, "dragon", seed));
      expect(tugSchedule(1, "dragon", seed).length).toBeGreaterThan(0);
    }
    expect(tugSchedule(1, "dragon", 0)).not.toEqual(tugSchedule(1, "dragon", 1));
  });

  it("cues the warning, then the act", () => {
    const events = tugSchedule(1, "buffalo", 1);
    const e = events[0]!;
    expect(tugCue(events, e.warnAt - 1)).toBeNull();
    expect(tugCue(events, e.warnAt)).toEqual({ kind: "yank", stage: "warn", ticksLeft: 16 });
    expect(tugCue(events, e.actAt)).toEqual({ kind: "yank", stage: "act", ticksLeft: 10 });
    expect(tugCue(events, e.endAt)).toBeNull();
  });

  it("cues the next warning over a running act", () => {
    const events = tugSchedule(1, "elephant", 1);
    const next = events[1]!;
    expect(tugCue(events, next.warnAt)).toEqual({ kind: "heavier", stage: "warn", ticksLeft: 14 });
  });
});
