import { describe, expect, it } from "vitest";
import { snowLook } from "@/lib/snow";
import { createSnowLoop } from "./snow-loop";

const setup = (
  look: () => ReturnType<typeof snowLook> = () => snowLook("christmas", "dark"),
  sprite?: () => CanvasImageSource | null,
) => {
  const canvas = { width: 0, height: 0 };
  const calls = { clear: 0, rect: 0, img: 0 };
  const ctx = {
    fillStyle: "",
    globalAlpha: 1,
    clearRect: () => calls.clear++,
    fillRect: () => calls.rect++,
    drawImage: () => calls.img++,
  };
  let next = 1;
  const cbs = new Map<number, (t: number) => void>();
  const cancelled: number[] = [];
  const raf = (cb: (t: number) => void) => {
    const id = next++;
    cbs.set(id, cb);
    return id;
  };
  const caf = (id: number) => {
    cancelled.push(id);
    cbs.delete(id);
  };
  const loop = createSnowLoop({ canvas, ctx, raf, caf, rng: () => 0.5, look, sprite });
  /** Runs the one pending callback at time t; returns whether one was pending. */
  const tick = (t: number) => {
    const e = [...cbs.entries()][0];
    if (!e) return false;
    cbs.delete(e[0]);
    e[1](t);
    return true;
  };
  return { canvas, calls, cbs, cancelled, loop, tick };
};

describe("createSnowLoop", () => {
  it("start sizes the canvas at DPR 1 (CSS px) and requests one frame", () => {
    const s = setup();
    s.loop.start(390, 844, true);
    expect([s.canvas.width, s.canvas.height]).toEqual([390, 844]);
    expect(s.cbs.size).toBe(1);
  });

  it("frames at 0/16/33/50/67/100 ms draw at most 30 times per second (clearRect count)", () => {
    const s = setup();
    s.loop.start(390, 844, true);
    for (const t of [0, 16, 33, 50, 67, 100]) s.tick(t);
    expect(s.calls.clear).toBeLessThanOrEqual(3);
    expect(s.calls.clear).toBeGreaterThan(0);
  });

  it("setVisible(false) cancels the pending frame and requests none while hidden", () => {
    const s = setup();
    s.loop.start(390, 844, true);
    s.loop.setVisible(false);
    expect(s.cancelled).toHaveLength(1);
    expect(s.cbs.size).toBe(0);
    expect(s.tick(50)).toBe(false);
  });

  it("setVisible(true) resumes with one request and no fast-forward (first frame after resume moves nothing)", () => {
    const s = setup();
    s.loop.start(390, 844, true);
    s.tick(0);
    s.tick(40);
    const before = s.calls.clear;
    s.loop.setVisible(false);
    s.loop.setVisible(true);
    s.loop.setVisible(true);
    expect(s.cbs.size).toBe(1);
    s.tick(60_000);
    expect(s.calls.clear).toBe(before);
  });

  it("resize applies on the next frame: canvas width/height and flake count follow; a 1 px change is ignored", () => {
    const s = setup();
    s.loop.start(390, 844, true);
    s.tick(0);
    s.loop.resize(391, 845);
    s.tick(40);
    expect([s.canvas.width, s.canvas.height]).toEqual([390, 844]);
    s.loop.resize(1920, 1080);
    s.tick(80);
    expect([s.canvas.width, s.canvas.height]).toEqual([1920, 1080]);
    s.tick(120);
    expect(s.calls.rect).toBeGreaterThanOrEqual(120);
  });

  it("sprite loaded -> one drawImage per flake and no squares; sprite not loaded yet -> squares", () => {
    const img = {} as CanvasImageSource;
    const s = setup(undefined, () => img);
    s.loop.start(390, 844, true);
    s.tick(0);
    s.tick(40);
    expect(s.calls.img).toBe(22);
    expect(s.calls.rect).toBe(0);
    const n = setup(undefined, () => null);
    n.loop.start(390, 844, true);
    n.tick(0);
    n.tick(40);
    expect(n.calls.img).toBe(0);
    expect(n.calls.rect).toBe(22);
  });

  it("look() null -> clears and draws no flake", () => {
    const s = setup(() => null);
    s.loop.start(390, 844, true);
    s.tick(0);
    s.tick(40);
    expect(s.calls.clear).toBe(1);
    expect(s.calls.rect).toBe(0);
  });

  it("stop: caf called, no frame requested afterwards; a stale callback draws nothing", () => {
    const s = setup();
    s.loop.start(390, 844, true);
    const stale = [...s.cbs.values()][0]!;
    s.loop.stop();
    expect(s.cancelled).toHaveLength(1);
    stale(100);
    expect(s.cbs.size).toBe(0);
    expect(s.calls.clear).toBe(0);
  });
});
