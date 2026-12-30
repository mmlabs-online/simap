/**
 * Xì dách cards (GAM-13, GAM-16): ordinary vector playing cards, not pixel art. The geometry and suit paths here are
 * shared by the SVG card of the sheets and the canvas card of the map. Pure data.
 */
import type { Card, Rank, Suit } from "./rules";

/** Card units: every coordinate below is in this box, 5:7 like a real card. */
export const CARD_W = 50;
export const CARD_H = 70;
export const CARD_RADIUS = 5;

/** Card widths in CSS px: multiples of 5, so the 5:7 height is whole. Your own hand of two or three, and the art demo. */
export const CARD_SHEET_W = 65;
/** Your own hand of four or five, overlapped, so the total stays beside it. */
export const CARD_SHEET_TIGHT_W = 45;
/** The other hands, in their two-line rows. */
export const CARD_SHEET_ROW_W = 25;
/** Map card width in room px, and left edge to left edge of fanned cards in one hand. */
export const CARD_MAP_W = 14;
export const CARD_STEP = 8;

export const CARD_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

export const CARD_COLOURS = {
  paper: "#ffffff",
  edge: "#8a93a3",
  black: "#15181e",
  red: "#d0121f",
  back: "#2f55a8",
  backLine: "#ffffff",
} as const;

/** The badges beside the hands on the map: the seat digit, the banker and the three results. */
export const BADGE_COLOURS = {
  seat: CARD_COLOURS.black,
  banker: "#8a5300",
  win: "#0b7a34",
  lose: CARD_COLOURS.red,
  tie: "#5b6575",
  ink: CARD_COLOURS.paper,
} as const;

/** Suit shapes in a 100 x 100 box. Path data, never the Unicode characters (some systems draw those as emoji). */
export const SUIT_PATHS: Record<Suit, string> = {
  S: "M50 4C62 22 95 40 95 63C95 75 86 82 75 82C66 82 58 78 54 71C54 82 58 90 68 96L32 96C42 90 46 82 46 71C42 78 34 82 25 82C14 82 5 75 5 63C5 40 38 22 50 4Z",
  H: "M50 94C24 72 3 54 3 31C3 16 14 6 28 6C38 6 46 12 50 22C54 12 62 6 72 6C86 6 97 16 97 31C97 54 76 72 50 94Z",
  D: "M50 3C61 20 73 35 88 50C73 65 61 80 50 97C39 80 27 65 12 50C27 35 39 20 50 3Z",
  // Three round lobes, a filled middle and the stem, all wound the same way so the overlaps stay solid.
  C: "M50 3a22 22 0 1 1 0 44a22 22 0 1 1 0-44ZM26 38a22 22 0 1 1 0 44a22 22 0 1 1 0-44ZM74 38a22 22 0 1 1 0 44a22 22 0 1 1 0-44ZM50 36L68 62L32 62ZM45 56L55 56C55 76 59 88 68 97L32 97C41 88 45 76 45 56Z",
};

/** A rank, centred on x with its baseline at y; `maxWidth` squeezes a wider text into that room. */
export type RankMark = { text: Rank; x: number; y: number; size: number; maxWidth?: number };
/** A suit centred on (x, y), `size` wide and high. */
export type SuitMark = { x: number; y: number; size: number };

export type CardFace = {
  suit: Suit;
  ink: string;
  rank: RankMark;
  marks: readonly SuitMark[];
};

/**
 * `full` (sheets): rank and small suit top left, one large suit lower right. `mini` (map): a large rank over a large
 * suit, both in the left 30 units, which stay visible when the next card of a fanned hand covers the rest.
 */
export type CardVariant = "full" | "mini";

export function cardFace(card: Card, variant: CardVariant): CardFace {
  const text = card.slice(0, -1) as Rank;
  const suit = card.slice(-1) as Suit;
  const ink = suit === "H" || suit === "D" ? CARD_COLOURS.red : CARD_COLOURS.black;
  const ten = text === "10";
  if (variant === "mini") {
    // Every rank is held to the strip, so a wide font (Windows, macOS) cannot run under the next card.
    const rank = { text, x: 15, y: 33, size: 36, maxWidth: 25 };
    return { suit, ink, rank, marks: [{ x: 15, y: 51, size: 26 }] };
  }
  const rank = { text, x: 14, y: 24, size: 25, ...(ten && { maxWidth: 21 }) };
  return {
    suit,
    ink,
    rank,
    marks: [
      { x: 14, y: 35, size: 15 },
      { x: 31, y: 51, size: 30 },
    ],
  };
}

/** The back: a framed blue panel with a diamond lattice and a centre diamond. */
export const CARD_BACK = {
  panel: { x: 5, y: 5, w: 40, h: 60, r: 3 },
  lattice: [15, 25, 35, 45, 55]
    .map((y) => `M5 ${y}L${Math.min(45, 70 - y)} ${Math.min(65, y + 40)}`)
    .concat([15, 25, 35].map((x) => `M${x} 5L45 ${50 - x}`))
    .concat(
      [15, 25, 35, 45, 55].map((y) => `M45 ${y}L${Math.max(5, y - 20)} ${Math.min(65, y + 40)}`),
    )
    .concat([15, 25, 35].map((x) => `M${x} 5L5 ${x}`))
    .join(""),
  centre: { x: 25, y: 35, size: 28 },
} as const;

type Ctx = Pick<
  CanvasRenderingContext2D,
  "save" | "restore" | "translate" | "scale" | "beginPath" | "roundRect" | "fillText"
> & {
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  font: string;
  textAlign: string;
  textBaseline: string;
  fill(path?: Path2D): void;
  stroke(path?: Path2D): void;
};

function suitAt(ctx: Ctx, suit: Suit, { x, y, size }: SuitMark): void {
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 100, size / 100);
  ctx.fill(new Path2D(SUIT_PATHS[suit]));
  ctx.restore();
}

/**
 * Paints the map card (`mini` face, or the back for `null`) with its top-left at (x, y), `width` canvas px wide.
 * Draw on a canvas at device resolution with smoothing, not on the pixel-art room canvas.
 */
export function paintCard(ctx: Ctx, card: Card | null, x: number, y: number, width: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(width / CARD_W, width / CARD_W);

  ctx.beginPath();
  ctx.roundRect(1.5, 1.5, CARD_W - 3, CARD_H - 3, CARD_RADIUS);
  ctx.fillStyle = CARD_COLOURS.paper;
  ctx.fill();
  ctx.strokeStyle = CARD_COLOURS.edge;
  ctx.lineWidth = 3;
  ctx.stroke();

  if (card === null) {
    const { panel, centre } = CARD_BACK;
    ctx.beginPath();
    ctx.roundRect(panel.x, panel.y, panel.w, panel.h, panel.r);
    ctx.fillStyle = CARD_COLOURS.back;
    ctx.fill();
    // No lattice at map size: it would only be noise.
    ctx.fillStyle = CARD_COLOURS.backLine;
    suitAt(ctx, "D", centre);
  } else {
    const face = cardFace(card, "mini");
    ctx.fillStyle = face.ink;
    ctx.font = `700 ${face.rank.size}px ${CARD_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(face.rank.text, face.rank.x, face.rank.y, face.rank.maxWidth);
    for (const mark of face.marks) suitAt(ctx, face.suit, mark);
  }
  ctx.restore();
}
