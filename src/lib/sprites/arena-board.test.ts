import { describe, expect, it } from "vitest";
import { ARENA_FIGHTERS } from "./arena";
import { ARENA_BOARD_GAP, ARENA_BOARD_H, ARENA_BOARD_W, arenaBoardRect } from "./arena-board";
import type { Zoom } from "./layout";
import type { Rect } from "./placement";
import { canvasSize, fitZoom, screenRect } from "./zoom";

const bounds = { x: 0, y: 0, w: 640, h: 512 };
const arena = (x: number, y: number) => ({ x: x * 32, y: y * 32, w: 96, h: 64 });
const match = { kind: "match", button: false } as const;

describe("arenaBoardRect", () => {
  it("centred above the arena art when there is room", () => {
    const r = arenaBoardRect(arena(6, 6), bounds, 1, match);
    expect(r).toEqual({
      left: 192 + 48 - ARENA_BOARD_W / 2,
      top: 192 - 16 - ARENA_BOARD_GAP - ARENA_BOARD_H.match,
      width: ARENA_BOARD_W,
      height: ARENA_BOARD_H.match,
      above: true,
      lift: ARENA_BOARD_H.match + ARENA_BOARD_GAP,
    });
  });

  it("below the arena at the top edge", () => {
    const r = arenaBoardRect(arena(6, 0), bounds, 1, match);
    expect(r.above).toBe(false);
    expect(r.top).toBe(64 + ARENA_BOARD_GAP);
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
    const r = arenaBoardRect(arena(3, 4), { x: 0, y: 0, w: 320, h: 288 }, 0.6, match);
    expect(r.top).toBe(0);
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

  /** The first rule of this board (attempt 1), as the bar to stay at or under. */
  function firstRule(p: ReturnType<typeof positions>[number], button: boolean): number {
    const art = screenRect({ ...p.at, y: p.at.y - 16 }, p.room, p.zoom);
    const foot = screenRect(p.at, p.room, p.zoom);
    const lowest = Math.max(0, canvasSize(p.room, p.zoom).h - H);
    const under = foot.top + foot.height + 4;
    const onTop =
      art.top >= H + 4 + (button ? 48 : 0) ||
      (under > lowest && Math.max(0, H - art.top) < Math.max(0, foot.top + foot.height - lowest));
    return onTop ? Math.max(0, art.top - 4 - H) : Math.max(0, Math.min(under, lowest));
  }

  describe.each(rooms)("%s x %s", (w, h) => {
    it.each(viewers)("%s", (viewer, button) => {
      const someCover = new Set<number>();
      const hidden: string[] = [];
      for (const p of positions(w, h)) {
        const where = `column ${p.x} row ${p.y}`;
        const r = arenaBoardRect(p.at, p.room, p.zoom, { kind: "match", button });
        const before = { ...r, top: firstRule(p, button) };
        const lowest = Math.max(0, canvasSize(p.room, p.zoom).h - H);
        const places = Array.from({ length: Math.floor(lowest) + 1 }, (_, top) => ({ ...r, top }));
        const worst = (b: Screen) => Math.max(...p.boxes.map((box) => covered(b, box)));
        for (const box of p.boxes) {
          expect(covered(r, box), where).toBeLessThanOrEqual(covered(before, box) + 1e-9);
        }
        if (places.some((b) => worst(b) < 0.5)) expect(worst(r), where).toBeLessThan(0.5);
        else hidden.push(where);
        if (places.every((b) => worst(b) > 0)) someCover.add(p.y);
        if (viewer === "near the arena") {
          const art = screenRect({ ...p.at, y: p.at.y - 16 }, p.room, p.zoom);
          const top = Math.max(0, art.top - 4 - r.lift - 44);
          expect(top + 44 <= r.top + RESULT_LINE || top >= r.top + r.height, where).toBe(true);
        }
      }
      expect(hidden).toEqual([]);
      // Rows where every place covers part of a pet (always less than half, see above).
      expect([...someCover]).toEqual(w === 16 ? [4] : w === 20 ? [5] : []);
    });
  });
});
