import { describe, expect, it } from "vitest";
import { betCap, betRefusal, EMPTY_ROUNDS, emptyRoundsWaitS, MAX_BANK, openRefusal } from "./round";

describe("openRefusal", () => {
  const open = (minBet: number, maxBet: number, bank: number) =>
    openRefusal({ minBet, maxBet, bank });

  it("range and ceiling before the bank size", () => {
    expect(open(0, 10, 20)).toBe("invalid_range");
    expect(open(1, 1, 2)).toBeNull();
    expect(open(10, 9, 100)).toBe("invalid_range");
    expect(open(10, 10, 20)).toBeNull();
    expect(open(1, 10, MAX_BANK)).toBeNull();
    expect(open(1, 10, MAX_BANK + 1)).toBe("invalid_range");
    expect(open(1, 50, 100)).toBeNull();
    expect(open(1, 50, 99)).toBe("bank_too_small");
    expect(open(1, Number.MAX_SAFE_INTEGER, MAX_BANK)).toBe("bank_too_small");
    expect(open(0, 50, 1)).toBe("invalid_range");
  });
});

describe("betCap and betRefusal", () => {
  const terms = (betTotal: number, minBet = 1) => ({ minBet, maxBet: 50, bank: 100, betTotal });

  it("is what 2 x all bets leave of the bank, never above the highest bet", () => {
    expect(betCap(terms(0))).toBe(50);
    expect(betCap(terms(30))).toBe(20);
    expect(betCap(terms(30, 25))).toBe(0);
    expect(betCap(terms(25, 25))).toBe(25);
    expect(betCap(terms(50))).toBe(0);
    expect(betCap({ minBet: 1, maxBet: 50, bank: 101, betTotal: 30 })).toBe(20);
    expect(betCap({ minBet: 1, maxBet: 10, bank: 1000, betTotal: 0 })).toBe(10);
  });

  it("the range first, then the bank", () => {
    expect(betRefusal(terms(0, 10), 9)).toEqual({ code: "bet_out_of_range" });
    expect(betRefusal(terms(30), 51)).toEqual({ code: "bet_out_of_range" });
    expect(betRefusal(terms(30), 0)).toEqual({ code: "bet_out_of_range" });
    expect(betRefusal(terms(30), 21)).toEqual({ code: "bank_limit", cap: 20 });
    expect(betRefusal(terms(30, 25), 25)).toEqual({ code: "bank_limit", cap: 0 });
    expect(betRefusal(terms(30), 20)).toBeNull();
    expect(betRefusal(terms(0), 50)).toBeNull();
  });
});

describe("emptyRoundsWaitS", () => {
  const now = Date.UTC(2026, 11, 29);
  const ago = (...seconds: number[]) => seconds.map((s) => new Date(now - s * 1000));
  const four = [1, 2, 3, 4];

  it("waits for the fifth newest to leave the window", () => {
    expect(EMPTY_ROUNDS.max).toBe(5);
    expect(emptyRoundsWaitS(ago(...four), now)).toBeNull();
    expect(emptyRoundsWaitS(ago(500, ...four), now)).toBe(100);
    // Six, in any order: the fifth newest counts, not the oldest.
    expect(emptyRoundsWaitS(ago(550, 500, ...four), now)).toBe(100);
  });

  it("five rounds opened 60 s apart: the sixth waits 300 s", () => {
    expect(emptyRoundsWaitS(ago(60, 120, 180, 240, 300), now)).toBe(300);
  });

  it("at the window edge", () => {
    const edge = EMPTY_ROUNDS.windowMs / 1000;
    expect(emptyRoundsWaitS(ago(edge, ...four), now)).toBeNull();
    expect(emptyRoundsWaitS(ago(edge - 0.001, ...four), now)).toBe(1);
  });
});
