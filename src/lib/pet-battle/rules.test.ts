import { describe, expect, it } from "vitest";
import {
  applyRound,
  BEATS,
  initialStanding,
  isPetMove,
  PET_MOVES,
  roundDamage,
  verdictAfter,
  type PetMove,
  type Standing,
} from "./rules";

type Pair = [PetMove | null, PetMove | null];
const moves = ([challenger, opponent]: Pair) => ({ challenger, opponent });
const play = (...pairs: Pair[]): Standing =>
  pairs.reduce((s, p) => applyRound(s, moves(p)), initialStanding());

describe("moves", () => {
  it.each<[PetMove, PetMove, number, number]>([
    ["attack", "attack", 0, 0],
    ["attack", "guard", 1, 0],
    ["attack", "special", 0, 1],
    ["guard", "attack", 0, 1],
    ["guard", "guard", 0, 0],
    ["guard", "special", 1, 0],
    ["special", "attack", 1, 0],
    ["special", "guard", 0, 1],
    ["special", "special", 0, 0],
  ])("all nine move pairs: %s vs %s", (a, b, challenger, opponent) => {
    expect(roundDamage(moves([a, b]))).toEqual({ challenger, opponent });
  });

  it("matches the BEATS table and the move guard", () => {
    for (const m of PET_MOVES) expect(roundDamage(moves([m, BEATS[m].move])).challenger).toBe(0);
    expect(isPetMove("guard")).toBe(true);
    expect(isPetMove("none")).toBe(false);
    expect(isPetMove(null)).toBe(false);
  });

  it("the third hit leaves 0 HP and wins, whatever the move", () => {
    const s = play(["guard", "attack"], ["guard", "attack"]);
    expect(s.hp).toEqual({ challenger: 3, opponent: 1 });
    const end = applyRound(s, moves(["special", "guard"]));
    expect(end.hp).toEqual({ challenger: 3, opponent: 0 });
    expect(verdictAfter(end, 3)).toEqual({ outcome: "win", winner: "challenger" });
    expect(s.hp.opponent).toBe(1);
  });
});

describe("a missed round", () => {
  it("costs 1 HP when only the other side chose", () => {
    expect(roundDamage(moves(["attack", null]))).toEqual({ challenger: 0, opponent: 1 });
    expect(roundDamage(moves([null, "special"]))).toEqual({ challenger: 1, opponent: 0 });
  });

  it("does nothing to HP when neither chose", () => {
    const s = play([null, null]);
    expect(s.hp).toEqual({ challenger: 3, opponent: 3 });
    expect(s.misses).toEqual({ challenger: 1, opponent: 1 });
  });

  it("is reset by a choice, which is remembered", () => {
    const s = play([null, "attack"], ["guard", null]);
    expect(s.misses).toEqual({ challenger: 0, opponent: 1 });
    expect(s.chose).toEqual({ challenger: true, opponent: true });
    expect(play(["guard", null], [null, null]).chose.challenger).toBe(true);
  });
});

describe("end rules", () => {
  it("0 HP before two misses", () => {
    const s = play(["attack", "guard"], [null, "attack"], [null, "attack"]);
    expect(s.hp.challenger).toBe(0);
    expect(s.misses.challenger).toBe(2);
    expect(verdictAfter(s, 3)).toEqual({ outcome: "win", winner: "opponent" });
  });

  it.each<[string, Pair[]]>([
    ["at the start", []],
    ["after earlier picks", [["attack", "guard"]]],
  ])("both at two misses is void %s", (_, earlier) => {
    const s = play(...earlier, [null, null], [null, null]);
    expect(verdictAfter(s, earlier.length + 2)).toEqual({ outcome: "void", winner: null });
  });

  it("one at two misses who never chose is void", () => {
    const s = play([null, "attack"], [null, "attack"]);
    expect(verdictAfter(s, 2)).toEqual({ outcome: "void", winner: null });
  });

  it("one at two misses who had chosen forfeits", () => {
    const s = play(["attack", "attack"], [null, "attack"], [null, "attack"]);
    expect(verdictAfter(s, 3)).toEqual({ outcome: "forfeit", winner: "opponent" });
  });

  it("a single miss then an empty round counts only the earlier misser", () => {
    const had = play(["attack", "attack"], ["attack", null], [null, null]);
    expect(had.misses).toEqual({ challenger: 1, opponent: 2 });
    expect(verdictAfter(had, 3)).toEqual({ outcome: "forfeit", winner: "challenger" });
    const never = play([null, "attack"], [null, null]);
    expect(verdictAfter(never, 2)).toEqual({ outcome: "void", winner: null });
  });

  it("round 10: higher HP wins, equal HP is a draw, round 9 goes on", () => {
    const ahead = play(["guard", "attack"]);
    expect(verdictAfter(ahead, 9)).toBeNull();
    expect(verdictAfter(ahead, 10)).toEqual({ outcome: "win", winner: "challenger" });
    expect(verdictAfter(play(["guard", "guard"]), 10)).toEqual({ outcome: "draw", winner: null });
  });

  it("two misses reached in round 10 is a forfeit, not a win on HP", () => {
    const s = play(["attack", "attack"], [null, "guard"], [null, "guard"]);
    expect(s.hp).toEqual({ challenger: 1, opponent: 3 });
    expect(verdictAfter(s, 10)).toEqual({ outcome: "forfeit", winner: "opponent" });
  });
});
