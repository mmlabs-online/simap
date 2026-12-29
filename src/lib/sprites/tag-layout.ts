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

/** Status pill above a tag (PRE-10, D172): fixed height, 12 px icon + 4 px gap + 2x8 px padding around the label. */
export const PILL_H = 18;
export const PILL_PAD = 32;
/** Icon-only pill (8 px padding each side + 12 px icon), used before anything would overlap. */
export const PILL_COMPACT_W = 28;

/** `ax`/`ay`: the character's head anchor in overlay px (centre x, top of the art); the tag sits above it.
 * `pillW`: width of the status pill that sits above the tag (none without a status). */
export type TagSeat = { id: string; ax: number; ay: number; text: string; pillW?: number };
export type PlacedPill = { left: number; top: number; width: number; compact: boolean };
export type PlacedTag = {
  id: string;
  left: number;
  top: number;
  width: number;
  truncated: boolean;
  pill: PlacedPill | null;
};

/** Width of a pill with this (lower-case) label: code points, no cap (the labels are fixed). */
export const pillWidth = (label: string) => [...label].length * CHAR_W + PILL_PAD;

/** Estimated width of a tag: code points of the NFC text, capped at `TAG_MAX` (then the text truncates). */
export function tagWidth(text: string): { width: number; truncated: boolean } {
  const raw = [...text.normalize("NFC")].length * CHAR_W + TAG_PAD;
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
 * A seat with a status pill places a block: the pill is centred on its tag, `GAP` above it. The full pill is tried
 * first, then the icon-only pill, before the tag gives up its row.
 * The first that hits no placed tag or pill, no obstacle and no minimum slot reserved for a later seat wins (else the
 * first that hits no placed tag and no obstacle). In an impossibly dense layout the truncated candidate with
 * the least overlap is used, so a tag never loses its text.
 * `table` (GAM-16: the label, button and cards of a round) are obstacles too. Only when they are what leaves no place
 * above, and the least covered one there is more than a tenth covered, the tag goes to a free place below.
 */
export function layoutTags({
  seats,
  area,
  obstacles = [],
  table = [],
}: {
  seats: readonly TagSeat[];
  area: { w: number; h: number };
  obstacles?: readonly Rect[];
  table?: readonly Rect[];
}): PlacedTag[] {
  const taken: Rect[] = [...obstacles, ...table];
  const rect = (x: number, y: number, w: number, h: number, minY = 0): Rect => ({
    x: clamp(Math.round(x), 0, Math.max(0, area.w - w)),
    y: clamp(Math.round(y), minY, Math.max(0, area.h - h)),
    w,
    h,
  });
  const overlap = (r: Rect, others: readonly Rect[]) =>
    others.reduce(
      (sum, t) =>
        sum +
        Math.max(0, Math.min(r.x + r.w, t.x + t.w) - Math.max(r.x, t.x)) *
          Math.max(0, Math.min(r.y + r.h, t.y + t.h) - Math.max(r.y, t.y)),
      0,
    );
  type Cand = { tag: Rect; pill: Rect | null; compact: boolean };
  const block = (c: Cand) => (c.pill ? [c.tag, c.pill] : [c.tag]);
  const hits = (c: Cand, others: readonly Rect[]) =>
    block(c).reduce((sum, r) => sum + overlap(r, others), 0);
  const pillFor = (tag: Rect, pillW: number | undefined, compact: boolean): Rect | null => {
    if (!pillW) return null;
    const w = compact ? PILL_COMPACT_W : pillW;
    return rect(tag.x + tag.w / 2 - w / 2, tag.y - GAP - PILL_H, w, PILL_H);
  };
  // Row-0 minimum slot of every seat (tag and compact pill): a tag that is not placed yet keeps this slot free for it.
  const slots = seats.map((o) => {
    const w = Math.min(tagWidth(o.text).width, TAG_SHORT);
    const tag = rect(o.ax - w / 2, o.ay - GAP - TAG_H, w, TAG_H, o.pillW ? PILL_H + GAP : 0);
    const pill = pillFor(tag, o.pillW, true);
    return pill ? [tag, pill] : [tag];
  });

  return seats.map((s, i) => {
    const full = tagWidth(s.text);
    const short = Math.min(full.width, TAG_SHORT);
    const step = TAG_H + GAP + (s.pillW ? PILL_H + GAP : 0);
    const base = s.ay - GAP - TAG_H;
    const minY = s.pillW ? PILL_H + GAP : 0;
    const at = (row: number, w: number, compact: boolean): Cand[] =>
      [s.ax - w / 2, s.ax - TAG_H, s.ax - w + TAG_H, s.ax - EDGE, s.ax - w + EDGE].map((x) => {
        const tag = rect(x, base - row * step, w, TAG_H, minY);
        return { tag, pill: pillFor(tag, s.pillW, compact), compact };
      });
    const tries: [number, number][] = [
      [0, full.width],
      [1, full.width],
      [0, short],
      [1, short],
      [2, full.width],
      [2, short],
    ];
    const candidates = [false, true]
      .slice(0, s.pillW ? 2 : 1)
      .flatMap((compact) => tries.flatMap(([row, w]) => at(row, w, compact)));
    const reserved = slots.slice(i + 1).flat();
    let r =
      candidates.find((c) => hits(c, taken) === 0 && hits(c, reserved) === 0) ??
      candidates.find((c) => hits(c, taken) === 0);
    if (!r) {
      const forced = candidates.filter((c) => c.tag.w === short && (!c.pill || c.compact));
      r = forced.reduce((best, c) => (hits(c, taken) < hits(best, taken) ? c : best), forced[0]);
      const others = taken.filter((t) => !table.includes(t));
      if (hits(r, taken) > (short * TAG_H) / 10 && candidates.some((c) => hits(c, others) === 0)) {
        const below = [false, true]
          .slice(0, s.pillW ? 2 : 1)
          .flatMap((compact) =>
            [-1, -2, -3].flatMap((row) => [full.width, short].flatMap((w) => at(row, w, compact))),
          );
        r =
          below.find((c) => hits(c, taken) === 0 && hits(c, reserved) === 0) ??
          below.find((c) => hits(c, taken) === 0) ??
          r;
      }
    }
    taken.push(...block(r));
    return {
      id: s.id,
      left: r.tag.x,
      top: r.tag.y,
      width: r.tag.w,
      truncated: full.truncated || r.tag.w < full.width,
      pill: r.pill ? { left: r.pill.x, top: r.pill.y, width: r.pill.w, compact: r.compact } : null,
    };
  });
}
