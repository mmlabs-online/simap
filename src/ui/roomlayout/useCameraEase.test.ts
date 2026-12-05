import { describe, expect, it, vi } from "vitest";
import { EASE_MS } from "@/lib/sprites/ease";
import { createCameraEase, type KeyEvent, type NotchEvent } from "./useCameraEase";

function setup() {
  const frame = {
    scrollLeft: 100,
    scrollTop: 50,
    scrollWidth: 1000,
    scrollHeight: 800,
    clientWidth: 400,
    clientHeight: 300,
  };
  const stage = { style: { transform: "", transformOrigin: "", willChange: "" } };
  let t = 0;
  let cb: (() => void) | null = null;
  let id = 0;
  const caf = vi.fn((_: number) => {
    cb = null;
  });
  const raf = vi.fn((f: () => void) => {
    cb = f;
    return ++id;
  });
  const ease = createCameraEase({
    getFrame: () => frame,
    getStage: () => stage,
    now: () => t,
    raf,
    caf,
  });
  /** Advance the clock by `ms` and run the pending frame. */
  const step = (ms: number) => {
    t += ms;
    const f = cb;
    cb = null;
    f?.();
  };
  const key = (k: string, o: Partial<KeyEvent> = {}): KeyEvent => ({
    key: k,
    target: frame,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    preventDefault: vi.fn(),
    ...o,
  });
  const wheel = (o: Partial<NotchEvent> = {}): NotchEvent => ({
    deltaX: 0,
    deltaY: 100,
    deltaMode: 0,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    preventDefault: vi.fn(),
    ...o,
  });
  const zoom = (from: number, to: number) =>
    ease.zoom({ from, to, before: { left: 0, top: 0 }, after: { left: 0, top: 0 } });
  return { frame, stage, ease, step, raf, caf, key, wheel, zoom, pending: () => cb !== null };
}

describe("createCameraEase zoom", () => {
  it("zoom change starts a transform ease and frames reach scale 1", () => {
    const s = setup();
    s.zoom(1, 1.1);
    expect(s.stage.style.transform).toBe(`scale(${1 / 1.1})`);
    expect(s.stage.style.willChange).toBe("transform");
    s.step(EASE_MS / 2);
    const mid = Number(/scale\((.*)\)/.exec(s.stage.style.transform)?.[1]);
    expect(mid).toBeGreaterThan(1 / 1.1);
    expect(mid).toBeLessThan(1);
    s.step(EASE_MS);
    expect(s.stage.style.transform).toBe("");
    expect(s.pending()).toBe(false);
  });

  it("settles and clears the stage transform", () => {
    const s = setup();
    s.zoom(2, 1.9);
    s.step(EASE_MS + 1);
    expect(s.stage.style).toEqual({ transform: "", transformOrigin: "", willChange: "" });
  });

  it("new zoom mid-ease starts from the current visual zoom", () => {
    const s = setup();
    s.zoom(1, 1.1);
    s.step(EASE_MS / 2);
    const mid = Number(/scale\((.*)\)/.exec(s.stage.style.transform)?.[1]);
    s.zoom(1.1, 1.2);
    // Visual zoom is 1.1 * mid; the new start scale is that over 1.2.
    expect(s.stage.style.transform).toBe(`scale(${(1.1 * mid) / 1.2})`);
    expect(s.raf).toHaveBeenCalledTimes(3);
  });
});

describe("createCameraEase pan", () => {
  it("arrow key eases scroll to target", () => {
    const s = setup();
    const e = s.key("ArrowRight");
    s.ease.key(e);
    expect(e.preventDefault).toHaveBeenCalled();
    s.step(EASE_MS / 2);
    expect(s.frame.scrollLeft).toBeGreaterThan(100);
    expect(s.frame.scrollLeft).toBeLessThan(140);
    expect(Number.isInteger(s.frame.scrollLeft)).toBe(true);
    s.step(EASE_MS);
    expect(s.frame.scrollLeft).toBe(140);
    expect(s.frame.scrollTop).toBe(50);
    expect(s.pending()).toBe(false);
  });

  it("ignores modified keys, other keys and a key that cannot move", () => {
    const s = setup();
    for (const e of [s.key("ArrowRight", { ctrlKey: true }), s.key("x")]) {
      s.ease.key(e);
      expect(e.preventDefault).not.toHaveBeenCalled();
    }
    s.frame.scrollLeft = 0;
    const e = s.key("ArrowLeft");
    s.ease.key(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(s.raf).not.toHaveBeenCalled();
  });

  it("new pan input mid-ease extends the target", () => {
    const s = setup();
    s.ease.key(s.key("ArrowRight"));
    s.step(EASE_MS / 3);
    s.ease.key(s.key("ArrowRight"));
    s.step(EASE_MS * 2);
    expect(s.frame.scrollLeft).toBe(180);
  });

  it("wheel notches accumulate and retarget", () => {
    const s = setup();
    const a = s.wheel();
    s.ease.wheel(a);
    expect(a.preventDefault).toHaveBeenCalled();
    s.step(30);
    s.ease.wheel(s.wheel());
    s.step(EASE_MS * 2);
    expect(s.frame.scrollTop).toBe(250);
  });

  it("leaves fine trackpad deltas, Ctrl/Meta/Alt wheels alone", () => {
    const s = setup();
    for (const e of [
      s.wheel({ deltaY: 3 }),
      s.wheel({ deltaY: 120.5 }),
      s.wheel({ ctrlKey: true }),
      s.wheel({ metaKey: true }),
      s.wheel({ altKey: true }),
    ]) {
      s.ease.wheel(e);
      expect(e.preventDefault).not.toHaveBeenCalled();
    }
    expect(s.raf).not.toHaveBeenCalled();
  });

  it("pointerdown cancels the ease and snaps to target", () => {
    const s = setup();
    s.ease.key(s.key("ArrowRight"));
    s.zoom(1, 1.1);
    s.step(20);
    s.ease.snap();
    expect(s.frame.scrollLeft).toBe(140);
    expect(s.stage.style.transform).toBe("");
    expect(s.caf).toHaveBeenCalled();
    expect(s.pending()).toBe(false);
  });

  it("unmount cancels the frame", () => {
    const s = setup();
    s.ease.key(s.key("ArrowDown"));
    s.ease.snap();
    expect(s.caf).toHaveBeenCalled();
    const left = s.frame.scrollTop;
    s.step(EASE_MS);
    expect(s.frame.scrollTop).toBe(left);
  });
});
