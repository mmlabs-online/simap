import { describe, expect, it } from "vitest";
import { EMOTE_BOX, emoteRect } from "./emote-layout";
import type { Rect } from "./placement";

const area = { w: 600, h: 400 };
const tag: Rect = { x: 250, y: 200, w: 80, h: 22 };
const hit = (a: Rect, b: Rect) =>
  Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) &&
  Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y);

describe("emoteRect", () => {
  it("without a bubble: centred above the tag, GAP above its top, no overlap", () => {
    const r = emoteRect({ anchor: { x: 290, y: 224 }, tag, bubble: null, area });
    expect(r).toEqual({
      x: 290 - EMOTE_BOX / 2,
      y: 200 - 2 - EMOTE_BOX,
      w: EMOTE_BOX,
      h: EMOTE_BOX,
    });
    expect(hit(r, tag)).toBe(false);
  });

  it("with a bubble over the tag: beside the tag, overlapping neither", () => {
    const bubble: Rect = { x: 240, y: 100, w: 100, h: 84 };
    const r = emoteRect({ anchor: { x: 290, y: 224 }, tag, bubble, area });
    expect(r.x).toBe(tag.x + tag.w + 2);
    expect(hit(r, tag)).toBe(false);
    expect(hit(r, bubble)).toBe(false);
  });

  it("goes left when the right side is at the area edge", () => {
    const edge: Rect = { x: 500, y: 200, w: 100, h: 22 };
    const bubble: Rect = { x: 500, y: 100, w: 100, h: 84 };
    const r = emoteRect({ anchor: { x: 550, y: 224 }, tag: edge, bubble, area });
    expect(r.x + r.w).toBeLessThanOrEqual(edge.x);
    expect(hit(r, edge)).toBe(false);
  });

  it("avoids an obstacle when a free candidate exists", () => {
    const obstacle: Rect = { x: 270, y: 160, w: 40, h: 22 };
    const r = emoteRect({
      anchor: { x: 290, y: 224 },
      tag,
      bubble: null,
      obstacles: [obstacle],
      area,
    });
    expect(hit(r, obstacle)).toBe(false);
    expect(hit(r, tag)).toBe(false);
  });

  it("without a tag: centred above the head anchor", () => {
    const r = emoteRect({ anchor: { x: 300, y: 150 }, tag: null, bubble: null, area });
    expect(r).toEqual({
      x: 300 - EMOTE_BOX / 2,
      y: 150 - 2 - EMOTE_BOX,
      w: EMOTE_BOX,
      h: EMOTE_BOX,
    });
  });

  it("is always clamped inside the area, never over its own tag", () => {
    const top: Rect = { x: 0, y: 4, w: 80, h: 22 };
    const r = emoteRect({ anchor: { x: 40, y: 28 }, tag: top, bubble: null, area });
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.x + r.w).toBeLessThanOrEqual(area.w);
    expect(r.y + r.h).toBeLessThanOrEqual(area.h);
    expect(hit(r, top)).toBe(false);
  });

  it("with a pill: above candidate sits above the pill; no candidate hits the own pill", () => {
    const pill: Rect = { x: 245, y: 178, w: 90, h: 18 };
    const r = emoteRect({ anchor: { x: 290, y: 224 }, tag, pill, bubble: null, area });
    expect(r.y).toBe(178 - 2 - EMOTE_BOX);
    expect(hit(r, pill)).toBe(false);
    const bubble: Rect = { x: 240, y: 60, w: 100, h: 84 };
    const side = emoteRect({ anchor: { x: 290, y: 224 }, tag, pill, bubble, area });
    expect(hit(side, pill)).toBe(false);
    expect(hit(side, tag)).toBe(false);
  });
});
