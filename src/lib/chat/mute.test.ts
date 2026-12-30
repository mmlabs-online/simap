import { describe, expect, it } from "vitest";
import { secondsLeft } from "./mute";

describe("secondsLeft", () => {
  const end = new Date("2026-12-30T05:00:00.000Z");
  const before = (ms: number) => new Date(end.getTime() - ms);
  it("rounds up, 0 at and after the end", () => {
    expect(secondsLeft(end, before(60_000))).toBe(60);
    expect(secondsLeft(end, before(59_001))).toBe(60);
    expect(secondsLeft(end, before(1))).toBe(1);
    expect(secondsLeft(end, end)).toBe(0);
    expect(secondsLeft(end, before(-5000))).toBe(0);
  });
});
