/** Where the label and the button of a xì dách table go on the room map (GAM-16), in screen px. Pure code. */
import type { Zoom } from "./layout";
import type { Rect } from "./placement";
import { XIDACH_HEADROOM } from "./xidach";
import { canvasSize, screenRect } from "./zoom";

export const XIDACH_LABEL = { w: 200, h: 36 } as const;
export const XIDACH_BUTTON = { w: 104, h: 44 } as const;
const GAP = 4;

/** A box on the map's canvas, in screen px. */
export type Box = { x: number; y: number; w: number; h: number };

export type XidachPlaces = { label: Box | null; button: Box | null };

const area = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/**
 * Covering a card or the button costs this many times covering a chair or a name: in effect they go last (SIM-304.1
 * sweep).
 */
const CARD_COST = 1000;

/**
 * The button lies on the middle of the table, where everyone looks. The label stays in the map and covers neither the
 * table, anything in `avoid`, nor the button, else it goes where it covers least: above the table comes first, also
 * moved sideways by up to the table's width; then under the table, or lifted over what is in the way. `table` is the
 * footprint in room px.
 */
export function xidachPlaces(
  table: Rect,
  bounds: Rect,
  zoom: Zoom,
  o: {
    label: boolean;
    button: boolean;
    avoid?: readonly Box[];
    /** What to keep off instead of the footprint and its headroom, screen px: the 7 x 5 set and the names above it. */
    art?: Box;
    /**
     * Given for the set only. The places inside `art` where cards lie, covered last of all when nothing is free; empty
     * while no card is dealt.
     */
    cards?: readonly Box[];
  },
): XidachPlaces {
  const s = screenRect(
    { ...table, y: table.y - XIDACH_HEADROOM, h: table.h + XIDACH_HEADROOM },
    bounds,
    zoom,
  );
  const art: Box = o.art ?? { x: s.left, y: s.top, w: s.width, h: s.height };
  const cards = o.cards ?? [];
  const canvas = canvasSize(bounds, zoom);
  const avoid = o.avoid ?? [];
  const lw = Math.min(XIDACH_LABEL.w, canvas.w);
  const bw = Math.min(XIDACH_BUTTON.w, canvas.w);
  const lh = XIDACH_LABEL.h;
  const bh = XIDACH_BUTTON.h;
  const fit = (centre: number, top: number, w: number, h: number): Box => ({
    x: Math.round(Math.max(0, Math.min(centre - w / 2, canvas.w - w))),
    y: Math.round(Math.max(0, Math.min(top, canvas.h - h))),
    w,
    h,
  });
  const top = screenRect(table, bounds, zoom);
  let by = top.top + top.height / 2 - bh / 2;
  // A map too low for the label on either side of the middle: the button gives way to it.
  if (o.label && Math.max(by, canvas.h - by - bh) < lh + GAP) by = lh + GAP;
  const button = o.button ? fit(top.left + top.width / 2, by, bw, bh) : null;
  if (!o.label) return { label: null, button };

  const middle = art.x + art.w / 2;
  const tops = [
    art.y - GAP - lh,
    art.y + art.h + GAP,
    ...avoid.filter((a) => a.y < art.y + art.h).map((a) => Math.min(art.y, a.y) - GAP - lh),
    ...avoid.map((a) => a.y + a.h + GAP),
  ];
  // Just over and just under the cards or the button, for a map with no room beside the set.
  const keep = button ? [...cards, button] : cards;
  if (keep.length > 0) {
    tops.push(
      Math.min(...keep.map((c) => c.y)) - GAP - lh,
      Math.max(...keep.map((c) => c.y + c.h)) + GAP,
    );
  }
  const centres = [middle, ...avoid.flatMap((a) => [a.x - GAP - lw / 2, a.x + a.w + GAP + lw / 2])];
  const blocked = [art, ...avoid];
  let best: { label: Box; cost: number; far: number } | null = null;
  for (const centre of centres) {
    for (const [i, y] of tops.entries()) {
      const label = fit(centre, y, lw, lh);
      let cost = 0;
      for (const b of blocked) cost += area(label, b);
      for (const k of keep) cost += area(label, k) * CARD_COST;
      // How far from the usual place: leaving the top counts as one table width.
      const far = Math.abs(centre - middle) + (i === 0 ? 0 : art.w);
      if (!best || cost < best.cost || (cost === best.cost && far < best.far)) {
        best = { label, cost, far };
      }
    }
  }
  return { label: best!.label, button };
}
