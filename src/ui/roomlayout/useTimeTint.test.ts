import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { subscribeTimeTint, timeTintSnapshot } from "./useTimeTint";

const at7 = (h: number, m = 0, s = 0) => Date.UTC(2026, 11, 3, h - 7, m, s);

let listeners: Record<string, () => void>;
beforeEach(() => {
  vi.useFakeTimers();
  listeners = {};
  vi.stubGlobal("document", {
    addEventListener: (type: string, fn: () => void) => (listeners[type] = fn),
    removeEventListener: (type: string, fn: () => void) => {
      if (listeners[type] === fn) delete listeners[type];
    },
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useTimeTint", () => {
  it("switches band at the boundary with fake timers", () => {
    vi.setSystemTime(at7(16, 59, 58));
    const onChange = vi.fn();
    const stop = subscribeTimeTint(onChange);
    expect(timeTintSnapshot()).toBe("day");
    vi.advanceTimersByTime(1999);
    expect(onChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(timeTintSnapshot()).toBe("evening");
    // re-armed for the next boundary (20:00)
    vi.advanceTimersByTime(3 * 3_600_000);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(timeTintSnapshot()).toBe("night");
    stop();
    expect(vi.getTimerCount()).toBe(0);
    expect(listeners.visibilitychange).toBeUndefined();
  });

  it("re-reads on visibilitychange", () => {
    vi.setSystemTime(at7(10));
    const onChange = vi.fn();
    const stop = subscribeTimeTint(onChange);
    vi.setSystemTime(at7(21)); // laptop slept; timers did not fire
    listeners.visibilitychange!();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(timeTintSnapshot()).toBe("night");
    expect(vi.getTimerCount()).toBe(1); // re-armed, not doubled
    stop();
  });
});
