import { describe, expect, it, vi } from "vitest";
import type { Zoom } from "@/lib/sprites/layout";
import { zoomLevels } from "@/lib/sprites/zoom";
import { createWheelHandler, type WheelAnchor, type WheelLike } from "./useWheelZoom";

const frame = {
  scrollLeft: 100,
  scrollTop: 50,
  clientLeft: 1,
  clientTop: 1,
  getBoundingClientRect: () => ({ left: 10, top: 20 }),
};

function setup(over: { zoom?: Zoom; canStep?: () => boolean; allowed?: Zoom[] } = {}) {
  const onZoom = vi.fn();
  const anchors: WheelAnchor[] = [];
  let t = 0;
  const handler = createWheelHandler(
    () => ({
      zoom: over.zoom ?? 2,
      allowed: over.allowed ?? [1, 2, 3, 4],
      onZoom,
      canStep: over.canStep,
    }),
    () => frame,
    (a) => anchors.push(a),
    () => t,
  );
  const wheel = (o: Partial<WheelLike> = {}) => {
    const preventDefault = vi.fn();
    handler({
      ctrlKey: true,
      metaKey: false,
      deltaY: -100,
      clientX: 60,
      clientY: 70,
      preventDefault,
      ...o,
    });
    return preventDefault;
  };
  return { wheel, onZoom, anchors, at: (n: number) => (t = n) };
}

describe("ctrl wheel", () => {
  it("ctrlKey and metaKey prevent the page zoom and step one level", () => {
    const a = setup();
    expect(a.wheel()).toHaveBeenCalledTimes(1);
    expect(a.onZoom).toHaveBeenLastCalledWith(3);
    a.at(200);
    expect(a.wheel({ ctrlKey: false, metaKey: true, deltaY: 100 })).toHaveBeenCalledTimes(1);
    expect(a.onZoom).toHaveBeenLastCalledWith(1);
  });
  it("records the scroll anchor for the new level", () => {
    const a = setup();
    a.wheel();
    // pointer in the padding box: (60-10-1, 70-20-1) = (49, 49); (100+49)/2*3-49 = 174.5; (50+49)/2*3-49 = 99.5
    expect(a.anchors).toEqual([{ target: 3, from: 2, left: 174.5, top: 99.5 }]);
  });
});

describe("below 1.0 (check-in, D91)", () => {
  it("wheel out from 1.0 goes to 0.9; at the floor 0.1 nothing steps but the page zoom is prevented", () => {
    const a = setup({ zoom: 1, allowed: zoomLevels(0.1) });
    a.wheel({ deltaY: 100 });
    expect(a.onZoom).toHaveBeenLastCalledWith(0.9);
    const b = setup({ zoom: 0.1, allowed: zoomLevels(0.1) });
    expect(b.wheel({ deltaY: 100 })).toHaveBeenCalledTimes(1);
    expect(b.onZoom).not.toHaveBeenCalled();
  });
});

describe("plain wheel", () => {
  it("is left alone", () => {
    const a = setup();
    expect(a.wheel({ ctrlKey: false })).not.toHaveBeenCalled();
    expect(a.onZoom).not.toHaveBeenCalled();
  });
});

describe("ends", () => {
  it("prevent the page zoom and do nothing", () => {
    const a = setup({ zoom: 4 });
    expect(a.wheel()).toHaveBeenCalledTimes(1);
    expect(a.onZoom).not.toHaveBeenCalled();
  });
});

describe("burst", () => {
  it("three events within 150 ms step once, all prevented; the next interval steps again", () => {
    const a = setup();
    const calls = [0, 50, 100].map((n) => {
      a.at(n);
      return a.wheel();
    });
    for (const c of calls) expect(c).toHaveBeenCalledTimes(1);
    expect(a.onZoom).toHaveBeenCalledTimes(1);
    a.at(160);
    a.wheel();
    expect(a.onZoom).toHaveBeenCalledTimes(2);
  });
});

describe("canStep false", () => {
  it("prevents the page zoom without a step", () => {
    const a = setup({ canStep: () => false });
    expect(a.wheel()).toHaveBeenCalledTimes(1);
    expect(a.onZoom).not.toHaveBeenCalled();
  });
});

describe("fractional", () => {
  it("ctrl wheel up at 1.2 calls onZoom(1.3) and records the anchor", () => {
    const a = setup({ zoom: 1.2, allowed: zoomLevels() });
    a.wheel();
    expect(a.onZoom).toHaveBeenLastCalledWith(1.3);
    expect(a.anchors).toHaveLength(1);
    expect(a.anchors[0]).toMatchObject({ from: 1.2, target: 1.3 });
  });
  it("at the cap (allowed up to 2.3) nothing steps but the page zoom is prevented", () => {
    const a = setup({ zoom: 2.3, allowed: zoomLevels().slice(0, 14) });
    expect(a.wheel()).toHaveBeenCalledTimes(1);
    expect(a.onZoom).not.toHaveBeenCalled();
  });
});
