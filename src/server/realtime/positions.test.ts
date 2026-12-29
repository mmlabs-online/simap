import { describe, expect, it } from "vitest";
import type { WalkGrid } from "@/lib/sprites/walk-path";
import {
  createGridCache,
  createMoveLimiter,
  createPositionStore,
  type PositionEntry,
} from "./positions";

const T0 = Date.parse("2026-12-01T05:00:00.000Z"); // 12:00 UTC+7, work date 2026-12-01
const O1 = "o1";
const O2 = "o2";
const R1 = "r1";
const R2 = "r2";

function setup() {
  let t = T0;
  const store = createPositionStore({ now: () => t });
  return {
    store,
    now: () => t,
    advance: (ms: number) => void (t += ms),
  };
}
const entry = (memberId: string, over: Partial<PositionEntry> = {}): PositionEntry => ({
  memberId,
  x: 1,
  y: 2,
  sit: false,
  workDate: "2026-12-01",
  layoutVersion: 1,
  gridKey: "1|",
  presence: { id: "p", roomId: "r", seatId: "s", checkedInAt: "2026-12-01T01:00:00Z" },
  updatedAt: T0,
  heldSince: T0,
  ...over,
});

describe("position store", () => {
  it("set / get / list / clear", () => {
    const { store } = setup();
    store.set(O1, R1, entry("a"));
    store.set(O1, R1, entry("b", { x: 3 }));
    expect(store.get(O1, R1, "a")?.x).toBe(1);
    expect(store.list(O1, R1).map((e) => e.memberId)).toEqual(["a", "b"]);
    store.clear(O1, R1, "a");
    expect(store.get(O1, R1, "a")).toBeNull();
    expect(store.list(O1, R1)).toHaveLength(1);
    store.clearRoom(O1, R1);
    expect(store.list(O1, R1)).toEqual([]);
    expect(store.size()).toBe(0);
  });

  it("the same room id in two orgs is separate", () => {
    const { store } = setup();
    store.set(O1, R1, entry("a"));
    store.set(O2, R1, entry("a", { x: 9 }));
    expect(store.get(O1, R1, "a")?.x).toBe(1);
    expect(store.get(O2, R1, "a")?.x).toBe(9);
    expect(store.list(O2, R1)).toHaveLength(1);
  });

  it("keeps at most one entry per member: a write in room B removes the one in room A", () => {
    const { store } = setup();
    store.set(O1, R1, entry("a"));
    store.set(O1, R2, entry("a"));
    expect(store.get(O1, R1, "a")).toBeNull();
    expect(store.get(O1, R2, "a")).not.toBeNull();
    expect(store.size()).toBe(1);
  });

  it("drops an entry whose work date is before today", () => {
    const { store } = setup();
    store.set(O1, R1, entry("a", { workDate: "2026-11-30" }));
    expect(store.list(O1, R1)).toEqual([]);
    store.set(O1, R1, entry("b", { workDate: "2026-11-30" }));
    expect(store.get(O1, R1, "b")).toBeNull();
  });

  it("an entry stays alive with no open stream: 61 s and 10 min after the write (BUG-022)", () => {
    const { store, advance } = setup();
    store.set(O1, R1, entry("a"));
    advance(61_000);
    expect(store.get(O1, R1, "a")).not.toBeNull();
    expect(store.list(O1, R1)).toHaveLength(1);
    advance(10 * 60_000);
    expect(store.get(O1, R1, "a")).not.toBeNull();
    expect(store.list(O1, R1)).toHaveLength(1);
  });

  it("sweepAll keeps today's entries at +10 min and drops them on the next work date", () => {
    const { store, advance } = setup();
    store.set(O1, R1, entry("a"));
    store.set(O2, R2, entry("b"));
    advance(10 * 60_000);
    store.sweepAll();
    expect(store.size()).toBe(2);
    advance(24 * 3600_000);
    store.sweepAll();
    expect(store.size()).toBe(0);
    expect(store.list(O1, R1)).toEqual([]);
  });
});

describe("move limiter", () => {
  it("records passed attempts only; a 429 is not recorded and ignores other members", () => {
    let t = T0;
    const l = createMoveLimiter({ now: () => t });
    for (let i = 0; i < 5; i++) expect(l.check(O1, "u").ok).toBe(true);
    const r = l.check(O1, "u");
    expect(r.ok).toBe(false);
    expect(l.check(O1, "other").ok).toBe(true);
    expect(l.check(O2, "u").ok).toBe(true);
    t += 1000; // the five attempts age out; the refused one did not extend the lockout
    expect(l.check(O1, "u").ok).toBe(true);
  });

  it("prune drops idle keys", () => {
    let t = T0;
    const l = createMoveLimiter({ now: () => t });
    l.check(O1, "u");
    t += 10_000;
    l.prune();
    expect(l.size()).toBe(0);
  });
});

describe("grid cache", () => {
  const grid = (w: number) => ({ w }) as unknown as WalkGrid;
  it("is keyed by org and room and replaced on a new key", () => {
    const c = createGridCache();
    c.set(O1, R1, "k1", grid(1));
    expect(c.get(O1, R1, "k1")?.w).toBe(1);
    expect(c.get(O1, R1, "k2")).toBeNull();
    expect(c.get(O2, R1, "k1")).toBeNull();
    c.set(O1, R1, "k2", grid(2));
    expect(c.get(O1, R1, "k2")?.w).toBe(2);
    expect(c.size()).toBe(1);
  });
  it("evicts the oldest past the bound", () => {
    const c = createGridCache(3);
    for (let i = 0; i < 4; i++) c.set(O1, `r${i}`, "k", grid(i));
    expect(c.size()).toBe(3);
    expect(c.get(O1, "r0", "k")).toBeNull();
    expect(c.get(O1, "r3", "k")).not.toBeNull();
  });
});
