import { describe, expect, it } from "vitest";
import { readHoldPref, TUG_HOLD_KEY, writeHoldPref } from "@/lib/tug/hold-pref";

const boom = () => {
  throw new Error("SecurityError");
};

describe("Hold to play preference", () => {
  it("is off until stored, then remembered", () => {
    const map = new Map<string, string>();
    const storage = () => ({
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    });
    expect(readHoldPref(storage)).toBe(false);
    writeHoldPref(storage, true);
    expect(map.get(TUG_HOLD_KEY)).toBe("1");
    expect(readHoldPref(storage)).toBe(true);
    writeHoldPref(storage, false);
    expect(readHoldPref(storage)).toBe(false);
  });

  it("reads as off and never throws without storage or with a full one", () => {
    expect(readHoldPref(boom)).toBe(false);
    expect(readHoldPref(() => ({ getItem: boom }))).toBe(false);
    expect(() => writeHoldPref(boom, true)).not.toThrow();
    expect(() => writeHoldPref(() => ({ setItem: boom }), true)).not.toThrow();
  });
});
