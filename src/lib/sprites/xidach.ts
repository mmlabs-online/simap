import { footprintAtSpec, type ItemSpecLookup } from "./item-spec";
import type { Placement } from "./layout";
import type { Direction } from "./types";

/** The library key of the old 3 x 2 xì dách table fixture without chairs (LAY-07, GAM-13). */
export const XIDACH_TABLE_KEY = "table.xidach";
/** The 7 x 5 set: a 5 x 3 table top with 7 chairs around it (D269). */
export const XIDACH_LARGE_KEY = "table.xidach.large";
/** Either of them is the room's xì dách table. */
export const XIDACH_TABLE_KEYS: readonly string[] = [XIDACH_TABLE_KEY, XIDACH_LARGE_KEY];

/** The table an Admin can place. SIM-304 sets it to `XIDACH_LARGE_KEY`, when people can sit at the set. */
export const OFFERED_XIDACH_TABLE: string = XIDACH_TABLE_KEY;

/** The table that is not in the palette and cannot be placed anew; a placed one stays. */
export const retiredXidachTable = (offered: string = OFFERED_XIDACH_TABLE): string =>
  offered === XIDACH_TABLE_KEY ? XIDACH_LARGE_KEY : XIDACH_TABLE_KEY;

/**
 * The chairs of the large set (GAM-13 *Chairs*), in tiles from its top left corner: the banker first, then player seats
 * 1 to 6.
 */
export const XIDACH_CHAIRS: readonly { x: number; y: number; dir: Direction }[] = [
  { x: 3, y: 0, dir: "s" },
  { x: 1, y: 0, dir: "s" },
  { x: 5, y: 0, dir: "s" },
  { x: 0, y: 2, dir: "e" },
  { x: 6, y: 2, dir: "w" },
  { x: 2, y: 4, dir: "n" },
  { x: 4, y: 4, dir: "n" },
];

const LARGE = { w: 7, h: 5 };
/** The table top of the large set: columns 1 to 5, rows 1 to 3. */
const TOP = { x: 1, y: 1, w: 5, h: 3 };

export type XidachPart = {
  /** Unique in the set. */
  id: string;
  /** Its atlas frame, a variant of `XIDACH_LARGE_KEY`. */
  frame: string;
  /** Its footprint in tiles from the set's top left corner. */
  x: number;
  y: number;
  /** Drawn in front of a sitter of its own row. */
  front: boolean;
};

const part = (name: string, x: number, y: number, front = false): XidachPart => ({
  id: `${name}-${x}-${y}`,
  frame: `${XIDACH_LARGE_KEY}.${name}`,
  x,
  y,
  front,
});

/**
 * The large set as the map draws it (SIM-302.1): the table top and each chair sort by their own bottom row, so an upper
 * or side sitter is behind the top and a lower sitter in front of it, and behind the backrest of the own chair.
 */
export const XIDACH_LARGE_PARTS: readonly XidachPart[] = [
  part("top", TOP.x, TOP.y),
  ...XIDACH_CHAIRS.flatMap((c) => [
    part(`chair-${c.dir}`, c.x, c.y),
    ...(c.dir === "n" ? [part("chair-n-back", c.x, c.y, true)] : []),
  ]),
];

/**
 * Whether tile (dx, dy) of an item's footprint blocks walking, for an item that blocks: every tile of every item,
 * except the open floor inside the large set (its table top and chairs block).
 */
export function footprintBlocks(sprite: string, dx: number, dy: number): boolean {
  if (sprite !== XIDACH_LARGE_KEY) return true;
  const top = dx >= TOP.x && dx < TOP.x + TOP.w && dy >= TOP.y && dy < TOP.y + TOP.h;
  return top || XIDACH_CHAIRS.some((c) => c.x === dx && c.y === dy);
}

/** Whether a `w` x `d` box of tiles at (x, y) touches the 7 x 5 tiles of a large set. No other item may stand there. */
export function coversXidachSet(
  fixtures: readonly { sprite: string; x: number; y: number }[],
  box: { x: number; y: number; w: number; d: number },
): boolean {
  return fixtures.some(
    (f) =>
      f.sprite === XIDACH_LARGE_KEY &&
      box.x < f.x + LARGE.w &&
      f.x < box.x + box.w &&
      box.y < f.y + LARGE.h &&
      f.y < box.y + box.d,
  );
}

/** The table art has 16 px of headroom above its 3 x 2 footprint (style guide §8). */
export const XIDACH_HEADROOM = 16;

/** The placed table (old or large): its key and footprint in tiles (same size rule as the walk grid), or null. */
export function xidachTableRect(
  fixtures: readonly Placement[],
  specs: ItemSpecLookup,
): { key: string; tileX: number; tileY: number; w: number; h: number } | null {
  const f = fixtures.find((x) => XIDACH_TABLE_KEYS.includes(x.sprite));
  if (!f) return null;
  const fp = footprintAtSpec(f.sprite, f.rotation, specs);
  return fp ? { key: f.sprite, tileX: f.x, tileY: f.y, w: fp[0], h: fp[1] } : null;
}
