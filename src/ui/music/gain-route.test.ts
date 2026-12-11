import { describe, expect, it, vi } from "vitest";
import { createGainRoute, type ContextLike } from "./gain-route";

function fakeContext(
  state = "suspended",
  resumeResult: () => Promise<void> = () => Promise.resolve(),
) {
  const setTarget = vi.fn();
  const node = {
    gain: { value: -1, setTargetAtTime: setTarget },
    connect: vi.fn(),
    disconnect: vi.fn(),
  };
  const sourceConnect = vi.fn();
  const ctx = {
    state,
    currentTime: 4.5,
    destination: { dest: true },
    resume: vi.fn(() => resumeResult()),
    createGain: vi.fn(() => node),
    createMediaElementSource: vi.fn(() => ({ connect: sourceConnect })),
    close: vi.fn(),
  };
  return {
    ctx: ctx as unknown as ContextLike & { close: () => void },
    raw: ctx,
    node,
    setTarget,
    sourceConnect,
  };
}

function fakeEl() {
  const writes: number[] = [];
  let v = 1;
  const el = {
    get volume() {
      return v;
    },
    set volume(x: number) {
      v = x;
      writes.push(x);
    },
  };
  return { el: el as unknown as HTMLAudioElement, writes };
}

describe("createGainRoute", () => {
  it("routes element -> gain -> destination once and never writes element volume while routed", () => {
    const f = fakeContext();
    const { el, writes } = fakeEl();
    const r = createGainRoute(el, () => f.ctx);
    r.resume();
    writes.length = 0;
    for (let i = 0; i < 5; i++) {
      r.setGain(i / 10);
      r.ensureRunning();
      r.resume();
    }
    expect(f.raw.createMediaElementSource).toHaveBeenCalledTimes(1);
    expect(f.raw.createGain).toHaveBeenCalledTimes(1);
    expect(f.sourceConnect).toHaveBeenCalledWith(f.node);
    expect(f.node.connect).toHaveBeenCalledWith(f.raw.destination);
    expect(writes).toEqual([]);
  });

  it("every gain change is a setTargetAtTime with tau 0.15 at ctx.currentTime; the first value is set before routing", () => {
    const f = fakeContext("running");
    const { el } = fakeEl();
    const r = createGainRoute(el, () => f.ctx);
    r.setGain(0.4);
    // setGain before any route and a running context: the node is created with the stored gain.
    expect(f.node.gain.value).toBe(0.4);
    r.setGain(0.7);
    expect(f.setTarget).toHaveBeenLastCalledWith(0.7, 4.5, 0.15);
    expect(f.setTarget).toHaveBeenCalledTimes(2);
  });

  it("resume() in the gesture builds the graph and resumes the shared context synchronously; a rejected resume is swallowed", async () => {
    const f = fakeContext("suspended", () => Promise.reject(new Error("no")));
    const { el } = fakeEl();
    const r = createGainRoute(el, () => f.ctx);
    r.resume();
    expect(f.raw.resume).toHaveBeenCalledTimes(1);
    expect(f.raw.createMediaElementSource).toHaveBeenCalledTimes(1);
    await Promise.resolve();
  });

  it("without a running context and before any resume(), setGain writes el.volume and builds no graph", () => {
    const f = fakeContext("suspended");
    const { el, writes } = fakeEl();
    const r = createGainRoute(el, (create) => (create ? null : f.ctx));
    r.setGain(0.3);
    expect(writes).toEqual([0.3]);
    expect(f.raw.createMediaElementSource).not.toHaveBeenCalled();
  });

  it("a running shared context builds the graph for a new element without a gesture (room switch)", () => {
    const f = fakeContext("running");
    const { el, writes } = fakeEl();
    const r = createGainRoute(el, (create) => (create ? null : f.ctx));
    r.ensureRunning();
    expect(f.raw.createMediaElementSource).toHaveBeenCalledTimes(1);
    r.setGain(0.2);
    expect(f.setTarget).toHaveBeenCalledWith(0.2, 4.5, 0.15);
    expect(writes).toEqual([1]);
  });

  it("createMediaElementSource throwing, or no context, falls back to el.volume and never throws", () => {
    const f = fakeContext("running");
    f.raw.createMediaElementSource.mockImplementation(() => {
      throw new Error("boom");
    });
    const a = fakeEl();
    const r = createGainRoute(a.el, () => f.ctx);
    expect(() => {
      r.resume();
      r.setGain(0.6);
    }).not.toThrow();
    expect(a.writes.at(-1)).toBe(0.6);
    const b = fakeEl();
    const r2 = createGainRoute(b.el, () => null);
    expect(() => {
      r2.resume();
      r2.setGain(0.5);
    }).not.toThrow();
    expect(b.writes).toEqual([0.5]);
  });

  it("detach() disconnects the gain node and never closes the shared context", () => {
    const f = fakeContext("running");
    const { el } = fakeEl();
    const r = createGainRoute(el, () => f.ctx);
    r.resume();
    r.detach();
    expect(f.node.disconnect).toHaveBeenCalledTimes(1);
    expect(f.raw.close).not.toHaveBeenCalled();
  });
});
