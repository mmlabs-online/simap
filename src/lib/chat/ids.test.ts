import { describe, expect, it } from "vitest";
import { compareIds, maxId } from "./ids";

describe("chat ids", () => {
  it("compares by BigInt, incl. different lengths and ids above 2^53", () => {
    expect(compareIds("9", "10")).toBe(-1);
    expect(compareIds("10", "9")).toBe(1);
    expect(compareIds("7", "7")).toBe(0);
    expect(compareIds("9007199254740993", "9007199254740992")).toBe(1);
    expect(compareIds("9223372036854775807", "9223372036854775806")).toBe(1);
  });
  it("maxId treats null as smallest", () => {
    expect(maxId(null, null)).toBeNull();
    expect(maxId(null, "3")).toBe("3");
    expect(maxId("3", null)).toBe("3");
    expect(maxId("9", "10")).toBe("10");
  });
});
