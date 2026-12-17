import { describe, expect, it } from "vitest";
import { checkOpenValues } from "./open-values";

describe("checkOpenValues", () => {
  it("accepts 0, 100, 10000", () => {
    for (const v of [0, 100, 10_000]) expect(checkOpenValues(v)).toBe(v);
  });
  it("rejects bad values with a fixed message that holds no value", () => {
    for (const v of [-1, 10_001, 1.5, Number.NaN, null, "100"]) {
      expect(() => checkOpenValues(v)).toThrow(/^lottery_open_invalid_values$/);
    }
  });
});
