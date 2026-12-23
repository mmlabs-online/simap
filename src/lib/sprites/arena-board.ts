/** Where the pet battle board goes on the room map (GAM-11 *On the arena*), in screen px. Pure code. */
import { ARENA_HEADROOM } from "./arena";
import type { Zoom } from "./layout";
import type { Rect } from "./placement";
import { canvasSize, screenRect } from "./zoom";

export const ARENA_BOARD_W = 200;
/** Fixed heights, so the board never jumps and the button and name tags can keep clear of it. */
export const ARENA_BOARD_H = { open: 28, match: 92 } as const;
/** Between the board and the arena art, and between the board and the button. */
export const ARENA_BOARD_GAP = 4;
/** The height of the arena button (the touch target). */
const BUTTON_H = 44;

export type BoardRect = {
  left: number;
  top: number;
  width: number;
  height: number;
  /** Above the arena art; otherwise below the arena. */
  above: boolean;
  /** How far the arena button is raised from its resting place to stay off the board. */
  lift: number;
};

/**
 * Centred above the arena art, below the arena when there is no room for it (and for the button, when there is one),
 * and kept inside the map. The pets come before the button: a match board that does not fit below the arena goes above
 * it even if the button then takes the top of the board.
 */
export function arenaBoardRect(
  arena: Rect,
  bounds: Rect,
  zoom: Zoom,
  o: { kind: "open" | "match"; button: boolean },
): BoardRect {
  const art = screenRect({ ...arena, y: arena.y - ARENA_HEADROOM }, bounds, zoom);
  const foot = screenRect(arena, bounds, zoom);
  const canvas = canvasSize(bounds, zoom);
  const width = Math.min(ARENA_BOARD_W, canvas.w);
  const height = ARENA_BOARD_H[o.kind];
  const under = foot.top + foot.height + ARENA_BOARD_GAP;
  const lowest = Math.max(0, canvas.h - height);
  const reserved = o.button && !(o.kind === "match" && under > lowest);
  const above = art.top >= height + ARENA_BOARD_GAP + (reserved ? BUTTON_H + ARENA_BOARD_GAP : 0);
  const centred = art.left + art.width / 2 - width / 2;
  // Room for it in neither place: the one that covers less of the arena, so the pets stay in view. An open challenge
  // with a button stays off the top, where the button floats.
  const onTop =
    above ||
    ((o.kind === "match" || !o.button) &&
      under > lowest &&
      Math.max(0, height - art.top) < Math.max(0, foot.top + foot.height - lowest));
  const top = onTop
    ? Math.max(0, art.top - ARENA_BOARD_GAP - height)
    : Math.max(0, Math.min(under, lowest));
  return {
    left: Math.round(Math.max(0, Math.min(centred, canvas.w - width))),
    top,
    width,
    height,
    above,
    // Above the arena the button goes over the board; a board clamped over the arena art pushes it up.
    lift: above ? height + ARENA_BOARD_GAP : Math.max(0, art.top - top),
  };
}
