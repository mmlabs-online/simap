import { describe, expect, it, vi } from "vitest";
import { LEGACY_LISTEN_KEY, MUSIC_VOLUME_KEY } from "@/lib/music/listen";
import { finalGain } from "@/lib/music/falloff";
import { volumeGain } from "@/lib/music/listen";
import { changeVolume, createListenStore, gainFor, onFirstGesture } from "./useMusicListening";

describe("gainFor", () => {
  const rect = { x: 10, y: 10, w: 1, d: 1 };
  it("lounge source gives 1 for a viewer with no character, far, and unknown", () => {
    const base = { source: "lounge", roomId: "r", rect };
    expect(gainFor({ ...base, steer: false, report: null })).toBe(1);
    expect(gainFor({ ...base, steer: true, report: { roomId: "r", tile: { x: 0, y: 0 } } })).toBe(
      1,
    );
    expect(gainFor({ ...base, steer: true, report: null })).toBe(1);
  });
  it("jukebox: not steering 0.3; steering before a report 0; 7 tiles away 0.5; another room's report 0", () => {
    const base = { source: "jukebox", roomId: "r", rect };
    expect(gainFor({ ...base, steer: false, report: null })).toBe(0.3);
    expect(gainFor({ ...base, steer: true, report: null })).toBe(0);
    expect(gainFor({ ...base, steer: true, report: { roomId: "r", tile: { x: 17, y: 10 } } })).toBe(
      0.5,
    );
    expect(gainFor({ ...base, steer: true, report: { roomId: "q", tile: { x: 10, y: 10 } } })).toBe(
      0,
    );
  });
});

const storage = () => {
  const m = new Map<string, string>();
  return {
    m,
    s: {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    } as unknown as Storage,
  };
};

describe("createListenStore", () => {
  it("first visit is 0 and writes nothing", () => {
    const { m, s } = storage();
    expect(createListenStore(() => s).get()).toBe(0);
    expect(m.size).toBe(0);
  });
  it("set writes the number, notifies and survives a reload", () => {
    const { m, s } = storage();
    const store = createListenStore(() => s);
    const seen = vi.fn();
    store.subscribe(seen);
    store.set(35);
    expect(m.get(MUSIC_VOLUME_KEY)).toBe("35");
    expect(seen).toHaveBeenCalledTimes(1);
    expect(createListenStore(() => s).get()).toBe(35);
    store.set(0);
    expect(m.get(MUSIC_VOLUME_KEY)).toBe("0");
  });
  it("an old 1 migrates to 50 on the first get", () => {
    const { m, s } = storage();
    m.set(LEGACY_LISTEN_KEY, "1");
    expect(createListenStore(() => s).get()).toBe(50);
    expect(m.get(MUSIC_VOLUME_KEY)).toBe("50");
  });
});

describe("gainFor with a volume", () => {
  it("a lounge at 40 is 0.4; a jukebox 7 tiles away at 50 is 0.25", () => {
    const base = { steer: true, roomId: "r", rect: { x: 10, y: 10, w: 1, d: 1 } };
    const lounge = gainFor({ ...base, source: "lounge", report: null });
    expect(finalGain(volumeGain(40), lounge)).toBeCloseTo(0.4);
    const juke = gainFor({
      ...base,
      source: "jukebox",
      report: { roomId: "r", tile: { x: 17, y: 10 } },
    });
    expect(finalGain(volumeGain(50), juke)).toBeCloseTo(0.25);
  });
});

describe("changeVolume", () => {
  const mk = (prev: number, next: number, waiting = false) => {
    const calls: string[] = [];
    const i = {
      prev,
      next,
      waiting,
      store: { set: (v: number) => void calls.push(`store:${v}`) },
      player: {
        setGain: (g: number) => void calls.push(`gain:${g}`),
        setListening: (v: boolean) => void calls.push(`listen:${v}`),
        unlock: () => void calls.push("unlock"),
      },
      gainAt: (v: number) => v / 100,
      onUnlocked: () => void calls.push("unlocked"),
    };
    return { calls, i };
  };
  it("0 to 30 sets gain first, then listens and unlocks", () => {
    const t = mk(0, 30);
    changeVolume(t.i);
    expect(t.calls).toEqual(["store:30", "gain:0.3", "listen:true", "unlock", "unlocked"]);
  });
  it("40 to 0 stores 0 and stops listening without unlocking", () => {
    const t = mk(40, 0);
    changeVolume(t.i);
    expect(t.calls).toEqual(["store:0", "gain:0", "listen:false"]);
  });
  it("40 to 60 while not waiting only stores and sets the gain", () => {
    const t = mk(40, 60);
    changeVolume(t.i);
    expect(t.calls).toEqual(["store:60", "gain:0.6"]);
  });
  it("40 to 60 while waiting also unlocks, with no setListening", () => {
    const t = mk(40, 60, true);
    changeVolume(t.i);
    expect(t.calls).toEqual(["store:60", "gain:0.6", "unlock", "unlocked"]);
  });
  it("works before a player exists", () => {
    const t = mk(0, 30);
    expect(() => changeVolume({ ...t.i, player: null })).not.toThrow();
  });
});

describe("onFirstGesture", () => {
  const fakeDoc = () => {
    const ls = new Map<string, () => void>();
    return {
      ls,
      doc: {
        addEventListener: (t: string, f: () => void) => void ls.set(t, f),
        removeEventListener: (t: string) => void ls.delete(t),
      } as unknown as Document,
    };
  };
  it("the first pointerup or keydown fires once and removes both listeners", () => {
    const { ls, doc } = fakeDoc();
    const fn = vi.fn();
    onFirstGesture(doc, fn);
    expect([...ls.keys()].sort()).toEqual(["keydown", "pointerup"]);
    ls.get("keydown")!();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(ls.size).toBe(0);
  });
  it("an event from inside the toggle button does not fire; any other target does", () => {
    const { ls, doc } = fakeDoc();
    const fn = vi.fn();
    onFirstGesture(doc, fn);
    const h = ls.get("pointerup") as unknown as (e: unknown) => void;
    h({ target: { closest: (s: string) => (s === "[data-music-toggle]" ? {} : null) } });
    expect(fn).not.toHaveBeenCalled();
    expect(ls.size).toBe(2);
    h({ target: { closest: () => null } });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(ls.size).toBe(0);
  });
  it("the returned stop removes the listeners without firing", () => {
    const { ls, doc } = fakeDoc();
    const fn = vi.fn();
    onFirstGesture(doc, fn)();
    expect(ls.size).toBe(0);
    expect(fn).not.toHaveBeenCalled();
  });
});
