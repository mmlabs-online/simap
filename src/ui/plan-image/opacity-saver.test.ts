import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createOpacitySaver } from "./opacity-saver";

const meta = (opacity: number) => ({ width: 1, height: 1, opacity, version: 1 });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup(
  save = vi.fn(async (_r: string, o: number) => ({ ok: true as const, meta: meta(o) })),
) {
  const onSaved = vi.fn();
  const onFailed = vi.fn();
  const saver = createOpacitySaver({ save, onSaved, onFailed });
  return { saver, save, onSaved, onFailed };
}

describe("createOpacitySaver", () => {
  it("one save 400 ms after the last change", async () => {
    const s = setup();
    s.saver.change("r", 10);
    await vi.advanceTimersByTimeAsync(300);
    s.saver.change("r", 20);
    await vi.advanceTimersByTimeAsync(399);
    expect(s.save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(s.save.mock.calls).toEqual([["r", 20]]);
    expect(s.onSaved).toHaveBeenCalledWith(meta(20));
  });
  it("dispose flushes a pending value", async () => {
    const s = setup();
    s.saver.change("r", 70);
    s.saver.dispose();
    expect(s.save).toHaveBeenCalledWith("r", 70);
    await vi.advanceTimersByTimeAsync(1000);
    expect(s.save).toHaveBeenCalledTimes(1);
  });
  it("failure calls onFailed with the last saved value (revert); success calls onSaved with the meta", async () => {
    const save = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, meta: meta(30) })
      .mockResolvedValueOnce({ ok: false, code: "unavailable" });
    const s = setup(save);
    s.saver.seed(40);
    s.saver.change("r", 30);
    await vi.advanceTimersByTimeAsync(400);
    expect(s.onSaved).toHaveBeenCalledWith(meta(30));
    s.saver.change("r", 90);
    await vi.advanceTimersByTimeAsync(400);
    expect(s.onFailed).toHaveBeenCalledWith("unavailable", 30);
  });
  it("a reply for an older value does not override a newer pending change", async () => {
    let release: (v: unknown) => void = () => {};
    const save = vi.fn(
      (_r: string, o: number) =>
        new Promise((res) => {
          release = () => res({ ok: true, meta: meta(o) });
        }),
    ) as never;
    const s = setup(save);
    s.saver.change("r", 10);
    await vi.advanceTimersByTimeAsync(400);
    s.saver.change("r", 50);
    release(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(s.onSaved).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(400);
    expect(s.save).toHaveBeenCalledTimes(2);
  });
});
