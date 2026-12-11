import { describe, expect, it } from "vitest";
import {
  LEGACY_LISTEN_KEY,
  MUSIC_VOLUME_KEY,
  clampVolume,
  listenView,
  loadVolume,
  parseVolume,
  toggledVolume,
  volumeGain,
  volumeIcon,
  writeVolume,
} from "./listen";

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m,
  };
};
const blocked = () => {
  throw new Error("blocked");
};

describe("clampVolume", () => {
  it("rounds, clamps to 0..100; NaN and infinities give 0", () => {
    expect(clampVolume(34.6)).toBe(35);
    expect(clampVolume(-5)).toBe(0);
    expect(clampVolume(140)).toBe(100);
    expect(clampVolume(Number.NaN)).toBe(0);
    expect(clampVolume(Infinity)).toBe(0);
    expect(clampVolume(-Infinity)).toBe(0);
  });
});

describe("parseVolume", () => {
  it("accepts 1 to 3 digits and clamps", () => {
    expect(parseVolume("0")).toBe(0);
    expect(parseVolume("5")).toBe(5);
    expect(parseVolume("100")).toBe(100);
    expect(parseVolume("007")).toBe(7);
    expect(parseVolume("250")).toBe(100);
  });
  it("rejects anything else", () => {
    for (const bad of [null, "", "-5", "5.5", " 5", "1e2", "abc", "1000"]) {
      expect(parseVolume(bad)).toBeNull();
    }
  });
});

describe("loadVolume", () => {
  it("empty storage reads 0 and writes nothing", () => {
    const s = memory();
    expect(loadVolume(() => s)).toBe(0);
    expect(s.m.size).toBe(0);
  });
  it("the new key wins; a bad new key reads 0 even when the old key is 1", () => {
    const s = memory();
    s.m.set(MUSIC_VOLUME_KEY, "35");
    s.m.set(LEGACY_LISTEN_KEY, "1");
    expect(loadVolume(() => s)).toBe(35);
    s.m.set(MUSIC_VOLUME_KEY, "loud");
    expect(loadVolume(() => s)).toBe(0);
  });
  it("an old 1 reads 50, migrates to the new key and removes the old one", () => {
    const s = memory();
    s.m.set(LEGACY_LISTEN_KEY, "1");
    expect(loadVolume(() => s)).toBe(50);
    expect(s.m.get(MUSIC_VOLUME_KEY)).toBe("50");
    expect(s.m.has(LEGACY_LISTEN_KEY)).toBe(false);
    expect(loadVolume(() => s)).toBe(50);
  });
  it("an old key other than 1 reads 0 and writes nothing", () => {
    for (const v of ["0", "true"]) {
      const s = memory();
      s.m.set(LEGACY_LISTEN_KEY, v);
      expect(loadVolume(() => s)).toBe(0);
      expect(s.m.has(MUSIC_VOLUME_KEY)).toBe(false);
    }
  });
  it("blocked storage reads 0; a blocked write during migration still reads 50", () => {
    expect(loadVolume(blocked)).toBe(0);
    expect(loadVolume(() => ({ getItem: blocked, setItem: blocked, removeItem: blocked }))).toBe(0);
    expect(
      loadVolume(() => ({
        getItem: (k: string) => (k === LEGACY_LISTEN_KEY ? "1" : null),
        setItem: blocked,
        removeItem: blocked,
      })),
    ).toBe(50);
  });
});

describe("writeVolume", () => {
  it("writes 0 explicitly, clamps, and swallows a throwing storage", () => {
    const s = memory();
    writeVolume(() => s, 0);
    expect(s.m.get(MUSIC_VOLUME_KEY)).toBe("0");
    writeVolume(() => s, 140);
    expect(s.m.get(MUSIC_VOLUME_KEY)).toBe("100");
    expect(() => writeVolume(blocked, 10)).not.toThrow();
  });
});

describe("volumeGain", () => {
  it("is linear and clamped", () => {
    expect(volumeGain(0)).toBe(0);
    expect(volumeGain(50)).toBe(0.5);
    expect(volumeGain(100)).toBe(1);
    expect(volumeGain(300)).toBe(1);
    expect(volumeGain(-4)).toBe(0);
  });
});

describe("volumeIcon", () => {
  it("off at 0, down below 50, up from 50", () => {
    expect(volumeIcon(0)).toBe("volume_off");
    expect(volumeIcon(5)).toBe("volume_down");
    expect(volumeIcon(45)).toBe("volume_down");
    expect(volumeIcon(50)).toBe("volume_up");
    expect(volumeIcon(100)).toBe("volume_up");
  });
});

describe("toggledVolume", () => {
  it("above 0 mutes; at 0 restores the last level, else 50", () => {
    expect(toggledVolume(40, 35)).toBe(0);
    expect(toggledVolume(0, 35)).toBe(35);
    expect(toggledVolume(0, 0)).toBe(50);
    expect(toggledVolume(0, undefined)).toBe(50);
  });
});

describe("listenView", () => {
  it("off; on without a gesture needs one; on and unlocked is on", () => {
    expect(listenView({ on: false, unlocked: true })).toBe("off");
    expect(listenView({ on: true, unlocked: false })).toBe("needs-gesture");
    expect(listenView({ on: true, unlocked: true })).toBe("on");
  });
});
