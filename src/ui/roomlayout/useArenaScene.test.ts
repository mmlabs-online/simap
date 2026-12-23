import { describe, expect, it } from "vitest";
import { arenaScene } from "@/lib/pet-battle/arena-scene";
import * as fx from "../pet-battle/battle-fixtures";
import { arenaStageOf } from "./useArenaScene";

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
    const stage = arenaStageOf(arenaScene(b, T), rect, clock)!;
    expect(stage.reveal).toEqual({ moves: past[0]!.moves, t0: -500 });
    expect(stage.loser).toBeNull();
    expect(stage.pets.challenger).toEqual({ prefix: "pet.cat_black", seed: "m-lan" });
  });

  it("the other side of the winner lies down; an open challenge has no stage", () => {
    const b = fx.spectatorBattle({
      status: "finished",
      round: null,
      past,
      result: { outcome: "win", winner: "opponent", endedAt: new Date(T - 3000).toISOString() },
    });
    expect(arenaStageOf(arenaScene(b, T), rect, clock)).toMatchObject({
      loser: "challenger",
      reveal: null,
    });
    expect(arenaStageOf(arenaScene(fx.spectatorOpenFixture, T), rect, clock)).toBeNull();
  });
});
