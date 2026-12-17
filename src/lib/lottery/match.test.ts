import { describe, expect, it } from "vitest";
import {
  canonicalDigits,
  canonicalNumber,
  digitSetMatches,
  matchCount,
  matchedDigitMask,
} from "./match";

describe("match", () => {
  it("canonicalDigits sorts, keeps leading zeros", () => {
    expect(canonicalDigits(581)).toBe("158");
    expect(canonicalDigits(105)).toBe("015");
    expect(canonicalDigits(0)).toBe("000");
    expect(canonicalDigits(999)).toBe("999");
  });
  it("canonicalNumber is the integer of the sorted digits", () => {
    expect(canonicalNumber(581)).toBe(158);
    expect(canonicalNumber(105)).toBe(15);
    expect(canonicalNumber(0)).toBe(0);
  });
  it("matchCount counts the multiset overlap", () => {
    expect(matchCount(115, 155)).toBe(2);
    expect(matchCount(111, 112)).toBe(2);
    expect(matchCount(158, 581)).toBe(3);
    expect(matchCount(123, 456)).toBe(0);
    expect(matchCount(111, 111)).toBe(3);
    expect(matchCount(112, 111)).toBe(2);
  });
  it("matchCount table: distinct/pair/triple tickets vs distinct/pair/triple draws", () => {
    const table: [number, number, number][] = [
      [115, 155, 2],
      [115, 511, 3],
      [111, 112, 2],
      [111, 122, 1],
      [0, 0, 3],
      [158, 581, 3],
      [158, 501, 2],
      [158, 123, 1],
      [155, 115, 2],
      [222, 111, 0],
    ];
    for (const [a, b, n] of table) expect(matchCount(a, b)).toBe(n);
  });
  it("digitSetMatches: 220 unique ascending sets, leading zeros kept, exactly one 3", () => {
    for (const drawn of [0, 5, 115, 158, 999]) {
      const { sets, matches } = digitSetMatches(drawn);
      expect(sets).toHaveLength(220);
      expect(new Set(sets).size).toBe(220);
      expect(sets).toContain("005");
      sets.forEach((s, i) => {
        expect(s).toBe(canonicalDigits(Number(s)));
        expect(matches[i]).toBe(matchCount(Number(s), drawn));
      });
      expect(matches.filter((m) => m === 3)).toHaveLength(1);
    }
  });
  it("exhaustive 1000 x 1000: 3 matches 5,140 pairs (0.514%), exactly 2 matches 124,470 pairs (12.447%)", () => {
    let three = 0;
    let two = 0;
    for (let a = 0; a < 1000; a++) {
      for (let b = 0; b < 1000; b++) {
        const m = matchCount(a, b);
        if (m === 3) three++;
        else if (m === 2) two++;
      }
    }
    expect(three).toBe(5140);
    expect(two).toBe(124_470);
  });
});

describe("matchedDigitMask", () => {
  it("any_order marks the multiset overlap; exact marks all digits only on equal numbers", () => {
    expect(matchedDigitMask("014", "044", "any_order")).toEqual([true, false, true]);
    expect(matchedDigitMask("440", "044", "any_order")).toEqual([true, true, true]);
    expect(matchedDigitMask("444", "044", "any_order")).toEqual([true, true, false]);
    expect(matchedDigitMask("125", "044", "any_order")).toEqual([false, false, false]);
    expect(matchedDigitMask("044", "044", "exact")).toEqual([true, true, true]);
    expect(matchedDigitMask("440", "044", "exact")).toEqual([false, false, false]);
  });
});
