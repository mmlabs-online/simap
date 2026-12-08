import { describe, expect, it } from "vitest";
import { createEmoteLimiter, createEmoteStore } from "./emotes";

function setup() {
  let t = 1_000_000;
  const now = () => t;
  return {
    store: createEmoteStore({ now }),
    limiter: createEmoteLimiter({ now }),
    advance: (ms: number) => void (t += ms),
  };
}

describe("emote store", () => {
  it("an entry lives 5 s, then list drops it", () => {
    const { store, advance } = setup();
    store.set("o", "r", "a", "wave");
    advance(4999);
    expect(store.list("o", "r").map((e) => [e.memberId, e.remainingMs])).toEqual([["a", 1]]);
    advance(1);
    expect(store.list("o", "r")).toEqual([]);
  });

  it("a newer emote replaces the member's entry and gets a higher seq", () => {
    const { store } = setup();
    const a = store.set("o", "r", "a", "wave");
    const b = store.set("o", "r", "a", "heart");
    expect(b.seq).toBeGreaterThan(a.seq);
    expect(store.list("o", "r")).toEqual([
      { memberId: "a", emote: "heart", seq: b.seq, remainingMs: 5000 },
    ]);
  });

  it("lists sorted by member id", () => {
    const { store } = setup();
    store.set("o", "r", "b", "wave");
    store.set("o", "r", "a", "coffee");
    expect(store.list("o", "r").map((e) => e.memberId)).toEqual(["a", "b"]);
  });

  it("entries of one org are not listed for another org with the same room id", () => {
    const { store } = setup();
    store.set("o1", "r", "a", "wave");
    expect(store.list("o2", "r")).toEqual([]);
    expect(store.list("o1", "r")).toHaveLength(1);
  });

  it("sweepAll empties expired rooms; size back to 0", () => {
    const { store, advance } = setup();
    store.set("o", "r1", "a", "wave");
    store.set("o", "r2", "a", "wave");
    expect(store.size()).toBe(2);
    advance(5000);
    store.sweepAll();
    expect(store.size()).toBe(0);
  });
});

describe("emote limiter", () => {
  it("records only accepted attempts", () => {
    const { limiter, advance } = setup();
    expect(limiter.check("o", "u").ok).toBe(true);
    advance(1000);
    expect(limiter.check("o", "u").ok).toBe(false);
    advance(1000); // 2 s after the accepted one; the refused attempt did not count
    expect(limiter.check("o", "u").ok).toBe(true);
  });

  it("keys are per org:sub; prune drops idle keys", () => {
    const { limiter, advance } = setup();
    limiter.check("o1", "u");
    expect(limiter.check("o2", "u").ok).toBe(true);
    expect(limiter.check("o1", "v").ok).toBe(true);
    expect(limiter.size()).toBe(3);
    advance(60_000);
    limiter.prune();
    expect(limiter.size()).toBe(0);
  });
});
