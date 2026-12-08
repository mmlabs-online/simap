import type { Rect } from "./placement";

/** Always-visible name tags of the presence view (D80): positions in overlay pixels, no overlap. Pure, no text measuring. */
export const TAG_H = 22;
export const CHAR_W = 7;
/** Padding, marker and gap inside a tag. */
export const TAG_PAD = 34;
export const TAG_MAX = 160;
export const TAG_MIN = 48;
export const GAP = 2;
/** Smallest part of a tag that must stay beside the anchor when the tag is shifted to its extreme. */
const EDGE = 8;

/** Width of a tag that had to be truncated to fit (the full name is in the hover/focus tag, D80). */
export const TAG_SHORT = 64;

/** Extra width of a tag that carries a status icon (PRE-10): 12 px icon + 4 px gap. */
export const STATUS_W = 16;

/** `ax`/`ay`: the character's head anchor in overlay px (centre x, top of the art); the tag sits above it. */
export type TagSeat = { id: string; ax: number; ay: number; text: string; extra?: number };
export type PlacedTag = {
  id: string;
  left: number;
  top: number;
  width: number;
  truncated: boolean;
};

/** Estimated width of a tag: code points of the NFC text, capped at `TAG_MAX` (then the text truncates). */
export function tagWidth(text: string, extra = 0): { width: number; truncated: boolean } {
  const raw = [...text.normalize("NFC")].length * CHAR_W + TAG_PAD + extra;
  return { width: Math.min(TAG_MAX, raw), truncated: raw > TAG_MAX };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));

/** The open tag button of a desk (D77): centred on the desk, clamped inside the area. */
export function openTagRect(
  seat: { left: number; top: number; w: number; h: number },
  area: { w: number; h: number },
  text: string,
): Rect {
  const w = tagWidth(text).width;
  return {
    x: clamp(Math.round(seat.left + seat.w / 2 - w / 2), 0, Math.max(0, area.w - w)),
    y: clamp(Math.round(seat.top + seat.h / 2 - TAG_H / 2), 0, Math.max(0, area.h - TAG_H)),
    w,
    h: TAG_H,
  };
}

/**
 * Places one tag per seat, in the given (reading) order, centred above the character's head (D80). Candidates: centred
 * on the anchor, then shifted either way, in rows stacking upward; full width first, then `TAG_SHORT`.
 * The first that hits no placed tag, no obstacle and no minimum slot reserved for a later seat wins (else the first
 * that hits no placed tag and no obstacle). In an impossibly dense layout the truncated candidate with
 * the least overlap is used, so a tag never loses its text.
 */
export function layoutTags({
  seats,
  area,
  obstacles = [],
}: {
  seats: readonly TagSeat[];
  area: { w: number; h: number };
  obstacles?: readonly Rect[];
}): PlacedTag[] {
  const taken: Rect[] = [...obstacles];
  const rect = (x: number, y: number, w: number): Rect => ({
    x: clamp(Math.round(x), 0, Math.max(0, area.w - w)),
    y: clamp(Math.round(y), 0, Math.max(0, area.h - TAG_H)),
    w,
    h: TAG_H,
  });
  const overlapWith = (r: Rect, others: readonly Rect[]) =>
    others.reduce(
      (sum, t) =>
        sum +
        Math.max(0, Math.min(r.x + r.w, t.x + t.w) - Math.max(r.x, t.x)) *
          Math.max(0, Math.min(r.y + r.h, t.y + t.h) - Math.max(r.y, t.y)),
      0,
    );
  // Row-0 minimum slot of every seat: a tag that is not placed yet keeps this slot free for it.
  const slots = seats.map((o) => {
    const w = Math.min(tagWidth(o.text, o.extra).width, TAG_SHORT);
    return rect(o.ax - w / 2, o.ay - GAP - TAG_H, w);
  });

  return seats.map((s, i) => {
    const full = tagWidth(s.text, s.extra);
    const short = Math.min(full.width, TAG_SHORT);
    const step = TAG_H + GAP;
    const base = s.ay - GAP - TAG_H;
    const at = (row: number, w: number) =>
      [s.ax - w / 2, s.ax - TAG_H, s.ax - w + TAG_H, s.ax - EDGE, s.ax - w + EDGE].map((x) =>
        rect(x, base - row * step, w),
      );
    const tries: [number, number][] = [
      [0, full.width],
      [1, full.width],
      [0, short],
      [1, short],
      [2, full.width],
      [2, short],
    ];
    const candidates = tries.flatMap(([row, w]) => at(row, w));
    const reserved = slots.slice(i + 1);
    let r =
      candidates.find((c) => overlapWith(c, taken) === 0 && overlapWith(c, reserved) === 0) ??
      candidates.find((c) => overlapWith(c, taken) === 0);
    if (!r) {
      const forced = candidates.filter((c) => c.w === short);
      r = forced.reduce(
        (best, c) => (overlapWith(c, taken) < overlapWith(best, taken) ? c : best),
        forced[0],
      );
    }
    taken.push(r);
    return {
      id: s.id,
      left: r.x,
      top: r.y,
      width: r.w,
      truncated: full.truncated || r.w < full.width,
    };
  });
}
