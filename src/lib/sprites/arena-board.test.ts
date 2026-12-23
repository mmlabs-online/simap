import { describe, expect, it } from "vitest";
import { ARENA_BOARD_GAP, ARENA_BOARD_H, ARENA_BOARD_W, arenaBoardRect } from "./arena-board";
import type { Zoom } from "./layout";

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

  it.each([
    [0.6, 4],
    [0.8, 4],
    [0.6, 3],
    [1, 4],
  ])("keeps the button off the board at zoom %s, arena row %s", (zoom, row) => {
    const room = { x: 0, y: 0, w: 320, h: 288 };
    const r = arenaBoardRect(arena(3, row), room, zoom as Zoom, { ...match, button: true });
    const artTop = Math.round((row * 32 - 16) * zoom);
    const top = Math.max(0, artTop - 4 - r.lift - 44);
    expect(top + 44 <= r.top || top >= r.top + r.height).toBe(true);
  });
});
