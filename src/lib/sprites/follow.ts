import type { SpriteManifest } from "./types";
import type { Zoom } from "./layout";
import { TILE, type Rect } from "./placement";
import { emoteRect } from "./emote-layout";
import { PILL_H, TAG_H } from "./tag-layout";
import { walkerOps, type Who, type WalkFrame } from "./walk";
import { screenEdge } from "./zoom";

/**
 * A character that is off its seat: the name tag and bubble follow it (PRE-06, PRE-09). `seatId` is the seat id, or the
 * member id of a lobby character (`followKey`).
 */
export type Follower = { seatId: string; who: Who; frame: WalkFrame };
/** Where a follower's head top is, in stage px (the canvas of the room bounds at the zoom). */
export type FollowPoint = {
  seatId: string;
  x: number;
  y: number;
  /** Asked for in a room with tug-of-war machines: the head top without the step bob, and the feet. */
  still?: number;
  feet?: number;
};

/** Gap between the head and the tag, and between the tag and the bubble (px). */
export const FOLLOW_GAP = 2;

/** The centre x and head top of each follower, in screen px (bounds offset and zoom applied). */
export function followPoints(
  followers: readonly Follower[],
  manifest: SpriteManifest,
  bounds: { x: number; y: number },
  zoom: Zoom,
  forMachines = false,
): FollowPoint[] {
  return followers.flatMap(({ seatId, who, frame }) => {
    const ops = walkerOps(manifest, who, frame.pose, frame.x, frame.y, frame.bob);
    if (ops.length === 0) return [];
    const top = Math.min(...ops.map((o) => o.y));
    const point: FollowPoint = {
      seatId,
      x: screenEdge(frame.x * TILE + TILE / 2, bounds.x, zoom),
      y: screenEdge(top, bounds.y, zoom),
    };
    if (forMachines) {
      point.still = screenEdge(top + frame.bob, bounds.y, zoom);
      point.feet = screenEdge((frame.y + 1) * TILE, bounds.y, zoom);
    }
    return [point];
  });
}

/** The part of an element `applyFollow` writes (structural, so no DOM types in lib). */
export type FollowEl = { style: { transform: string; visibility: string } };
export type FollowEls = {
  tag: FollowEl;
  bubble?: FollowEl | null;
  bubbleW: number;
  /** The bubble's height and the tag's width, estimated (the emote layout avoids both). */
  bubbleH: number;
  tagW: number;
  /** The status pill (PRE-10) above the tag, and its width (the emote layout avoids it). */
  pill?: FollowEl | null;
  pillW?: number;
  /** The emote badge (PRE-11), placed beside or above the tag like a seated one. */
  emote?: FollowEl | null;
  /** The winner's confetti (GAM-04), at the head point. */
  confetti?: FollowEl | null;
  /** A sitter on a xì dách chair (GAM-16). */
  chair?: ChairSlot;
};

/**
 * A chair sitter's tag and status pill have fixed boxes, drawn with the place names: `tag` is theirs (null: none shows),
 * `pill` null where the pill does not fit. The `tag` element stays hidden; bubble and emote go around the two boxes.
 */
export type ChairSlot = { tag: Rect | null; pill: Rect | null };

const put = (el: FollowEl, x: number | string, y: number) => {
  el.style.transform = `translate3d(${typeof x === "number" ? `${x}px` : x}, ${y}px, 0)`;
  el.style.visibility = "visible";
};

/** The left edge of a `w` wide box centred on `centre`, kept inside the area. */
const leftInside = (centre: number, w: number, areaW: number) =>
  Math.max(0, Math.min(centre - w / 2, areaW - w));

/** The same rule for a -50% translated element, in CSS: `%` in `translate3d` is its own rendered width. */
const centreInside = (centre: number, areaW: number) =>
  `clamp(50%, ${centre}px, calc(${areaW}px - 50%))`;

/**
 * What a follow tag gives way to (GAM-16): a tag (with its pill) that would lie on one of `boxes` is lifted to just
 * above it. A lifted tag also clears `over` (the cards), which alone never lifts one.
 * `screens` (GAM-21): the busy tug-of-war machines. A tag is lifted off them too and, with no room to lift it, goes
 * below the character's feet.
 * `cards` (the 7 x 5 xì dách set): a tag that would lie on one goes below the character's feet, so it stays by its
 * character; only with no room there is it lifted.
 */
export type FollowAvoid = {
  boxes: readonly Rect[];
  over?: readonly Rect[];
  screens?: readonly Rect[];
  cards?: readonly Rect[];
};

const meets = (x: number, w: number, h: number, bottom: number) => (b: Rect) =>
  x < b.x + b.w && b.x < x + w && bottom - h < b.y + b.h && b.y < bottom;

/** The bottom of a tag moved up from `from` past everything in `all`; it may be above the map. */
function liftedBottom(from: number, x: number, w: number, h: number, all: readonly Rect[]): number {
  let bottom = from;
  for (let hit = all.find(meets(x, w, h, bottom)); hit; hit = all.find(meets(x, w, h, bottom))) {
    bottom = hit.y - FOLLOW_GAP;
  }
  return bottom;
}

/** The bottom of the tag: just above the head, or lifted; where it was when there is no room to lift it. */
function tagBottom(y: number, x: number, w: number, h: number, avoid: FollowAvoid): number {
  if (!avoid.boxes.some(meets(x, w, h, y))) return y;
  const all = [...avoid.boxes, ...(avoid.screens ?? []), ...(avoid.over ?? [])];
  const bottom = liftedBottom(y, x, w, h, all);
  return bottom - h >= 0 ? bottom : y;
}

/**
 * The bottom of a tag at a busy machine's screen or at the cards of the set, or null for any other tag. It is judged
 * without the step bob, so it does not jump back and forth while the character walks; `w` is the wider of the tag and
 * its pill.
 */
function keptOffTagBottom(
  p: FollowPoint,
  w: number,
  h: number,
  area: { w: number; h: number },
  avoid: FollowAvoid,
): number | null {
  const screens = avoid.screens ?? [];
  const cards = avoid.cards ?? [];
  const x = leftInside(p.x, w, area.w);
  const rest = (p.still ?? p.y) - FOLLOW_GAP;
  const onCards = cards.some(meets(x, w, h, rest));
  if (!onCards && !screens.some(meets(x, w, h, rest))) return null;
  const all = [...avoid.boxes, ...screens, ...cards, ...(avoid.over ?? [])];
  const lifted = liftedBottom(rest, x, w, h, all);
  const up = lifted - h >= 0 ? lifted : null;
  let below: number | null = null;
  if (p.feet !== undefined) {
    let bottom = p.feet + FOLLOW_GAP + h;
    for (let hit = all.find(meets(x, w, h, bottom)); hit; hit = all.find(meets(x, w, h, bottom))) {
      bottom = hit.y + hit.h + FOLLOW_GAP + h;
    }
    if (bottom <= area.h) below = bottom;
  }
  return onCards ? (below ?? up) : (up ?? below);
}

/**
 * Writes the positions straight to the elements, no React state. The tag is centred (its box carries a -50% / -100%
 * translate) with its bottom just above the head; the status pill sits right above the tag and the bubble above
 * the pill (or the tag). All three are kept inside the area horizontally.
 * Elements without a point are hidden. A tag gives way to `avoid`; the bubble, pill and emote follow the tag.
 */
export function applyFollow(
  els: ReadonlyMap<string, FollowEls>,
  points: readonly FollowPoint[],
  area: { w: number; h: number },
  avoid?: FollowAvoid,
): void {
  const at = new Map(points.map((p) => [p.seatId, p]));
  for (const [seatId, e] of els) {
    const p = at.get(seatId);
    if (!p) {
      e.tag.style.visibility = "hidden";
      if (e.pill) e.pill.style.visibility = "hidden";
      if (e.bubble) e.bubble.style.visibility = "hidden";
      if (e.emote) e.emote.style.visibility = "hidden";
      if (e.confetti) e.confetti.style.visibility = "hidden";
      continue;
    }
    if (e.chair) {
      followChair(e, e.chair, p, area);
      continue;
    }
    // The tag's rect by its estimated width; the pill is centred on it and the emote avoids it.
    const tagX = leftInside(p.x, e.tagW, area.w);
    const headTop = p.y - FOLLOW_GAP;
    const blockH = TAG_H + (e.pill ? FOLLOW_GAP + PILL_H : 0);
    const wide = Math.max(e.tagW, e.pill ? (e.pillW ?? 0) : 0);
    const tagY = avoid
      ? (keptOffTagBottom(p, wide, blockH, area, avoid) ??
        tagBottom(headTop, tagX, e.tagW, blockH, avoid))
      : headTop;
    put(e.tag, centreInside(p.x, area.w), tagY);
    const pillBottom = tagY - TAG_H - FOLLOW_GAP;
    let pillRect: Rect | null = null;
    if (e.pill) {
      const w = e.pillW ?? 0;
      const centre = tagX + e.tagW / 2;
      put(e.pill, centreInside(centre, area.w), pillBottom);
      pillRect = { x: leftInside(centre, w, area.w), y: pillBottom - PILL_H, w, h: PILL_H };
    }
    let bubbleRect: Rect | null = null;
    if (e.bubble) {
      const left = leftInside(p.x, e.bubbleW, area.w);
      // A tag moved below the feet leaves the bubble above the head.
      const over = tagY - blockH > p.y ? headTop : pillRect ? pillRect.y - FOLLOW_GAP : pillBottom;
      const bottom = Math.max(0, over);
      put(e.bubble, left, bottom);
      bubbleRect = { x: left, y: bottom - e.bubbleH, w: e.bubbleW, h: e.bubbleH };
    }
    if (e.confetti) put(e.confetti, p.x, p.y);
    if (e.emote) {
      const r = emoteRect({
        anchor: { x: p.x, y: p.y },
        tag: { x: tagX, y: tagY - TAG_H, w: e.tagW, h: TAG_H },
        pill: pillRect,
        bubble: bubbleRect,
        area,
      });
      put(e.emote, r.x, r.y);
    }
  }
}

/** The bubble, pill, emote and confetti of a chair sitter: above the pill or tag, or above the head where those are
 * not above it (the two lower chairs, and an upper one against the top wall). */
function followChair(
  e: FollowEls,
  { tag, pill }: ChairSlot,
  p: FollowPoint,
  area: { w: number; h: number },
): void {
  if (e.pill) {
    if (pill) put(e.pill, pill.x + pill.w / 2, pill.y + PILL_H);
    else e.pill.style.visibility = "hidden";
  }
  const top = pill ?? tag;
  const over = top !== null && top.y < p.y ? top : null;
  let bubbleRect: Rect | null = null;
  if (e.bubble) {
    const left = leftInside(p.x, e.bubbleW, area.w);
    const bottom = Math.max(0, (over ? over.y : p.y) - FOLLOW_GAP);
    put(e.bubble, left, bottom);
    bubbleRect = { x: left, y: bottom - e.bubbleH, w: e.bubbleW, h: e.bubbleH };
  }
  if (e.confetti) put(e.confetti, p.x, p.y);
  if (e.emote) {
    const r = emoteRect({
      anchor: { x: p.x, y: p.y },
      tag: over ? tag : null,
      pill: over ? pill : null,
      bubble: bubbleRect,
      area,
    });
    put(e.emote, r.x, r.y);
  }
}
