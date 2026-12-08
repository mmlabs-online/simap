import { describe, expect, it } from "vitest";
import { MUSIC_LISTEN_KEY, listenView, readListening, writeListening } from "./listen";

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m,
  };
};

describe("readListening", () => {
  it("missing key is off, 1 is on, a throwing getter is off", () => {
    const s = memory();
    expect(readListening(() => s)).toBe(false);
    s.m.set(MUSIC_LISTEN_KEY, "1");
    expect(readListening(() => s)).toBe(true);
    expect(
      readListening(() => {
        throw new Error("blocked");
      }),
    ).toBe(false);
  });
});

describe("writeListening", () => {
  it("on sets 1, off removes the key, a throwing setter is swallowed", () => {
    const s = memory();
    writeListening(() => s, true);
    expect(s.m.get(MUSIC_LISTEN_KEY)).toBe("1");
    writeListening(() => s, false);
    expect(s.m.has(MUSIC_LISTEN_KEY)).toBe(false);
    expect(() =>
      writeListening(() => {
        throw new Error("blocked");
      }, true),
    ).not.toThrow();
  });
});

describe("listenView", () => {
  it("off; on without a gesture needs one; on and unlocked is on", () => {
    expect(listenView({ on: false, unlocked: true })).toBe("off");
    expect(listenView({ on: true, unlocked: false })).toBe("needs-gesture");
    expect(listenView({ on: true, unlocked: true })).toBe("on");
  });
});
