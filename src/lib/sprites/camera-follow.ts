import { TILE } from "./placement";

type Frame = {
  scrollLeft: number;
  scrollTop: number;
  clientWidth: number;
  clientHeight: number;
  scrollWidth: number;
  scrollHeight: number;
};

const FOLLOW_TILES = 2;

function axis(cur: number, client: number, scroll: number, at: number, tile: number): number {
  const margin = FOLLOW_TILES * tile;
  let next = cur;
  if (at + tile > cur + client - margin) next = at + tile + margin - client;
  if (at < next + margin) next = at - margin;
  return Math.min(Math.max(0, scroll - client), Math.max(0, next));
}

/**
 * The scroll that keeps the own character 2 tiles inside the frame edge (OQ-118, D152), or null when it is already
 * inside. `pos` is in tile units, `bounds` the map's pixel origin.
 */
export function followScroll(
  f: Frame,
  pos: { x: number; y: number },
  bounds: { x: number; y: number },
  zoom: number,
): { left: number; top: number } | null {
  const tile = TILE * zoom;
  const left = axis(
    f.scrollLeft,
    f.clientWidth,
    f.scrollWidth,
    (pos.x * TILE - bounds.x) * zoom,
    tile,
  );
  const top = axis(
    f.scrollTop,
    f.clientHeight,
    f.scrollHeight,
    (pos.y * TILE - bounds.y) * zoom,
    tile,
  );
  return left === f.scrollLeft && top === f.scrollTop ? null : { left, top };
}

/** The scroll that centres the tile position `pos` in the frame, clamped to the scrollable area (focus a character, PRE-06). */
export function centreScroll(
  f: Frame,
  pos: { x: number; y: number },
  bounds: { x: number; y: number },
  zoom: number,
): { left: number; top: number } {
  const tile = TILE * zoom;
  const at = (p: number, b: number, client: number, scroll: number) =>
    Math.min(
      Math.max(0, scroll - client),
      Math.max(0, (p * TILE - b) * zoom + tile / 2 - client / 2),
    );
  return {
    left: at(pos.x, bounds.x, f.clientWidth, f.scrollWidth),
    top: at(pos.y, bounds.y, f.clientHeight, f.scrollHeight),
  };
}
