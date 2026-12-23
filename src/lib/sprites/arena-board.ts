/** Where the pet battle board goes on the room map (GAM-11 *On the arena*), in screen px. Pure code. */
import type { BySide } from "@/lib/pet-battle/rules";
import { ARENA_FIGHTERS, ARENA_HEADROOM } from "./arena";
import type { Zoom } from "./layout";
import type { Rect } from "./placement";
import { canvasSize, screenEdge, screenRect } from "./zoom";

export const ARENA_BOARD_W = 200;
/** Fixed heights, so the board never jumps and the button and name tags can keep clear of it. */
export const ARENA_BOARD_H = { open: 28, match: 64 } as const;
/** The pill of three hearts above each pet, in screen px at every zoom. */
export const ARENA_HEARTS = { w: 46, h: 18 } as const;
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
  /** How far the arena button is raised from its resting place to stay off the board and the hearts. */
  lift: number;
  /** The fighters' hearts of a match; null for an open challenge. */
  hearts: HeartsPlace | null;
};

export type HeartsPlace = BySide<{ left: number; top: number }> & {
  /** No room above the arena: the hearts are below it. */
  below: boolean;
};

/**
 * One line for both pills, its bottom 4 room px above the arena footprint (over the tallest pet). Each is centred on
 * its pet but stays off the arena's middle line, and both move inwards together at the map's edge. Without room above
 * the arena they go below it. With `button` they also leave the arena button its room at the top of the map, unless the
 * board would then not fit under them.
 */
export function arenaHeartsPlace(
  arena: Rect,
  bounds: Rect,
  zoom: Zoom,
  button = false,
): HeartsPlace {
  const { w, h } = ARENA_HEARTS;
  const x = (px: number) => screenEdge(arena.x + px, bounds.x, zoom);
  const centre = (f: { x: number; w: number }) => x(f.x + f.w / 2) - w / 2;
  const mid = x(arena.w / 2);
  let left = Math.min(centre(ARENA_FIGHTERS.left), mid - 1 - w);
  let right = Math.max(centre(ARENA_FIGHTERS.right), mid + 1);
  const canvas = canvasSize(bounds, zoom);
  const shift = Math.max(0, -left) || Math.min(0, canvas.w - w - right);
  left += shift;
  right += shift;
  const over = screenEdge(arena.y - 4, bounds.y, zoom) - h;
  const room = button ? BUTTON_H + ARENA_BOARD_GAP : 0;
  const foot = screenRect(arena, bounds, zoom);
  const under = Math.max(room, foot.top + foot.height + ARENA_BOARD_GAP);
  const boardFits = under + h + ARENA_BOARD_GAP + ARENA_BOARD_H.match <= canvas.h;
  const below = over < 0 || (over < room && boardFits);
  const top = below ? under : over;
  return { challenger: { left, top }, opponent: { left: right, top }, below };
}

/**
 * Centred above the arena art and the hearts, below the arena when there is no room for it (and for the button, when
 * there is one), and kept inside the map. The pets come before the button: a match board that does not fit below the arena goes above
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
  const hearts = o.kind === "match" ? arenaHeartsPlace(arena, bounds, zoom, o.button) : null;
  // The highest and lowest screen px of what the board keeps clear of.
  const highest = hearts && !hearts.below ? Math.min(art.top, hearts.challenger.top) : art.top;
  const floor = hearts?.below ? hearts.challenger.top + ARENA_HEARTS.h : foot.top + foot.height;
  const under = floor + ARENA_BOARD_GAP;
  const lowest = Math.max(0, canvas.h - height);
  const reserved = o.button && !(o.kind === "match" && under > lowest);
  const above = highest >= height + ARENA_BOARD_GAP + (reserved ? BUTTON_H + ARENA_BOARD_GAP : 0);
  const centred = art.left + art.width / 2 - width / 2;
  // Room for it in neither place: the one that covers less of the arena, so the pets stay in view. An open challenge
  // with a button stays off the top, where the button floats.
  const onTop =
    above ||
    ((o.kind === "match" || !o.button) &&
      under > lowest &&
      Math.max(0, height - highest) < Math.max(0, floor - lowest));
  const top = onTop
    ? Math.max(0, highest - ARENA_BOARD_GAP - height)
    : Math.max(0, Math.min(under, lowest));
  return {
    left: Math.round(Math.max(0, Math.min(centred, canvas.w - width))),
    top,
    width,
    height,
    above,
    // The button goes over whatever reaches highest: the board, or the hearts.
    lift: Math.max(0, art.top - Math.min(top, hearts?.challenger.top ?? top)),
    hearts,
  };
}
