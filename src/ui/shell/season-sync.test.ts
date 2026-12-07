import { describe, expect, it } from "vitest";
import {
  SEASON_LAST_ORG_KEY,
  SEASON_RECHECK_MS,
  effectsCacheKey,
  seasonCacheKey,
  type SeasonState,
} from "@/lib/season";
import { SEASON_PUBLISH_EVENT } from "./publishSeason";
import { createSeasonSync } from "./season-sync";

const ORG = "0a1b2c3d-1111-4222-8333-444455556666";
const CH_ALL: SeasonState = { season: "christmas", effects: ["snowfall", "season-cursor"] };
const NONE: SeasonState = { season: null, effects: [] };
const ORG2 = "ffffffff-1111-4222-8333-444455556666";

function target() {
  const l = new Map<string, Set<(e: never) => void>>();
  return {
    l,
    addEventListener: (t: string, f: (e: never) => void) => {
      if (!l.has(t)) l.set(t, new Set());
      l.get(t)!.add(f);
    },
    removeEventListener: (t: string, f: (e: never) => void) => void l.get(t)?.delete(f),
    fire: (t: string, e: unknown = {}) => l.get(t)?.forEach((f) => f(e as never)),
    count: () => [...l.values()].reduce((n, s) => n + s.size, 0),
  };
}

function setup(answer: () => Promise<SeasonState | undefined> = async () => CH_ALL) {
  const map = new Map<string, string>();
  const storage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
  const root = { dataset: {} as Record<string, string | undefined> };
  const win = target();
  const doc = Object.assign(target(), { visibilityState: "visible" });
  const clock = { t: 1_000_000 };
  const signals: AbortSignal[] = [];
  const sync = createSeasonSync({
    orgId: ORG,
    storage,
    root,
    win,
    doc,
    now: () => clock.t,
    fetchSetting: (signal) => (signals.push(signal), answer()),
  });
  sync.start();
  const returnAfter = async (ms: number) => {
    clock.t += ms;
    doc.fire("visibilitychange");
    await Promise.resolve();
    await Promise.resolve();
  };
  return { map, storage, root, win, doc, clock, signals, sync, returnAfter };
}

describe("createSeasonSync", () => {
  it("storage event for the tab's org applies the season to the root", () => {
    const s = setup();
    s.win.fire("storage", {
      key: seasonCacheKey(ORG),
      newValue: "christmas",
      storageArea: s.storage,
    });
    expect(s.root.dataset.season).toBe("christmas");
    s.win.fire("storage", { key: seasonCacheKey(ORG), newValue: null, storageArea: s.storage });
    expect("season" in s.root.dataset).toBe(false);
  });

  it("effects-key storage event applies the effects with the cached season", () => {
    const s = setup();
    s.map.set(seasonCacheKey(ORG), "christmas");
    s.win.fire("storage", {
      key: effectsCacheKey(ORG),
      newValue: "snowfall",
      storageArea: s.storage,
    });
    expect(s.root.dataset.season).toBe("christmas");
    expect(s.root.dataset.seasonSnow).toBe("on");
    expect("seasonCursor" in s.root.dataset).toBe(false);
    s.map.delete(seasonCacheKey(ORG));
    s.win.fire("storage", {
      key: effectsCacheKey(ORG),
      newValue: "snowfall",
      storageArea: s.storage,
    });
    expect(s.root.dataset).toEqual({});
  });

  it("season-key storage event removing the season removes the effect attributes", () => {
    const s = setup();
    s.map.set(effectsCacheKey(ORG), "snowfall,season-cursor");
    const ev = (newValue: string | null) => ({
      key: seasonCacheKey(ORG),
      newValue,
      storageArea: s.storage,
    });
    s.win.fire("storage", ev("christmas"));
    expect(s.root.dataset.seasonCursor).toBe("on");
    s.win.fire("storage", ev(null));
    expect(s.root.dataset).toEqual({});
  });

  it("ignores another org's key, the .last pointer and non-local storage events", () => {
    const s = setup();
    const ev = (key: string, area: unknown = s.storage) => ({
      key,
      newValue: "christmas",
      storageArea: area,
    });
    s.win.fire("storage", ev(seasonCacheKey(ORG2)));
    s.win.fire("storage", ev(SEASON_LAST_ORG_KEY));
    s.win.fire("storage", ev(seasonCacheKey(ORG), {}));
    expect(s.root.dataset.season).toBeUndefined();
  });

  it("visible re-read commits season and effects (cache + attributes); within 5 min or hidden does nothing", async () => {
    const s = setup();
    await s.returnAfter(SEASON_RECHECK_MS - 1);
    expect(s.signals.length).toBe(0);
    s.doc.visibilityState = "hidden";
    await s.returnAfter(10);
    expect(s.signals.length).toBe(0);
    s.doc.visibilityState = "visible";
    await s.returnAfter(0);
    expect(s.signals.length).toBe(1);
    expect(s.root.dataset.season).toBe("christmas");
    expect(s.map.get(seasonCacheKey(ORG))).toBe("christmas");
    expect(s.map.get(effectsCacheKey(ORG))).toBe("snowfall,season-cursor");
    expect(s.root.dataset.seasonSnow).toBe("on");
    expect(s.root.dataset.seasonCursor).toBe("on");
    expect(s.map.has(SEASON_LAST_ORG_KEY)).toBe(false);
    await s.returnAfter(1000);
    expect(s.signals.length).toBe(1);
  });

  it("an answer of null turns the season off", async () => {
    const s = setup(async () => NONE);
    s.root.dataset.season = "christmas";
    await s.returnAfter(SEASON_RECHECK_MS);
    expect("season" in s.root.dataset).toBe(false);
  });

  it("fetch error or unreadable body keeps the current season, no retry", async () => {
    for (const answer of [async () => undefined, async () => Promise.reject(new Error("x"))]) {
      const s = setup(answer);
      s.root.dataset.season = "christmas";
      await s.returnAfter(SEASON_RECHECK_MS);
      expect(s.root.dataset.season).toBe("christmas");
      expect(s.signals.length).toBe(1);
      await s.returnAfter(10);
      expect(s.signals.length).toBe(1);
    }
  });

  it("stop() removes listeners and aborts; a late answer after stop is dropped", async () => {
    let resolve!: (v: SeasonState) => void;
    const s = setup(() => new Promise((r) => (resolve = r)));
    await s.returnAfter(SEASON_RECHECK_MS);
    s.sync.stop();
    expect(s.signals[0].aborted).toBe(true);
    expect(s.win.count() + s.doc.count()).toBe(0);
    resolve(CH_ALL);
    await Promise.resolve();
    await Promise.resolve();
    expect(s.root.dataset.season).toBeUndefined();
  });

  it("a publish event for the tab's org aborts an in-flight re-check and resets the throttle; another org's is ignored", async () => {
    let resolve!: (v: SeasonState) => void;
    const s = setup(() => new Promise((r) => (resolve = r)));
    await s.returnAfter(SEASON_RECHECK_MS);
    s.win.fire(SEASON_PUBLISH_EVENT, { detail: { orgId: ORG2, season: null } });
    expect(s.signals[0].aborted).toBe(false);
    s.win.fire(SEASON_PUBLISH_EVENT, { detail: { orgId: ORG, season: null } });
    expect(s.signals[0].aborted).toBe(true);
    resolve(CH_ALL);
    await Promise.resolve();
    await Promise.resolve();
    expect(s.root.dataset.season).toBeUndefined();
    await s.returnAfter(1000);
    expect(s.signals.length).toBe(1);
  });
});
