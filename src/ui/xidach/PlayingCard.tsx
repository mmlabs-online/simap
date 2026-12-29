import {
  CARD_BACK,
  CARD_COLOURS,
  CARD_FONT,
  CARD_H,
  CARD_RADIUS,
  CARD_SHEET_W,
  CARD_W,
  SUIT_PATHS,
  cardFace,
  type SuitMark,
} from "@/lib/xidach/card-art";
import type { Card, Suit } from "@/lib/xidach/rules";

function SuitShape({ suit, mark, fill }: { suit: Suit; mark: SuitMark; fill: string }) {
  const { x, y, size } = mark;
  return (
    <path
      d={SUIT_PATHS[suit]}
      fill={fill}
      transform={`translate(${x - size / 2} ${y - size / 2}) scale(${size / 100})`}
    />
  );
}

function Back() {
  const { panel, lattice, centre } = CARD_BACK;
  return (
    <>
      <rect
        x={panel.x}
        y={panel.y}
        width={panel.w}
        height={panel.h}
        rx={panel.r}
        fill={CARD_COLOURS.back}
      />
      <path d={lattice} stroke={CARD_COLOURS.backLine} strokeWidth={0.8} opacity={0.45} />
      <SuitShape suit="D" mark={centre} fill={CARD_COLOURS.backLine} />
    </>
  );
}

function Face({ card }: { card: Card }) {
  const { suit, ink, rank, marks } = cardFace(card, "full");
  return (
    <>
      <text
        x={rank.x}
        y={rank.y}
        fontSize={rank.size}
        fontFamily={CARD_FONT}
        fontWeight={700}
        textAnchor="middle"
        textLength={rank.maxWidth}
        lengthAdjust={rank.maxWidth ? "spacingAndGlyphs" : undefined}
        fill={ink}
      >
        {rank.text}
      </text>
      {marks.map((mark) => (
        <SuitShape key={mark.size} suit={suit} mark={mark} fill={ink} />
      ))}
    </>
  );
}

/**
 * A card face, or the back for `null`, `width` CSS px wide (`CARD_SHEET_W`, or `CARD_SHEET_SMALL_W` for other
 * hands). With `label` it is an image for screen readers, else it is decoration.
 */
export function PlayingCard({
  card,
  width = CARD_SHEET_W,
  label,
}: {
  card: Card | null;
  width?: number;
  label?: string;
}) {
  return (
    <svg
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-card={card ?? "back"}
      width={width}
      height={(width * CARD_H) / CARD_W}
      viewBox={`0 0 ${CARD_W} ${CARD_H}`}
      className="shrink-0"
    >
      <rect
        // Half a unit inside the box, so the border is never clipped at its edge.
        x={1}
        y={1}
        width={CARD_W - 2}
        height={CARD_H - 2}
        rx={CARD_RADIUS}
        fill={CARD_COLOURS.paper}
        stroke={CARD_COLOURS.edge}
      />
      {card === null ? <Back /> : <Face card={card} />}
    </svg>
  );
}
