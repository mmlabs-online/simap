import { describe, expect, it } from "vitest";
import { validatePlayResult, validateStartPlay } from "./tug";

const ID = "22222222-2222-4222-8222-222222222222";
const START = { requestId: ID, roomId: ID, x: 5, y: 0, opponent: "cat", rulesVersion: 1 };

describe("validateStartPlay", () => {
  it("takes exactly these keys", () => {
    expect(validateStartPlay(START)).toEqual({ ok: true, value: START });
    expect(validateStartPlay({ ...START, seed: 1 })).toEqual({ ok: false });
    const { x: _x, ...less } = START;
    expect(validateStartPlay(less)).toEqual({ ok: false });
    for (const bad of [null, [], "x", 1]) expect(validateStartPlay(bad)).toEqual({ ok: false });
  });

  it("refuses bad ids, an unknown opponent and tiles that are negative or not whole", () => {
    for (const bad of [
      { requestId: "x" },
      { roomId: ID.toUpperCase().replace(/2/g, "A") },
      { opponent: "lion" },
      { opponent: 1 },
      { x: -1 },
      { y: 1.5 },
      { x: "5" },
      { rulesVersion: "1" },
    ]) {
      expect(validateStartPlay({ ...START, ...bad }), JSON.stringify(bad)).toEqual({ ok: false });
    }
  });
});

describe("validatePlayResult", () => {
  it("needs a boolean hold and an array; the array's content passes on to the replay", () => {
    for (const input of [[], [1, 2], ["a", -1, 9999]]) {
      expect(validatePlayResult({ hold: false, input })).toEqual({
        ok: true,
        value: { hold: false, input },
      });
    }
    for (const bad of [
      { hold: 1, input: [] },
      { hold: true, input: "1,2" },
      { hold: true },
      { hold: true, input: [], status: "won" },
    ]) {
      expect(validatePlayResult(bad), JSON.stringify(bad)).toEqual({ ok: false });
    }
  });
});
