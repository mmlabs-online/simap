import { describe, expect, it } from "vitest";
import { legacyHoursFor } from "./settings";

describe("legacyHoursFor", () => {
  it("is the hours value only for an old allowed interval", () => {
    expect(legacyHoursFor(60)).toBe(1);
    expect(legacyHoursFor(360)).toBe(6);
    expect(legacyHoursFor(1440)).toBe(24);
    expect(legacyHoursFor(90)).toBeNull();
    expect(legacyHoursFor(300)).toBeNull();
  });
});
