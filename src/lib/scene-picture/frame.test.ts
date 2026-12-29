import { describe, expect, it } from "vitest";
import { FRAME, pictureArea, pictureLayout, type Box } from "./frame";

const scene: Box = { x: 96, y: 32, w: 96, h: 128 };

const check = (area: Box) => {
  const off = pictureLayout(area, false)!;
  const on = pictureLayout(area, true)!;
  expect(on.scale).toBe(off.scale);
  expect(Number.isInteger(off.scale)).toBe(true);
  for (const l of [off, on]) {
    const long = Math.max(l.width, l.height);
    expect(long).toBeGreaterThanOrEqual(800);
    expect(long).toBeLessThanOrEqual(1600);
    expect([l.art.w, l.art.h]).toEqual([area.w * l.scale, area.h * l.scale]);
  }
  expect(off.namesTop).toBeNull();
  expect(on.height - off.height).toBe(FRAME.names * on.scale);
  return off;
};

describe("pictureArea", () => {
  it("is the scene with room around it", () => {
    expect(pictureArea(scene, null)).toEqual({ x: 88, y: 28, w: 112, h: 136 });
    expect(pictureArea(scene, { x: 100, y: 120, w: 80, h: 40 })).toEqual({
      x: 88,
      y: 28,
      w: 112,
      h: 136,
    });
  });

  it("widens on both sides alike for a pet on one side, so the scene stays in the middle", () => {
    for (const people of [
      { x: 64, y: 130, w: 60, h: 30 },
      { x: 180, y: 130, w: 44, h: 30 },
    ]) {
      const area = pictureArea(scene, people);
      expect(area.x + area.w / 2).toBe(scene.x + scene.w / 2);
      expect(area.x).toBeLessThanOrEqual(people.x);
      expect(area.x + area.w).toBeGreaterThanOrEqual(people.x + people.w);
      expect(area.w).toBeGreaterThan(112);
    }
  });

  it("keeps the headroom of a scene in the top row and holds a character taller than the art", () => {
    expect(pictureArea({ x: 96, y: -64, w: 96, h: 128 }, null)).toMatchObject({ y: -68, h: 136 });
    const short = { x: 96, y: 96, w: 96, h: 64 };
    expect(pictureArea(short, { x: 100, y: 80, w: 20, h: 80 }).y).toBe(80);
  });
});

describe("pictureLayout", () => {
  it("scales by a whole number with a long edge of 800 to 1,600 px", () => {
    const bare = check(pictureArea(scene, null));
    expect([bare.width, bare.height]).toEqual([1024, 1408]);
    const bench = check(pictureArea(scene, { x: 56, y: 130, w: 176, h: 30 }));
    expect(bench.scale).toBe(8);
    check(pictureArea(scene, { x: 0, y: 130, w: 288, h: 30 }));
    check({ x: 0, y: 0, w: 112, h: 300 });
    check({ x: 0, y: 0, w: 50, h: 40 });
  });

  it("is null when the art cannot fit at scale 1", () => {
    expect(pictureLayout({ x: 0, y: 0, w: 2000, h: 40 }, false)).toBeNull();
  });
});
