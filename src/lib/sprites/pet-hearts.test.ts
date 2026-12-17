import { describe, expect, it, vi } from "vitest";
import {
  HEART_MS,
  createHearts,
  heartSpecs,
  liveBursts,
  startBurst,
  type Bursts,
} from "./pet-hearts";

describe("pet hearts (GAME-042)", () => {
  it("startBurst records the start and bumps n; a second start restarts", () => {
    const a = startBurst(new Map(), "s1", 100);
    expect(a.get("s1")).toEqual({ start: 100, n: 1 });
    const b = startBurst(a, "s1", 900);
    expect(b.get("s1")).toEqual({ start: 900, n: 2 });
    expect(a.get("s1")?.n).toBe(1);
  });

  it("liveBursts drops a burst at HEART_MS and keeps one just before", () => {
    const a = startBurst(new Map(), "s1", 1000);
    expect(liveBursts(a, 1000 + HEART_MS - 1).has("s1")).toBe(true);
    expect(liveBursts(a, 1000 + HEART_MS).has("s1")).toBe(false);
  });

  it("heartSpecs is deterministic per seed and n, three hearts, offsets inside ±8 px", () => {
    const a = heartSpecs("s1", 1);
    expect(a).toHaveLength(3);
    expect(heartSpecs("s1", 1)).toEqual(a);
    for (let n = 1; n < 40; n++)
      for (const h of heartSpecs(`seat${n}`, n)) expect(Math.abs(h.dx)).toBeLessThanOrEqual(8);
  });
});

describe("createHearts (GAME-042)", () => {
  const setup = () => {
    vi.useFakeTimers();
    let last: Bursts = new Map();
    const h = createHearts(
      {
        now: () => Date.now(),
        setTimer: (fn, ms) => setTimeout(fn, ms) as unknown as number,
        clearTimer: (t) => clearTimeout(t),
      },
      (b) => (last = b),
    );
    return { h, bursts: () => last };
  };

  it("a click shows hearts, gone after HEART_MS", () => {
    const { h, bursts } = setup();
    h.click("s1");
    expect(bursts().has("s1")).toBe(true);
    vi.advanceTimersByTime(HEART_MS - 30);
    expect(bursts().has("s1")).toBe(true);
    vi.advanceTimersByTime(30);
    expect(bursts().has("s1")).toBe(false);
    vi.useRealTimers();
  });

  it("a second click restarts and does not stack", () => {
    const { h, bursts } = setup();
    h.click("s1");
    vi.advanceTimersByTime(1000);
    h.click("s1");
    expect(bursts().get("s1")?.n).toBe(2);
    vi.advanceTimersByTime(1000);
    expect(bursts().has("s1")).toBe(true);
    vi.advanceTimersByTime(500);
    expect(bursts().has("s1")).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });

  it("dispose clears the timers, and a click makes no network call", () => {
    const { h } = setup();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    h.click("s1");
    h.click("s2");
    expect(vi.getTimerCount()).toBe(2);
    h.dispose();
    expect(vi.getTimerCount()).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
});
