/**
 * The cards of a xì dách round on its table on the room map (GAM-16): where each hand lies and how it is painted.
 * Everything is in footprint px: room px from the top left corner of the table's footprint (3 x 2 tiles of the old
 * table, so the headroom row of its art has negative y; 7 x 5 of the set). Pure code.
 */
import { XIDACH_HEADROOM } from "@/lib/sprites/xidach";
import type { Occluder } from "@/lib/sprites/depth";
import type { Rect } from "@/lib/sprites/placement";
import {
  BADGE_COLOURS,
  CARD_FONT,
  CARD_H,
  CARD_MAP_W,
  CARD_STEP,
  CARD_W,
  paintCard,
} from "./card-art";
import type { Card, Result } from "./rules";
import type { SceneHand, XidachScene } from "./scene";

export const CARD_MAP_H = (CARD_MAP_W * CARD_H) / CARD_W;
/** The old table's sprite box, which holds every card. */
export const XIDACH_ART = { x: 0, y: -XIDACH_HEADROOM, w: 96, h: 64 + XIDACH_HEADROOM } as const;
/** The same of the set's table top: columns 1 to 5, rows 1 to 3. */
export const XIDACH_LARGE_ART = {
  x: 32,
  y: 32 - XIDACH_HEADROOM,
  w: 160,
  h: 96 + XIDACH_HEADROOM,
} as const;

/** Between the backs of a stack: the edges show the count. */
const STACK_STEP = 3;
/** Five backs. */
const STACK_W = CARD_MAP_W + 4 * STACK_STEP;
/** A hand at the reveal: five fanned faces. */
const HAND_W = CARD_MAP_W + 4 * CARD_STEP;

/**
 * On the set each place has one box, before and at the reveal, on the table top in front of its chair: the banker, then
 * seats 1 to 6. A hand is placed by its seat number, as its chair is.
 */
export const XIDACH_LARGE_BOXES: readonly Rect[] = [
  [89, 38],
  [38, 38],
  [140, 38],
  [38, 68],
  [140, 68],
  [57, 90],
  [121, 90],
].map(([x, y]) => ({ x: x!, y: y!, w: HAND_W, h: CARD_MAP_H }));

const BEFORE = {
  banker: { x: 35, y: -16 },
  player: (i: number) => ({ x: 5 + 30 * (i % 3), y: 6 + 22 * Math.floor(i / 3) }),
};
const REVEAL = {
  banker: { x: 25, y: -16 },
  player: (i: number) => ({ x: 1 + 48 * (i % 2), y: 4 + 20 * Math.floor(i / 2) }),
};

/** A round badge: the seat digit (null = the banker) or the result mark. */
export type Badge = { x: number; y: number; r: number };

export type TablePlace = {
  /** Null = the banker. */
  seat: number | null;
  /** Left to right; null = a back. */
  cards: { card: Card | null; x: number; y: number }[];
  disc: Badge;
  mark?: Badge & { result: Result };
  /** All of it. */
  box: Rect;
};

const around = (b: Badge): Rect => ({ x: b.x - b.r, y: b.y - b.r, w: 2 * b.r, h: 2 * b.r });

function boxOf(rects: Rect[]): Rect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    w: Math.max(...rects.map((r) => r.x + r.w)) - x,
    h: Math.max(...rects.map((r) => r.y + r.h)) - y,
  };
}

const place = (p: Omit<TablePlace, "box">): TablePlace => ({
  ...p,
  box: boxOf([
    ...p.cards.map((c) => ({ x: c.x, y: c.y, w: CARD_MAP_W, h: CARD_MAP_H })),
    around(p.disc),
    ...(p.mark ? [around(p.mark)] : []),
  ]),
});

/** A stack of backs in the middle of its slot, the digit on the front card. */
function stack(at: { x: number; y: number }, seat: number | null, count: number): TablePlace {
  const width = count === 0 ? 0 : CARD_MAP_W + (count - 1) * STACK_STEP;
  const left = at.x + (STACK_W - width) / 2;
  const cards = Array.from({ length: count }, (_, i) => ({
    card: null,
    x: left + i * STACK_STEP,
    y: at.y,
  }));
  const front = cards.at(-1);
  const x = front ? front.x + CARD_MAP_W / 2 : at.x + STACK_W / 2;
  return place({ seat, cards, disc: { x, y: at.y + CARD_MAP_H / 2, r: 5 } });
}

/**
 * A fanned hand of faces. The badges go beside it; a five-card hand fills its place, so they go in the strip of its
 * last card that no rank or suit uses.
 */
function faces(
  at: { x: number; y: number },
  seat: number | null,
  cards: readonly Card[],
  result: Result | undefined,
): TablePlace {
  const placed = cards.map((card, i) => ({ card, x: at.x + i * CARD_STEP, y: at.y }));
  const end = (placed.at(-1)?.x ?? at.x) + CARD_MAP_W;
  const beside = end + 8 <= at.x + HAND_W;
  const r = beside ? 4 : 2.9;
  const x = beside ? end + 4 : end - r;
  return place({
    seat,
    cards: placed,
    disc: { x, y: at.y + 4.8, r },
    ...(result && { mark: { x, y: at.y + 14.6, r, result } }),
  });
}

/** The banker first, then the players in seat order. */
export function tablePlaces(scene: XidachScene, large = false): TablePlace[] {
  const reveal = scene.phase === "finished";
  const old = reveal ? REVEAL : BEFORE;
  /** A stack lies in the middle of its box; a fanned hand starts at its left edge. */
  const inBox = (seat: number) => {
    const b = XIDACH_LARGE_BOXES[seat]!;
    return { x: reveal ? b.x : b.x + (b.w - STACK_W) / 2, y: b.y };
  };
  const hand = (where: { x: number; y: number }, seat: number | null, h: SceneHand, r?: Result) =>
    reveal ? faces(where, seat, h.cards ?? [], r) : stack(where, seat, h.cardCount);
  return [
    hand(large ? inBox(0) : old.banker, null, scene.banker),
    ...scene.players.map((p, i) =>
      hand(large ? inBox(p.seat) : old.player(i), p.seat, p, p.result),
    ),
  ];
}

/** A 7 x 5 set is this wide in room px; the old table is 3 tiles. */
export const XIDACH_LARGE_W = 7 * 32;

/**
 * Where the cards of a placed table lie (`area`, its footprint, which every card box is measured from) and the depth
 * line of the table itself (`line`): the bottom edge of the old table, of the table top on the set.
 */
export function cardTable(table: Rect): { area: Rect; line: number; large?: true } {
  if (table.w !== XIDACH_LARGE_W) return { area: table, line: table.y + table.h };
  return { area: table, line: table.y + 4 * 32, large: true };
}

/** The boxes no name tag is moved onto, room px: the old table's art, or the seven places of the set. */
export function cardBoxes(table: Rect): Rect[] {
  const { area, large } = cardTable(table);
  return (large ? XIDACH_LARGE_BOXES : [XIDACH_ART]).map((b) => ({
    ...b,
    x: area.x + b.x,
    y: area.y + b.y,
  }));
}

/** A character behind the table is cut at the cards above it, the banker's row over the table art too. */
export function cardOccluders(scene: XidachScene, table: Rect): Occluder[] {
  const { area, line, large } = cardTable(table);
  return tablePlaces(scene, large).map((p) => ({
    baseY: line,
    op: {
      type: "placeholder",
      layer: "furniture",
      x: area.x + p.box.x,
      y: area.y + p.box.y,
      w: p.box.w,
      h: p.box.h,
    },
  }));
}

/** Tick, cross and equals, as lines in a box of -1 to 1: they differ in shape, not only in colour. */
export const MARK_LINES: Record<Result, readonly (readonly [number, number][])[]> = {
  win: [
    [
      [-0.55, 0],
      [-0.15, 0.4],
      [0.55, -0.4],
    ],
  ],
  lose: [
    [
      [-0.45, -0.45],
      [0.45, 0.45],
    ],
    [
      [0.45, -0.45],
      [-0.45, 0.45],
    ],
  ],
  tie: [
    [
      [-0.5, -0.25],
      [0.5, -0.25],
    ],
    [
      [-0.5, 0.25],
      [0.5, 0.25],
    ],
  ],
};

export type TableCtx = Parameters<typeof paintCard>[0] &
  Pick<CanvasRenderingContext2D, "arc" | "moveTo" | "lineTo"> & {
    lineCap: string;
    lineJoin: string;
  };

function circle(ctx: TableCtx, b: Badge, fill: string): void {
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r, 0, 2 * Math.PI);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = BADGE_COLOURS.ink;
  ctx.stroke();
}

/**
 * Paints the places on a context whose unit is one footprint px. `detail` is off below zoom 1, where a digit or a mark
 * would be noise; the label and the list say it at every zoom.
 */
export function paintTable(
  ctx: TableCtx,
  places: readonly TablePlace[],
  o: { detail: boolean; bankerMark: string },
): void {
  for (const p of places) {
    for (const c of p.cards) paintCard(ctx, c.card, c.x, c.y, CARD_MAP_W);
    circle(ctx, p.disc, p.seat === null ? BADGE_COLOURS.banker : BADGE_COLOURS.seat);
    if (o.detail) {
      ctx.fillStyle = BADGE_COLOURS.ink;
      ctx.font = `700 ${p.disc.r * 1.6}px ${CARD_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const text = p.seat === null ? o.bankerMark : String(p.seat);
      ctx.fillText(text, p.disc.x, p.disc.y + p.disc.r * 0.08, p.disc.r * 1.6);
    }
    if (o.detail && p.mark) {
      const { x, y, r, result } = p.mark;
      circle(ctx, p.mark, BADGE_COLOURS[result]);
      ctx.beginPath();
      for (const line of MARK_LINES[result]) {
        line.forEach(([dx, dy], i) => ctx[i === 0 ? "moveTo" : "lineTo"](x + dx * r, y + dy * r));
      }
      ctx.lineWidth = r * 0.34;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = BADGE_COLOURS.ink;
      ctx.stroke();
    }
  }
}
