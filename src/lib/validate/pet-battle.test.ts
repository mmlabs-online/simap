import { describe, expect, it } from "vitest";
import { validateAcceptBattle, validateBattleMove, validateOpenBattle } from "./pet-battle";

const ID = "22222222-2222-4222-8222-222222222222";
const OPEN = { requestId: ID, roomId: ID, stake: 10 };

describe("pet battle bodies", () => {
  it("open: exact keys, canonical uuids, a whole stake of 1 to 1000", () => {
    expect(validateOpenBattle(OPEN)).toEqual({ ok: true, value: OPEN });
    for (const stake of [1, 1000]) expect(validateOpenBattle({ ...OPEN, stake }).ok).toBe(true);
    for (const body of [
      null,
      [OPEN],
      { requestId: ID, roomId: ID },
      { ...OPEN, extra: 1 },
      { ...OPEN, stake: 0 },
      { ...OPEN, stake: 1001 },
      { ...OPEN, stake: 1.5 },
      { ...OPEN, stake: "10" },
      { ...OPEN, requestId: "x" },
      { ...OPEN, roomId: ID.toUpperCase().replace("2", "A") },
    ]) {
      expect(validateOpenBattle(body), JSON.stringify(body)).toEqual({ ok: false });
    }
  });

  it("accept: the request id only", () => {
    expect(validateAcceptBattle({ requestId: ID })).toEqual({
      ok: true,
      value: { requestId: ID },
    });
    for (const body of [{}, { requestId: "x" }, { requestId: ID, stake: 1 }, ID]) {
      expect(validateAcceptBattle(body)).toEqual({ ok: false });
    }
  });

  it("move: round 1 to 10 and a known move", () => {
    expect(validateBattleMove({ round: 10, move: "special" }).ok).toBe(true);
    for (const body of [
      { round: 0, move: "guard" },
      { round: 11, move: "guard" },
      { round: 1.5, move: "guard" },
      { round: "1", move: "guard" },
      { round: 1, move: "bite" },
      { round: 1 },
      { round: 1, move: "guard", side: "challenger" },
    ]) {
      expect(validateBattleMove(body), JSON.stringify(body)).toEqual({ ok: false });
    }
  });
});
