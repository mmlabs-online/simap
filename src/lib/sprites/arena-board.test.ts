import { describe, expect, it } from "vitest";
import { ARENA_FIGHTERS } from "./arena";
import {
  ARENA_BOARD_GAP,
  ARENA_BOARD_H,
  ARENA_BOARD_W,
  ARENA_HEARTS,
  arenaBoardRect,
  arenaHeartsPlace,
  type HeartsPlace,
} from "./arena-board";
import type { Zoom } from "./layout";
import type { Rect } from "./placement";
import { canvasSize, fitZoom, screenRect } from "./zoom";

const bounds = { x: 0, y: 0, w: 640, h: 512 };
const arena = (x: number, y: number) => ({ x: x * 32, y: y * 32, w: 96, h: 64 });
const match = { kind: "match", button: false } as const;

describe("arenaBoardRect", () => {
  it("centred above the hearts when there is room", () => {
    const r = arenaBoardRect(arena(6, 6), bounds, 1, match);
    const hearts = 192 - 4 - ARENA_HEARTS.h;
    expect(r).toEqual({
      left: 192 + 48 - ARENA_BOARD_W / 2,
      top: hearts - ARENA_BOARD_GAP - ARENA_BOARD_H.match,
      width: ARENA_BOARD_W,
      height: ARENA_BOARD_H.match,
      above: true,
      lift: 192 - 16 - (hearts - ARENA_BOARD_GAP - ARENA_BOARD_H.match),
      hearts: arenaHeartsPlace(arena(6, 6), bounds, 1),
    });
  });

  it("an open challenge has no hearts and keeps its place above the art", () => {
    const r = arenaBoardRect(arena(6, 6), bounds, 1, { kind: "open", button: false });
    expect(r).toMatchObject({
      top: 192 - 16 - ARENA_BOARD_GAP - ARENA_BOARD_H.open,
      lift: ARENA_BOARD_H.open + ARENA_BOARD_GAP,
      hearts: null,
    });
  });

  it("hearts: below the arena on the top row, and the board below them", () => {
    const r = arenaBoardRect(arena(6, 0), bounds, 1, match);
    expect(r.above).toBe(false);
    expect(r.hearts).toMatchObject({ below: true, challenger: { top: 64 + ARENA_BOARD_GAP } });
    expect(r.top).toBe(64 + ARENA_BOARD_GAP + ARENA_HEARTS.h + ARENA_BOARD_GAP);
    expect(r.lift).toBe(0);
  });

  it("clamped at both sides", () => {
    expect(arenaBoardRect(arena(0, 6), bounds, 1, match).left).toBe(0);
    expect(arenaBoardRect(arena(17, 6), bounds, 1, match).left).toBe(640 - ARENA_BOARD_W);
  });

  it("a room narrower than the board takes the room's width", () => {
    const r = arenaBoardRect(arena(0, 5), { x: 0, y: 0, w: 160, h: 320 }, 1, match);
    expect(r).toMatchObject({ left: 0, width: 160 });
  });

  it("space for the button counts only with a button", () => {
    const open = { kind: "open", button: false } as const;
    expect(arenaBoardRect(arena(6, 2), bounds, 1, open).above).toBe(true);
    expect(arenaBoardRect(arena(6, 2), bounds, 1, { ...open, button: true }).above).toBe(false);
  });

  it("a map too small for both takes the place that covers less of the arena", () => {
    const room = { x: 0, y: 0, w: 320, h: 288 };
    const r = arenaBoardRect(arena(3, 4), room, 0.6, match);
    expect(r.top).toBe(canvasSize(room, 0.6).h - ARENA_BOARD_H.match);
    // It takes the front edge of the arena only: no pet and no heart.
    for (const box of heartBoxes(r.hearts!)) expect(covered(r, box)).toBe(0);
    for (const side of [ARENA_FIGHTERS.left, ARENA_FIGHTERS.right]) {
      const at = { x: 96 + side.x, y: 128 + side.y, w: side.w, h: side.h };
      expect(covered(r, screenRect(at, room, 0.6))).toBe(0);
    }
  });

  it.each([4, 5])(
    "a 16 px pet on arena row %s of a 10 x 9 room at zoom 0.6 is clear of the match board",
    (row) => {
      const room = { x: 0, y: 0, w: 320, h: 288 };
      const r = arenaBoardRect(arena(3, row), room, 0.6, { ...match, button: true });
      for (const side of [ARENA_FIGHTERS.left, ARENA_FIGHTERS.right]) {
        // Bottom-centre of its fighter box.
        const px = { x: 96 + side.x + (side.w - 16) / 2, y: row * 32 + side.y + side.h - 16 };
        expect(covered(r, screenRect({ ...px, w: 16, h: 16 }, room, 0.6))).toBe(0);
      }
    },
  );

  it.each([0.4, 0.6, 1, 1.5, 3])(
    "hearts: above every pet box, off the middle line, inside the map, at zoom %s",
    (zoom) => {
      // The arena at the left edge, in the middle and at the right edge of a 20-tile room.
      for (const x of [0, 8, 17]) {
        const room = { x: 0, y: 0, w: 640, h: 512 };
        const hearts = arenaHeartsPlace(arena(x, 6), room, zoom);
        expect(hearts.below).toBe(false);
        const [a, b] = heartBoxes(hearts);
        const petTop = screenRect(
          { ...arena(x, 6), y: 6 * 32 + ARENA_FIGHTERS.left.y },
          room,
          zoom,
        );
        expect(a!.top + a!.height).toBeLessThanOrEqual(petTop.top);
        expect(a!.left).toBeGreaterThanOrEqual(0);
        expect(b!.left + b!.width).toBeLessThanOrEqual(canvasSize(room, zoom).w);
        expect(b!.left - (a!.left + a!.width)).toBeGreaterThanOrEqual(2);
        if (x === 8) {
          const mid = Math.round((x * 32 + 48) * zoom);
          expect(a!.left + a!.width).toBeLessThanOrEqual(mid - 1);
          expect(b!.left).toBeGreaterThanOrEqual(mid + 1);
        }
      }
    },
  );

  it.each([
    [1, 4],
    [0.6, 6],
  ])("the button stays off the hearts at zoom %s, arena row %s", (zoom, row) => {
    const room = { x: 0, y: 0, w: 640, h: 512 };
    const r = arenaBoardRect(arena(6, row), room, zoom, { ...match, button: true });
    const artTop = Math.round((row * 32 - 16) * zoom);
    const bottom = artTop - 4 - r.lift;
    expect(bottom).toBeLessThanOrEqual(Math.min(r.top, r.hearts!.challenger.top) - 4);
  });

  it.each([0.4, 1])("hearts leave the button its room in the top rows, at zoom %s", (zoom) => {
    const room = { x: 0, y: -16, w: 640, h: 528 };
    for (const row of [0, 1, 2, 3]) {
      const r = arenaBoardRect(arena(6, row), room, zoom, { ...match, button: true });
      const artTop = screenRect({ ...arena(6, row), y: row * 32 - 16 }, room, zoom).top;
      const top = Math.max(0, artTop - 4 - r.lift - 44);
      for (const pill of heartBoxes(r.hearts!)) {
        expect(top + 44 <= pill.top || top >= pill.top + pill.height, `row ${row}`).toBe(true);
      }
    }
  });

  it("hearts stay above when the board would not fit below them", () => {
    // Too low a map to go below: the pills fit above the arena, the button does not fit above them.
    const short = { x: 0, y: 0, w: 320, h: 160 };
    const at = arenaHeartsPlace(arena(3, 2), short, 1, true);
    expect(at).toMatchObject({ below: false, challenger: { top: 64 - 4 - ARENA_HEARTS.h } });
  });

  // Where both fit: elsewhere the pets come first and the button takes the top of the board.
  it.each([
    [1, 4],
    [1, 6],
  ])("keeps the button off the board at zoom %s, arena row %s", (zoom, row) => {
    const room = { x: 0, y: 0, w: 320, h: 288 };
    const r = arenaBoardRect(arena(3, row), room, zoom as Zoom, { ...match, button: true });
    const artTop = Math.round((row * 32 - 16) * zoom);
    const top = Math.max(0, artTop - 4 - r.lift - 44);
    expect(top + 44 <= r.top || top >= r.top + r.height).toBe(true);
  });
});

type Screen = { left: number; top: number; width: number; height: number };

const heartBoxes = (h: HeartsPlace): Screen[] =>
  [h.challenger, h.opponent].map((p) => ({
    ...p,
    width: ARENA_HEARTS.w,
    height: ARENA_HEARTS.h,
  }));

/** The share of `of` that lies under the board. */
function covered(board: Screen, of: Screen): number {
  const w = Math.min(board.left + board.width, of.left + of.width) - Math.max(board.left, of.left);
  const h = Math.min(board.top + board.height, of.top + of.height) - Math.max(board.top, of.top);
  return (Math.max(0, w) * Math.max(0, h)) / (of.width * of.height);
}

/** A match in every place the arena can stand, on a 390 px phone at the check-in map's fit zoom. */
describe("the match board on a phone", () => {
  const FRAME = { w: 356, h: 590 };
  const H = ARENA_BOARD_H.match;
  /** Where the result line starts inside the board; the button may take what is above it. */
  const RESULT_LINE = 44;
  const rooms = [
    [10, 9],
    [12, 9],
    [14, 10],
    [16, 10],
    [20, 12],
    [24, 16],
  ] as const;
  const viewers = [
    ["checked in", true],
    ["near the arena", true],
    ["not checked in", false],
  ] as const;

  function positions(w: number, h: number) {
    const out = [];
    for (let x = 0; x <= w - 3; x++) {
      for (let y = 0; y <= h - 2; y++) {
        // The arena art's headroom is part of the map on the top row.
        const top = Math.min(0, y * 32 - 16);
        const room = { x: 0, y: top, w: w * 32, h: h * 32 - top };
        const zoom = fitZoom(room, FRAME)!;
        const at = arena(x, y);
        const boxes = [ARENA_FIGHTERS.left, ARENA_FIGHTERS.right].flatMap((f) => {
          const box = { x: at.x + f.x, y: at.y + f.y, w: f.w, h: f.h };
          // The box, and a 16 px pet at its bottom centre.
          const small = { x: box.x + (f.w - 16) / 2, y: box.y + f.h - 16, w: 16, h: 16 };
          return [screenRect(box, room, zoom), screenRect(small, room, zoom)];
        });
        out.push({ x, y, room, zoom, at, boxes });
      }
    }
    return out;
  }

  describe.each(rooms)("%s x %s", (w, h) => {
    it.each(viewers)("%s", (viewer, button) => {
      for (const p of positions(w, h)) {
        const where = `column ${p.x} row ${p.y}`;
        const r = arenaBoardRect(p.at, p.room, p.zoom, { kind: "match", button });
        for (const box of [...p.boxes, ...heartBoxes(r.hearts!)]) {
          expect(covered(r, box), where).toBe(0);
        }
        if (viewer === "near the arena") {
          const art = screenRect({ ...p.at, y: p.at.y - 16 }, p.room, p.zoom);
          const top = Math.max(0, art.top - 4 - r.lift - 44);
          expect(top + 44 <= r.top + RESULT_LINE || top >= r.top + r.height, where).toBe(true);
          // It touches no heart.
          for (const pill of heartBoxes(r.hearts!)) {
            expect(top + 44 <= pill.top || top >= pill.top + pill.height, where).toBe(true);
          }
        }
      }
    });
  });
});
