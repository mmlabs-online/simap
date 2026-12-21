import { afterEach, describe, expect, it, vi } from "vitest";
import { snowGateOn, subscribeSnowGate } from "./snow-gate";

describe("snow gate", () => {
  it("on only with data-season-snow=on, a season with a snow look and no reduced motion / forced colours", () => {
    const on = { dataset: { season: "christmas", seasonSnow: "on" } };
    expect(snowGateOn(on, { matches: false })).toBe(true);
    expect(snowGateOn(on, { matches: true })).toBe(false);
    expect(snowGateOn({ dataset: {} }, { matches: false })).toBe(false);
    expect(
      snowGateOn({ dataset: { season: "christmas", seasonSnow: "off" } }, { matches: false }),
    ).toBe(false);
    const tet = { dataset: { season: "tet", seasonSnow: "on" } };
    expect(snowGateOn(tet, { matches: false })).toBe(true);
    expect(snowGateOn(tet, { matches: true })).toBe(false);
    expect(snowGateOn({ dataset: { season: "tet" } }, { matches: false })).toBe(false);
    expect(snowGateOn({ dataset: { seasonSnow: "on" } }, { matches: false })).toBe(false);
  });

  const fakes = () => {
    const l = new Set<() => void>();
    const mq = {
      addEventListener: (_: "change", cb: () => void) => l.add(cb),
      removeEventListener: (_: "change", cb: () => void) => l.delete(cb),
    };
    let disconnected = false;
    let observed: unknown = null;
    let notify: () => void = () => {};
    const observe = (root: unknown, cb: () => void) => {
      observed = root;
      notify = cb;
      return { disconnect: () => (disconnected = true) };
    };
    return { l, mq, observe, state: () => ({ disconnected, observed }), fire: () => notify() };
  };

  it("a media change notifies the subscriber; unsubscribe removes the listener and disconnects the observer", () => {
    const f = fakes();
    let n = 0;
    const off = subscribeSnowGate({ root: {}, mq: f.mq, observe: f.observe }, () => n++);
    [...f.l].forEach((cb) => cb());
    expect(n).toBe(1);
    off();
    expect(f.l.size).toBe(0);
    expect(f.state().disconnected).toBe(true);
  });

  it("observer is created on the root and notifies on change", () => {
    const f = fakes();
    const root = {};
    let n = 0;
    subscribeSnowGate({ root, mq: f.mq, observe: f.observe }, () => n++);
    f.fire();
    expect(f.state().observed).toBe(root);
    expect(n).toBe(1);
  });

  it("default observer watches the root's data-season-snow and data-season attributes, notifies and disconnects", () => {
    const calls: { target: unknown; options: unknown }[] = [];
    let cb: () => void = () => {};
    let disconnected = false;
    class FakeMO {
      constructor(c: () => void) {
        cb = c;
      }
      observe(target: unknown, options: unknown) {
        calls.push({ target, options });
      }
      disconnect() {
        disconnected = true;
      }
    }
    vi.stubGlobal("MutationObserver", FakeMO);
    const f = fakes();
    const root = {};
    let n = 0;
    const off = subscribeSnowGate({ root, mq: f.mq }, () => n++);
    expect(calls).toEqual([
      {
        target: root,
        options: { attributes: true, attributeFilter: ["data-season-snow", "data-season"] },
      },
    ]);
    cb();
    expect(n).toBe(1);
    off();
    expect(disconnected).toBe(true);
  });
});

afterEach(() => vi.unstubAllGlobals());
