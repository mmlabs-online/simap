import { describe, expect, it } from "vitest";
import { closesOnFocusOut } from "./emoji-keys";

describe("closesOnFocusOut", () => {
  it("closes only when focus lands on an element outside the box", () => {
    expect(closesOnFocusOut(true, false)).toBe(true);
    expect(closesOnFocusOut(true, true)).toBe(false);
    expect(closesOnFocusOut(false, false)).toBe(false);
  });
});
