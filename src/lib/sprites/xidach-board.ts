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
 * Covering a card costs this many times covering a chair or a name: in effect a card goes last (SIM-304.1 sweep). On the
 * set the label and the button lying on each other costs as much.
 */
const CARD_COST = 1000;

/**
 * An arrangement that stays in the map and covers neither the table, anything in `avoid`, nor each other, else the one
 * that covers least. Above the table (the button over the label) comes first, also moved sideways by up to the table's
 * width; then the label under the table, both under it, or lifted over what is in the way. `table` is the footprint
 * in room px.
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
  const lh = o.label ? XIDACH_LABEL.h : 0;
  const bh = o.button ? XIDACH_BUTTON.h : 0;
  const between = o.label && o.button ? GAP : 0;
  const middle = art.x + art.w / 2;
  const under = art.y + art.h + GAP;
  /** Label and button tops for a stack whose lowest edge is `bottom`, the button on top. */
  const above = (bottom: number) => ({
    label: bottom - lh,
    button: bottom - lh - between - bh,
  });
  const tops = [
    above(art.y - GAP),
    { label: under, button: art.y - GAP - bh },
    { label: under + bh + between, button: under },
    ...avoid.filter((a) => a.y < art.y + art.h).map((a) => above(Math.min(art.y, a.y) - GAP)),
    ...avoid.map((a) => ({ label: a.y + a.h + GAP + bh + between, button: a.y + a.h + GAP })),
  ];
  if (cards.length > 0) {
    // Just over and just under the cards, for a map with no room beside the set.
    const top = Math.min(...cards.map((c) => c.y)) - GAP;
    const bottom = Math.max(...cards.map((c) => c.y + c.h)) + GAP;
    tops.push({ label: top - lh, button: bottom }, { label: bottom, button: top - bh });
  }
  const centres = [
    middle,
    ...avoid.flatMap((a) => [a.x - GAP - lw / 2, a.x + a.w + GAP + lw / 2]),
    ...avoid.flatMap((a) => [a.x - GAP - bw / 2, a.x + a.w + GAP + bw / 2]),
  ];
  const fit = (centre: number, top: number, w: number, h: number): Box => ({
    x: Math.round(Math.max(0, Math.min(centre - w / 2, canvas.w - w))),
    y: Math.round(Math.max(0, Math.min(top, canvas.h - h))),
    w,
    h,
  });
  const blocked = [art, ...avoid];
  let best: { places: XidachPlaces; cost: number; far: number } | null = null;
  for (const centre of centres) {
    for (const [i, top] of tops.entries()) {
      const label = o.label ? fit(centre, top.label, lw, lh) : null;
      const button = o.button ? fit(centre, top.button, bw, bh) : null;
      let cost = label && button ? area(label, button) * (o.cards ? CARD_COST : 4) : 0;
      for (const b of blocked)
        cost += (label ? area(label, b) : 0) + (button ? area(button, b) : 0);
      for (const c of cards)
        cost += ((label ? area(label, c) : 0) + (button ? area(button, c) : 0)) * CARD_COST;
      // How far from the usual place: leaving the top counts as one table width.
      const far = Math.abs(centre - middle) + (i === 0 ? 0 : art.w);
      if (!best || cost < best.cost || (cost === best.cost && far < best.far)) {
        best = { places: { label, button }, cost, far };
      }
    }
  }
  return best!.places;
}
