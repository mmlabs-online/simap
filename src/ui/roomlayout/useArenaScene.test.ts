import { describe, expect, it } from "vitest";
import { arenaScene } from "@/lib/pet-battle/arena-scene";
import { attackStyle } from "@/lib/pet-battle/attack-style";
import * as fx from "../pet-battle/battle-fixtures";
import { arenaStageOf, keepT0 } from "./useArenaScene";

const T = Date.parse(fx.FIXTURE_NOW);
const rect = { x: 96, y: 64, w: 96, h: 64 };
/** A clock whose server time `T` was read at perf time 500. */
const clock = { serverMs: T, atPerf: 500 };

describe("arenaStageOf", () => {
  const past = [
    fx.pastRound(
      1,
      { challenger: "attack", opponent: "guard" },
      { challenger: 1, opponent: 0 },
      -1,
    ),
  ];

  it("places a reveal on the perf clock by the server's time, not the browser's", () => {
    const b = fx.spectatorBattle({
      past,
      round: {
        no: 2,
        opensAt: new Date(T + 1000).toISOString(),
        deadlineAt: new Date(T + 9000).toISOString(),
      },
    });
    const scene = arenaScene(b, T);
    const stage = arenaStageOf(scene, rect, keepT0(null, scene, clock)!.t0)!;
    expect(stage.reveal).toEqual({
      moves: past[0]!.moves,
      t0: -500,
      style: attackStyle(b.id, 1),
    });
    expect(stage.loser).toBeNull();
    expect(stage.pets.challenger).toEqual({ prefix: "pet.cat_black", seed: "m-lan" });
  });

  it("the style follows the match and the round, not the moves", () => {
    const styleOf = (id: string, no: number, challenger: "attack" | "special") => {
      const last = fx.pastRound(
        no,
        { challenger, opponent: "guard" },
        { challenger: 0, opponent: 1 },
        -1,
      );
      const b = fx.spectatorBattle({
        id,
        past: [last],
        round: {
          no: no + 1,
          opensAt: new Date(T + 1000).toISOString(),
          deadlineAt: new Date(T + 9000).toISOString(),
        },
      });
      return arenaStageOf(arenaScene(b, T), rect, 0)!.reveal!.style;
    };
    for (const no of [1, 2, 3]) {
      expect(styleOf("b1", no, "attack")).toBe(attackStyle("b1", no));
      expect(styleOf("b1", no, "special")).toBe(attackStyle("b1", no));
    }
  });

  it("the other side of the winner lies down; an open challenge has no stage", () => {
    const b = fx.spectatorBattle({
      status: "finished",
      round: null,
      past,
      result: { outcome: "win", winner: "opponent", endedAt: new Date(T - 3000).toISOString() },
    });
    expect(arenaStageOf(arenaScene(b, T), rect, null)).toMatchObject({
      loser: "challenger",
      reveal: null,
    });
    expect(arenaStageOf(arenaScene(fx.spectatorOpenFixture, T), rect, null)).toBeNull();
  });
});

describe("keepT0", () => {
  const round = (no: number, resolved: number) =>
    fx.pastRound(
      no,
      { challenger: "attack", opponent: "guard" },
      { challenger: 1, opponent: 0 },
      resolved,
    );
  const scene = (id: string, past: ReturnType<typeof round>[], opensIn: number) =>
    arenaScene(
      fx.spectatorBattle({
        id,
        past,
        round: {
          no: past.length + 1,
          opensAt: new Date(T + opensIn).toISOString(),
          deadlineAt: new Date(T + opensIn + 8000).toISOString(),
        },
      }),
      T,
    );

  it("a later read of the same round keeps t0; the next round and another battle get a new one", () => {
    const first = keepT0(null, scene("b1", [round(1, -1)], 1000), clock)!;
    expect(first.t0).toBe(-500);
    // Read again on another clock, during the reveal and after a choose phase.
    const later = { serverMs: T + 40, atPerf: 900 };
    expect(keepT0(first, scene("b1", [round(1, -1)], 1000), later)).toBe(first);
    const choosing = keepT0(first, scene("b1", [round(1, -1)], -1000), later);
    expect(choosing).toBe(first);
    expect(keepT0(choosing, scene("b1", [round(1, -1)], 1000), later)).toBe(first);
    const next = keepT0(first, scene("b1", [round(1, -10), round(2, -1)], 1000), later)!;
    expect(next).not.toBe(first);
    const other = keepT0(first, scene("b2", [round(1, -1)], 1000), later)!;
    expect(other.t0).toBe(900 - 1040);
  });
});
