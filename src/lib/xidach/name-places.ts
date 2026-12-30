/**
 * Where the names of a xì dách round's participants show on the 7 x 5 set (GAM-16 *Cards and names*): on the empty
 * chair of each, growing away from the cards, so a name covers none at any zoom. Once a person rests on a chair their
 * own tag and status pill show round it instead. Screen px. Pure code.
 */
import { FOLLOW_GAP } from "@/lib/sprites/follow";
import type { Zoom } from "@/lib/sprites/layout";
import type { Rect } from "@/lib/sprites/placement";
import { PILL_COMPACT_W, PILL_H } from "@/lib/sprites/tag-layout";
import type { Box } from "@/lib/sprites/xidach-board";
import { canvasSize, screenEdge, screenRect } from "@/lib/sprites/zoom";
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
  /** Moved up to the tag of the side chair below, so nearer its own chair than usual. */
  raised?: true;
};

/** The side chair whose tag is under the name of an upper seat. */
const SIDE_BELOW: Readonly<Record<number, number>> = { 1: 3, 2: 4 };

/**
 * The banker first, then the players in seat order. None on the old table or below the threshold. `seated`: the chairs
 * whose participant rests on them (their tag shows the name).
 */
export function namePlaces(
  scene: XidachScene,
  table: Rect,
  bounds: Rect,
  zoom: Zoom,
  seated?: ReadonlySet<number>,
): NamePlace[] {
  if (table.w !== XIDACH_LARGE_W || zoom < XIDACH_NAMES_MIN_ZOOM) return [];
  const canvas = canvasSize(bounds, zoom);
  const width = Math.floor(XIDACH_NAME.w * zoom);
  const h = XIDACH_NAME.h;
  const people = [{ seat: null, name: scene.banker.name }, ...scene.players].filter(
    (p) => !seated?.has(p.seat ?? 0),
  );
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
    const box = { x, y, w, h };
    const side = SIDE_BELOW[seat ?? 0];
    if (side !== undefined) {
      // Zoomed out, the tag of that side chair would lie on the name, taken or not: the name always clears its place.
      const tag = tagAt(side, table, bounds, zoom).box;
      if (meets(box, tag)) {
        return { seat, name, box: { ...box, y: Math.max(0, tag.y - h) }, grow, raised: true };
      }
    }
    return { seat, name, box, grow };
  });
}

/**
 * The tag of each chair, from the set's top left corner in room px: its x, the line it keeps to (the top of a sitter's
 * head, the feet for the two lower chairs) and the way it grows.
 */
const TAGS: readonly (readonly [number, number, Grow])[] = [
  [112, -8, "up"],
  [48, -8, "up"],
  [176, -8, "up"],
  [32, 55, "left"],
  [192, 55, "right"],
  [80, 160, "down"],
  [144, 160, "down"],
];

export type ChairTag = {
  chair: number;
  name: string;
  box: Box;
  grow: Grow;
  /** The status pill; null without a status or with no room for it. */
  pill: Box | null;
};

/** Where the tag of a chair goes without a pill; `wall`: the map's edge moved it over its own character. */
function tagAt(chair: number, table: Rect, bounds: Rect, zoom: Zoom) {
  const [px, line, grow] = TAGS[chair]!;
  const canvas = canvasSize(bounds, zoom);
  const width = Math.floor(XIDACH_NAME.w * zoom);
  const h = XIDACH_NAME.h;
  const sx = screenEdge(table.x + px, bounds.x, zoom);
  const sy = (y: number) => screenEdge(table.y + y, bounds.y, zoom);
  const left = grow === "left" ? sx - width : grow === "right" ? sx : sx - width / 2;
  const x = Math.round(Math.max(0, left));
  const w = Math.round(Math.min(canvas.w, left + width)) - x;
  /** No room over the heads of the upper chairs: their tags go where the place names are. */
  const topWall = sy(TAGS[0]![1]) < h + FOLLOW_GAP;
  const spot = sy(POINTS[0]![1]);
  let y: number;
  let wall = false;
  if (grow === "up") {
    y = topWall ? spot - h : sy(line) - FOLLOW_GAP - h;
    wall = topWall;
  } else if (grow === "down") {
    const free = sy(line) + FOLLOW_GAP;
    wall = free > canvas.h - h;
    y = Math.max(0, Math.min(free, canvas.h - h));
  } else {
    y = sy(line) - FOLLOW_GAP - h;
    // Zoomed out against the top wall, a side tag would reach into the upper tags.
    if (topWall) y = Math.max(y, spot);
  }
  return { box: { x, y, w, h }, grow, wall, centre: sx, canvas };
}

const onLargeSet = (table: Rect, zoom: Zoom) =>
  table.w === XIDACH_LARGE_W && zoom >= XIDACH_NAMES_MIN_ZOOM;

/**
 * The room every chair's tag may take, by chair, whether or not somebody sits there: the round's label keeps off them,
 * so it does not move when a person sits down. A lower one has room for its pill too.
 */
export function chairTagSlots(table: Rect, bounds: Rect, zoom: Zoom): Box[] {
  if (!onLargeSet(table, zoom)) return [];
  return TAGS.map((_, chair) => {
    const { box, grow, canvas } = tagAt(chair, table, bounds, zoom);
    if (grow !== "down") return box;
    return { ...box, h: Math.min(box.h + PILL_H + FOLLOW_GAP, canvas.h - box.y) };
  });
}

/** Whether two boxes share a pixel. */
export const meets = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * The tag and status pill of each person resting on a chair, in the order given. Every tag is placed first. A pill then
 * takes its full width, else the icon-only one, else none: the first that meets no tag, other pill or box of `others`
 * and stays in the map. It goes above the tag, away from the cards (a side one grows outwards as its tag does), and
 * between the feet and the tag on the two lower chairs; none
 * where the map's edge moved the tag over its character. Nothing on the old table or below the threshold.
 */
export function chairTags(
  sitters: readonly { chair: number; name: string; pillW?: number }[],
  table: Rect,
  bounds: Rect,
  zoom: Zoom,
  others: readonly Box[] = [],
): ChairTag[] {
  if (!onLargeSet(table, zoom)) return [];
  const placed = sitters.map((s) => ({ ...s, ...tagAt(s.chair, table, bounds, zoom) }));
  const pills: Box[] = [];
  return placed.map((t) => {
    const tag = { chair: t.chair, name: t.name, box: t.box, grow: t.grow };
    if (!t.pillW || t.wall) return { ...tag, pill: null };
    const taken = [...others, ...pills, ...placed.filter((o) => o !== t).map((o) => o.box)];
    for (const w of [t.pillW, PILL_COMPACT_W]) {
      const x = Math.round(
        t.grow === "left" ? t.box.x + t.box.w - w : t.grow === "right" ? t.box.x : t.centre - w / 2,
      );
      // `tagAt` put a lower tag at the feet: the pill takes that place and the tag moves below it.
      const below = t.grow === "down";
      const y = below ? t.box.y : t.box.y - FOLLOW_GAP - PILL_H;
      const pill = { x, y, w, h: PILL_H };
      const box = below ? { ...t.box, y: y + PILL_H + FOLLOW_GAP } : t.box;
      const inside = x >= 0 && x + w <= t.canvas.w && y >= 0 && box.y + box.h <= t.canvas.h;
      if (!inside || taken.some((b) => meets(pill, b) || (below && meets(box, b)))) continue;
      pills.push(pill, box);
      return { ...tag, box, pill };
    }
    return { ...tag, pill: null };
  });
}
