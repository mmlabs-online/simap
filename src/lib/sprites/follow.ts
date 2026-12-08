import type { SpriteManifest } from "./types";
import type { Zoom } from "./layout";
import { TILE } from "./placement";
import { TAG_H } from "./tag-layout";
import { walkerOps, type Who, type WalkFrame } from "./walk";
import { screenEdge } from "./zoom";

/** A character that is off its seat: the name tag and bubble follow it (PRE-06, PRE-09). */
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
export type FollowEls = { tag: FollowEl; bubble?: FollowEl | null; bubbleW: number };

const put = (el: FollowEl, x: number, y: number) => {
  el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  el.style.visibility = "visible";
};

/**
 * Writes the positions straight to the elements, no React state. The tag is centred (its box carries a -50% / -100%
 * translate) with its bottom just above the head; the bubble sits above the tag, kept inside the area.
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
      if (e.bubble) e.bubble.style.visibility = "hidden";
      continue;
    }
    const tagY = p.y - FOLLOW_GAP;
    put(e.tag, p.x, tagY);
    if (e.bubble) {
      const left = Math.max(0, Math.min(p.x - e.bubbleW / 2, area.w - e.bubbleW));
      put(e.bubble, left, Math.max(0, tagY - TAG_H - FOLLOW_GAP));
    }
  }
}
