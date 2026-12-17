import { describe, expect, it } from "vitest";
import {
  intervalWording,
  isValidIntervalMinutes,
  joinParts,
  salesCloseHint,
  splitMinutes,
} from "./interval";

describe("isValidIntervalMinutes", () => {
  it("accepts 1 to 1440 whole minutes", () => {
    expect([1, 90, 1440].every(isValidIntervalMinutes)).toBe(true);
    expect([0, 1441, 1.5, -1].some(isValidIntervalMinutes)).toBe(false);
  });
});

describe("joinParts", () => {
  it.each([
    ["0", "0", null],
    ["0", "1", 1],
    ["24", "0", 1440],
    ["24", "1", null],
    ["1", "60", null],
    ["25", "0", null],
    ["", "5", null],
    ["1.5", "0", null],
    ["-1", "5", null],
    ["4", "0", 240],
  ])("%s h %s min -> %s", (h, m, want) => {
    expect(joinParts(h, m)).toBe(want);
  });
});

describe("splitMinutes", () => {
  it.each([
    [240, 4, 0],
    [90, 1, 30],
    [1440, 24, 0],
    [1, 0, 1],
  ])("%s", (n, hours, minutes) => {
    expect(splitMinutes(n)).toEqual({ hours, minutes });
  });
});

describe("intervalWording", () => {
  it.each([
    [1, "every minute"],
    [5, "every 5 minutes"],
    [60, "every hour"],
    [90, "every 90 minutes"],
    [119, "every 119 minutes"],
    [120, "every 2 hours"],
    [121, "every 2 h 1 min"],
    [150, "every 2 h 30 min"],
    [240, "every 4 hours"],
    [1440, "every 24 hours"],
  ])("%s", (n, want) => {
    expect(intervalWording(n)).toBe(want);
  });
});

describe("salesCloseHint", () => {
  it("1 and 9 min: 10 s plus the note", () => {
    for (const m of [1, 9])
      expect(salesCloseHint(m)).toEqual({ closeSeconds: 10, notifyNote: true });
  });
  it("10, 90, 240, 1440 min: 1 min, no note", () => {
    for (const m of [10, 90, 240, 1440])
      expect(salesCloseHint(m)).toEqual({ closeSeconds: 60, notifyNote: false });
  });
});
