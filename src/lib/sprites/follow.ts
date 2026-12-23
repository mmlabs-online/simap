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
export type FollowPoint = { seatId: string; x: number; y: number };

/** Gap between the head and the tag, and between the tag and the bubble (px). */
export const FOLLOW_GAP = 2;

/** The centre x and head top of each follower, in screen px (bounds offset and zoom applied). */
export function followPoints(
  followers: readonly Follower[],
  manifest: SpriteManifest,
  bounds: { x: number; y: number },
  zoom: Zoom,
): FollowPoint[] {
  return followers.flatMap(({ seatId, who, frame }) => {
    const ops = walkerOps(manifest, who, frame.pose, frame.x, frame.y, frame.bob);
    if (ops.length === 0) return [];
    return [
      {
        seatId,
        x: screenEdge(frame.x * TILE + TILE / 2, bounds.x, zoom),
        y: screenEdge(Math.min(...ops.map((o) => o.y)), bounds.y, zoom),
      },
    ];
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
};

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
 * Writes the positions straight to the elements, no React state. The tag is centred (its box carries a -50% / -100%
 * translate) with its bottom just above the head; the status pill sits right above the tag and the bubble above
 * the pill (or the tag). All three are kept inside the area horizontally.
 * Elements without a point are hidden.
 */
export function applyFollow(
  els: ReadonlyMap<string, FollowEls>,
  points: readonly FollowPoint[],
  area: { w: number; h: number },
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
    const tagY = p.y - FOLLOW_GAP;
    put(e.tag, centreInside(p.x, area.w), tagY);
    // The tag's rect by its estimated width; the pill is centred on it and the emote avoids it.
    const tagX = leftInside(p.x, e.tagW, area.w);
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
      const bottom = Math.max(0, pillRect ? pillRect.y - FOLLOW_GAP : pillBottom);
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
