/**
 * Where the names of a xì dách round's participants show on the 7 x 5 set (GAM-16 *Cards and names*): on the empty
 * chair of each, growing away from the cards, so a name covers none at any zoom. Screen px. Pure code.
 */
import type { Zoom } from "@/lib/sprites/layout";
import type { Rect } from "@/lib/sprites/placement";
import type { Box } from "@/lib/sprites/xidach-board";
import { canvasSize, screenRect } from "@/lib/sprites/zoom";
import type { XidachScene } from "./scene";
import { XIDACH_LARGE_W } from "./table-art";

/** Below this zoom about three letters would fit: no names on the map, the list beside it has them. */
export const XIDACH_NAMES_MIN_ZOOM = 0.5;
/** The greatest width in room px, and the height in screen px. */
export const XIDACH_NAME = { w: 60, h: 16 } as const;

/** The way a name grows from its point. */
type Grow = "up" | "down" | "left" | "right";

/** From the set's top left corner, room px: the banker, then seats 1 to 6. */
const POINTS: readonly (readonly [number, number, Grow])[] = [
  [112, 34, "up"],
  [48, 34, "up"],
  [176, 34, "up"],
  [32, 80, "left"],
  [192, 80, "right"],
  [80, 130, "down"],
  [144, 130, "down"],
];

export type NamePlace = {
  /** Null = the banker. */
  seat: number | null;
  name: string;
  /** As wide as the name may be: a shorter one is as wide as its letters, at the `grow` side of the box. */
  box: Box;
  grow: Grow;
};

/** The banker first, then the players in seat order. None on the old table or below the threshold. */
export function namePlaces(scene: XidachScene, table: Rect, bounds: Rect, zoom: Zoom): NamePlace[] {
  if (table.w !== XIDACH_LARGE_W || zoom < XIDACH_NAMES_MIN_ZOOM) return [];
  const canvas = canvasSize(bounds, zoom);
  const width = Math.floor(XIDACH_NAME.w * zoom);
  const h = XIDACH_NAME.h;
  const people = [{ seat: null, name: scene.banker.name }, ...scene.players];
  return people.map(({ seat, name }) => {
    const [px, py, grow] = POINTS[seat ?? 0]!;
    const at = screenRect({ x: table.x + px, y: table.y + py, w: 0, h: 0 }, bounds, zoom);
    const left =
      grow === "left" ? at.left - width : grow === "right" ? at.left : at.left - width / 2;
    const top = grow === "up" ? at.top - h : grow === "down" ? at.top : at.top - h / 2;
    const x = Math.round(Math.max(0, left));
    const w = Math.round(Math.min(canvas.w, left + width)) - x;
    // A set against the bottom wall leaves a pixel too little under the lower chairs when zoomed out.
    const y = Math.round(Math.max(0, Math.min(top, canvas.h - h)));
    return { seat, name, box: { x, y, w, h }, grow };
  });
}
