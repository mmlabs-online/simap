import { describe, expect, it } from "vitest";
import { canonicalDigits, canonicalNumber, matchCount } from "./match";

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
});
