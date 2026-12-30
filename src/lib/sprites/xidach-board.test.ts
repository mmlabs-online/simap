import { describe, expect, it } from "vitest";
import { chairTagSlots, namePlaces } from "@/lib/xidach/name-places";
import type { XidachScene } from "@/lib/xidach/scene";
import { cardBoxes } from "@/lib/xidach/table-art";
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
  it("puts the button on the middle of the table and the label above it", () => {
    const { label, button } = xidachPlaces(table, bounds, 2, both);
    const top = art(table, bounds, 2, 0);
    expect(button!.x + button!.w / 2).toBe(top.x + top.w / 2);
    expect(button!.y + button!.h / 2).toBe(top.y + top.h / 2);
    expect(label!.y + label!.h).toBeLessThan(art(table, bounds, 2).y);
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

  it("puts a lone button at the same place", () => {
    const { label, button } = xidachPlaces(table, bounds, 2, { label: false, button: true });
    expect(label).toBeNull();
    expect(button).toEqual(xidachPlaces(table, bounds, 2, both).button);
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

    it.each([0.4, 1, 2])("keeps the label off its board, hearts and button at zoom %s", (zoom) => {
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
        for (const a of avoid) expect(area(places.label!, a), `${kind}`).toBe(0);
        expect(area(places.label!, places.button!)).toBe(0);
      }
    });
  });

  it("copes with ten machines in the way", () => {
    const avoid = Array.from({ length: 10 }, (_, i) => ({ x: i * 120, y: 380, w: 60, h: 80 }));
    const { label } = xidachPlaces(table, bounds, 2, { ...both, avoid });
    for (const a of avoid) expect(area(label!, a)).toBe(0);
  });
});

describe("xidachPlaces round the 7 x 5 set (SIM-302.1)", () => {
  const set = { w: 224, h: 160 };
  /** The set at a tile of a 14 x 12 room, or alone in a room of its own size. */
  const run = (
    tile: { x: number; y: number },
    zoom: number,
    b: typeof bounds = { x: 0, y: -16, w: 448, h: 400 },
  ) => {
    const at = { x: tile.x * 32, y: tile.y * 32, ...set };
    const screen = art(at, b, zoom);
    const cards = cardBoxes(at).map((c) => boxOf(screenRect(c, b, zoom)));
    // No button comes while cards lie on the table.
    const places = xidachPlaces(at, b, zoom, { label: true, button: false, art: screen, cards });
    return { places, screen, cards };
  };
  const covered = (p: { label: Box | null; button: Box | null }, boxes: Box[]) =>
    boxes.reduce((n, c) => n + area(p.label!, c), 0);

  it.each([
    [3, 3],
    [0, 3],
    [7, 3],
    [3, 0],
    [3, 7],
    [0, 0],
    [7, 0],
    [0, 7],
    [7, 7],
  ])("covers no card with the set at %s, %s", (x, y) => {
    for (const zoom of [1, 2]) {
      const { places, cards } = run({ x, y }, zoom);
      expect(covered(places, cards), `${zoom}`).toBe(0);
    }
  });

  it("covers no card in a room of the set's own size at zoom 1", () => {
    const { places, cards } = run({ x: 0, y: 0 }, 1, { x: 0, y: -16, w: 224, h: 176 });
    expect(covered(places, cards)).toBe(0);
  });

  it("covers no card on a 390 px map", () => {
    const { places, cards } = run({ x: 2, y: 3 }, 1, { x: 0, y: -16, w: 390, h: 400 });
    expect(covered(places, cards)).toBe(0);
  });
});

describe("xidachPlaces with the slots of the chair tags (SIM-304.1)", () => {
  const person = { name: "Nguyễn Hoàng Phương Thảo", cardCount: 5 };
  const scene: XidachScene = {
    key: "k",
    roomId: "r",
    roundId: "r1",
    phase: "players",
    you: "spectator",
    until: null,
    banker: person,
    players: Array.from({ length: 6 }, (_, i) => ({ seat: i + 1, ...person })),
  };
  /** The label and button as `RoomMap` asks for them: the label alone over dealt cards, both while bets are made. */
  const places = (
    at: { x: number; y: number; w: number; h: number },
    b: typeof bounds,
    zoom: number,
    o: { withSlots: boolean; dealt: boolean },
  ) => {
    const names = namePlaces(scene, at, b, zoom);
    const slots = o.withSlots ? chairTagSlots(at, b, zoom) : [];
    const set = art(at, b, zoom);
    const y = Math.min(set.y, ...names.map((n) => n.box.y), ...slots.slice(0, 3).map((s) => s.y));
    return xidachPlaces(at, b, zoom, {
      label: true,
      button: !o.dealt,
      art: { ...set, y, h: set.y + set.h - y },
      cards: o.dealt ? cardBoxes(at).map((c) => boxOf(screenRect(c, b, zoom))) : [],
      avoid: [...names.filter((n) => n.grow !== "up").map((n) => n.box), ...slots.slice(3)],
    });
  };
  /** The card area the label covers over dealt cards. */
  const covered = (
    at: { x: number; y: number; w: number; h: number },
    b: typeof bounds,
    zoom: number,
    withSlots: boolean,
  ) => {
    const { label } = places(at, b, zoom, { withSlots, dealt: true });
    return cardBoxes(at).reduce((n, c) => n + area(label!, boxOf(screenRect(c, b, zoom))), 0);
  };

  /** The rooms SIM-302.1 swept, the set at every place in each. */
  it.each([
    [7, 5],
    [8, 6],
    [9, 7],
    [11, 9],
    [14, 12],
  ])(
    "covers no card from zoom 0.9, and no more than without them below, in a %s x %s room",
    (w, h) => {
      const b = { x: 0, y: -16, w: w * 32, h: h * 32 + 16 };
      const worse: string[] = [];
      for (let x = 0; x <= w - 7; x++) {
        for (let y = 0; y <= h - 5; y++) {
          const at = { x: x * 32, y: y * 32, w: 224, h: 160 };
          for (let tenths = 1; tenths <= 40; tenths++) {
            const zoom = tenths / 10;
            const got = covered(at, b, zoom, true);
            const before = covered(at, b, zoom, false);
            if (tenths >= 9 ? got > 0 : got > before)
              worse.push(`${x},${y} ${zoom}: ${got}/${before}`);
          }
        }
      }
      expect(worse).toEqual([]);
    },
  );

  it.each([
    [7, 5],
    [8, 6],
    [9, 7],
    [11, 9],
    [14, 12],
  ])("keeps the button off the label while bets are made, in a %s x %s room", (w, h) => {
    const b = { x: 0, y: -16, w: w * 32, h: h * 32 + 16 };
    const over: string[] = [];
    for (let x = 0; x <= w - 7; x++) {
      for (let y = 0; y <= h - 5; y++) {
        const at = { x: x * 32, y: y * 32, w: 224, h: 160 };
        for (let tenths = 1; tenths <= 40; tenths++) {
          const zoom = tenths / 10;
          // A map lower than the two and the gap between them has no free arrangement to choose.
          if (canvasSize(b, zoom).h < XIDACH_LABEL.h + 4 + XIDACH_BUTTON.h) continue;
          const { label, button } = places(at, b, zoom, { withSlots: true, dealt: false });
          const got = area(label!, button!);
          if (got > 0) over.push(`${x},${y} ${zoom}: ${got}`);
        }
      }
    }
    expect(over).toEqual([]);
  });
});
