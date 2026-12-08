import { describe, expect, it, vi } from "vitest";
import { MUSIC_LISTEN_KEY, type ListenView } from "@/lib/music/listen";
import { createListenStore, gainFor, onFirstGesture, toggleListening } from "./useMusicListening";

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
  it("first visit is off and touches no write", () => {
    const { m, s } = storage();
    expect(createListenStore(() => s).get()).toBe(false);
    expect(m.size).toBe(0);
  });
  it("set writes storage, notifies and survives a reload", () => {
    const { m, s } = storage();
    const store = createListenStore(() => s);
    const seen = vi.fn();
    store.subscribe(seen);
    store.set(true);
    expect(m.get(MUSIC_LISTEN_KEY)).toBe("1");
    expect(seen).toHaveBeenCalledTimes(1);
    expect(createListenStore(() => s).get()).toBe(true);
    store.set(false);
    expect(m.has(MUSIC_LISTEN_KEY)).toBe(false);
  });
});

describe("toggleListening", () => {
  const mk = (on: boolean) => {
    const calls: string[] = [];
    return {
      calls,
      i: {
        on,
        view: (on ? "on" : "off") as ListenView,
        store: { set: (v: boolean) => void calls.push(`store:${v}`) },
        player: {
          setListening: (v: boolean) => void calls.push(`listen:${v}`),
          unlock: () => void calls.push("unlock"),
        },
        onUnlocked: () => void calls.push("unlocked"),
      },
    };
  };
  it("turning on stores, listens and unlocks synchronously", () => {
    const t = mk(false);
    toggleListening(t.i);
    expect(t.calls).toEqual(["store:true", "listen:true", "unlock", "unlocked"]);
  });
  it("turning off stores and stops listening, without unlocking", () => {
    const t = mk(true);
    toggleListening(t.i);
    expect(t.calls).toEqual(["store:false", "listen:false"]);
  });
  it("needs-gesture: a click unlocks and keeps listening on, without storing", () => {
    const t = mk(true);
    toggleListening({ ...t.i, view: "needs-gesture" });
    expect(t.calls).toEqual(["unlock", "unlocked"]);
  });
  it("works before a player exists", () => {
    const t = mk(false);
    expect(() => toggleListening({ ...t.i, player: null })).not.toThrow();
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
  it("the first pointerdown or keydown fires once and removes both listeners", () => {
    const { ls, doc } = fakeDoc();
    const fn = vi.fn();
    onFirstGesture(doc, fn);
    expect([...ls.keys()].sort()).toEqual(["keydown", "pointerdown"]);
    ls.get("keydown")!();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(ls.size).toBe(0);
  });
  it("an event from inside the toggle button does not fire; any other target does", () => {
    const { ls, doc } = fakeDoc();
    const fn = vi.fn();
    onFirstGesture(doc, fn);
    const h = ls.get("pointerdown") as unknown as (e: unknown) => void;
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
