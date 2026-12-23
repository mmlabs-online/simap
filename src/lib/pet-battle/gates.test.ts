import { describe, expect, it } from "vitest";
import { finishedMoveReply, openWaitS, payoutRows, stakeRefusal } from "./gates";
import { firstRound } from "./match";

const ok = { stake: 10, maxStake: 20, used: 0, dailyCap: 50, balance: 100 };

describe("stakeRefusal", () => {
  it("order and boundaries", () => {
    expect(stakeRefusal(ok)).toBeNull();
    expect(stakeRefusal({ ...ok, stake: 20 })).toBeNull();
    expect(stakeRefusal({ ...ok, used: 40 })).toBeNull();
    expect(stakeRefusal({ ...ok, balance: 10 })).toBeNull();
    expect(stakeRefusal({ ...ok, stake: 21, used: 50, balance: 0 })).toEqual({
      code: "stake_limit",
      cap: 20,
    });
    expect(stakeRefusal({ ...ok, used: 41, balance: 0 })).toEqual({
      code: "daily_stake_limit",
      remaining: 9,
    });
    expect(stakeRefusal({ ...ok, used: 80 })).toEqual({ code: "daily_stake_limit", remaining: 0 });
    expect(stakeRefusal({ ...ok, balance: 9 })).toEqual({ code: "not_enough_points" });
    expect(stakeRefusal({ ...ok, balance: -5 })).toEqual({ code: "not_enough_points" });
  });
});

describe("payoutRows", () => {
  it.each([
    ["win", "opponent"],
    ["forfeit", "challenger"],
    ["draw", null],
    ["void", null],
  ] as const)("with the two stakes sums to 0: %s", (outcome, winner) => {
    const rows = payoutRows(7, outcome, winner);
    expect(rows.reduce((s, r) => s + r.amount, 0) - 2 * 7).toBe(0);
    expect(rows).toEqual(
      winner
        ? [{ side: winner, source: "battle_payout", amount: 14 }]
        : [
            { side: "challenger", source: "battle_refund", amount: 7 },
            { side: "opponent", source: "battle_refund", amount: 7 },
          ],
    );
  });
});

describe("finishedMoveReply", () => {
  it("same, different, none", () => {
    const round = firstRound(0);
    round.moves.challenger = "guard";
    expect(finishedMoveReply([round], "challenger", 1, "guard")).toBe("replay");
    expect(finishedMoveReply([round], "challenger", 1, "attack")).toBe("already_picked");
    expect(finishedMoveReply([round], "opponent", 1, "guard")).toBe("round_closed");
    expect(finishedMoveReply([round], "challenger", 2, "guard")).toBe("round_closed");
  });
});

describe("openWaitS", () => {
  const now = new Date("2026-12-23T03:00:00Z");
  const ago = (...ms: number[]) => ms.map((x) => new Date(now.getTime() - x));
  /** Ten openings, 20 s apart, the newest `newestMs` old and the tenth newest `tenthMs` old. */
  const ten = (newestMs: number, tenthMs: number) =>
    ago(newestMs, ...Array.from({ length: 8 }, (_, i) => newestMs + (i + 1) * 20_000), tenthMs);

  it("3 seconds between openings", () => {
    expect(openWaitS([], now)).toBeNull();
    expect(openWaitS(ago(0), now)).toBe(3);
    expect(openWaitS(ago(2_999), now)).toBe(1);
    expect(openWaitS(ago(3_000), now)).toBeNull();
  });

  it("10 in 10 minutes, counted from the tenth newest", () => {
    expect(openWaitS(ten(30_000, 540_000).slice(0, 9), now)).toBeNull();
    expect(openWaitS(ten(30_000, 540_000), now)).toBe(60);
    expect(openWaitS(ten(30_000, 599_999), now)).toBe(1);
    expect(openWaitS(ten(30_000, 600_000), now)).toBeNull();
  });

  it("both limits: the longer wait", () => {
    expect(openWaitS(ten(1_000, 540_000), now)).toBe(60);
    expect(openWaitS(ten(1_000, 599_500), now)).toBe(2);
  });

  it("takes more than ten rows in any order", () => {
    const rows = [...ten(30_000, 540_000), ...ago(590_000, 700_000)];
    expect(openWaitS([...rows].reverse(), now)).toBe(60);
    expect(openWaitS(rows, now)).toBe(60);
  });
});
