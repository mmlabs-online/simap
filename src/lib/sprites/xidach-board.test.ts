import { describe, expect, it } from "vitest";
import { ARENA_HEADROOM } from "./arena";
import { arenaBoardRect } from "./arena-board";
import { kioskBuyAnchor } from "./kiosk";
import { XIDACH_BUTTON, XIDACH_LABEL, xidachPlaces, type Box } from "./xidach-board";
import { canvasSize, screenRect } from "./zoom";

const bounds = { x: 0, y: 0, w: 640, h: 480 };
const table = { x: 256, y: 256, w: 96, h: 64 };
const both = { label: true, button: true };

const area = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const boxOf = (r: { left: number; top: number; width: number; height: number }): Box => ({
  x: r.left,
  y: r.top,
  w: r.width,
  h: r.height,
});
const art = (rect: typeof table, b: typeof bounds, zoom: number, headroom = 16) =>
  boxOf(screenRect({ ...rect, y: rect.y - headroom, h: rect.h + headroom }, b, zoom));

describe("xidachPlaces", () => {
  it("stacks the button over the label over the table", () => {
    const { label, button } = xidachPlaces(table, bounds, 2, both);
    const top = art(table, bounds, 2).y;
    expect(label!.y + label!.h).toBeLessThan(top);
    expect(button!.y + button!.h).toBeLessThan(label!.y);
  });

  it("moves a little sideways rather than leaving the top", () => {
    const usual = xidachPlaces(table, bounds, 2, both);
    // Something just reaching into the label's right end.
    const l = usual.label!;
    const avoid = [{ x: l.x + l.w - 10, y: l.y, w: 80, h: l.h }];
    const { label } = xidachPlaces(table, bounds, 2, { ...both, avoid });
    expect(label!.y).toBe(l.y);
    expect(label!.x).toBeLessThan(l.x);
  });

  it("goes under the table at the top edge of the map", () => {
    const high = { ...table, y: 16 };
    const { label, button } = xidachPlaces(high, bounds, 1, both);
    expect(label!.y).toBeGreaterThan(art(high, bounds, 1).y);
    expect(area(label!, button!)).toBe(0);
  });

  it("puts a lone button next to the table", () => {
    const { label, button } = xidachPlaces(table, bounds, 2, { label: false, button: true });
    expect(label).toBeNull();
    expect(button!.y + button!.h).toBe(art(table, bounds, 2).y - 4);
  });

  it.each([0.1, 0.4, 1, 2, 4])("stays inside the map at zoom %s, a narrow map too", (zoom) => {
    for (const b of [bounds, { x: 240, y: 0, w: 128, h: 480 }]) {
      const canvas = canvasSize(b, zoom);
      const places = xidachPlaces(table, b, zoom, both);
      for (const p of [places.label!, places.button!]) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.x + p.w).toBeLessThanOrEqual(Math.max(canvas.w, p.w));
        expect(p.y + p.h).toBeLessThanOrEqual(Math.max(canvas.h, p.h));
      }
      expect(places.label!.w).toBe(Math.min(XIDACH_LABEL.w, canvas.w));
      expect(places.button!.w).toBe(Math.min(XIDACH_BUTTON.w, canvas.w));
    }
  });

  describe.each([
    ["left", 160],
    ["right", 352],
  ])("with a pet arena to the %s", (_, x) => {
    const arena = { x, y: 256, w: 96, h: 64 };

    it.each([0.4, 1, 2])("keeps off its board, hearts and button at zoom %s", (zoom) => {
      for (const kind of ["open", "match"] as const) {
        const board = arenaBoardRect(arena, bounds, zoom, { kind, button: true });
        const at = kioskBuyAnchor(arena, bounds, zoom, {
          width: 72,
          height: 44,
          gap: 4,
          lift: board.lift,
          headroom: ARENA_HEADROOM,
        });
        const avoid: Box[] = [
          { x: board.left, y: board.top, w: board.width, h: board.height },
          ...(board.hearts ? [board.hearts.challenger, board.hearts.opponent] : []).map((p) => ({
            x: p.left,
            y: p.top,
            w: 46,
            h: 18,
          })),
          art(arena, bounds, zoom, ARENA_HEADROOM),
          { x: at.left, y: at.top, w: 72, h: 44 },
        ];
        const places = xidachPlaces(table, bounds, zoom, { ...both, avoid });
        for (const p of [places.label!, places.button!]) {
          for (const a of avoid) expect(area(p, a), `${kind}`).toBe(0);
        }
      }
    });
  });

  it("copes with ten machines in the way", () => {
    const avoid = Array.from({ length: 10 }, (_, i) => ({ x: i * 120, y: 380, w: 60, h: 80 }));
    const { label, button } = xidachPlaces(table, bounds, 2, { ...both, avoid });
    for (const a of avoid) expect(area(label!, a) + area(button!, a)).toBe(0);
  });
});
