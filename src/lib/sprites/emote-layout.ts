import type { Rect } from "./placement";
import { GAP } from "./tag-layout";

/** The emote badge is a fixed screen box, so it keeps its size at every zoom (D80, PRE-11). */
export const EMOTE_BOX = 28;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));
const hits = (a: Rect, b: Rect) =>
  Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) &&
  Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y);

/**
 * Where the emote badge of one character goes, in overlay px. Candidates in order: centred above the name tag (above
 * the head anchor when no tag is drawn), right of the tag, left of the tag; all clamped inside the area. The first
 * that hits neither the own tag, the own bubble nor an obstacle wins; else the first that hits neither the own tag
 * nor the own bubble; else the first candidate. A chat bubble sits above the tag, so with a bubble the first
 * candidate is skipped. A status pill (PRE-10) sits right above the tag: the badge avoids it too, and "above" then
 * means above the pill.
 */
export function emoteRect({
  anchor,
  tag,
  pill = null,
  bubble,
  obstacles = [],
  area,
}: {
  anchor: { x: number; y: number };
  tag: Rect | null;
  pill?: Rect | null;
  bubble: Rect | null;
  obstacles?: readonly Rect[];
  area: { w: number; h: number };
}): Rect {
  const base: Rect = tag ?? { x: anchor.x, y: anchor.y, w: 0, h: 0 };
  const at = (x: number, y: number): Rect => ({
    x: clamp(Math.round(x), 0, Math.max(0, area.w - EMOTE_BOX)),
    y: clamp(Math.round(y), 0, Math.max(0, area.h - EMOTE_BOX)),
    w: EMOTE_BOX,
    h: EMOTE_BOX,
  });
  const midY = base.y + base.h / 2 - EMOTE_BOX / 2;
  const sides = [at(base.x + base.w + GAP, midY), at(base.x - GAP - EMOTE_BOX, midY)];
  const above = at(base.x + base.w / 2 - EMOTE_BOX / 2, (pill ?? base).y - GAP - EMOTE_BOX);
  const candidates = bubble ? sides : [above, ...sides];
  const own = [tag, pill, bubble].filter((r): r is Rect => r !== null);
  return (
    candidates.find((c) => ![...own, ...obstacles].some((o) => hits(c, o))) ??
    candidates.find((c) => !own.some((o) => hits(c, o))) ??
    candidates[0]!
  );
}
