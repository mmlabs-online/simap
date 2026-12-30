import { CARD_SHEET_ROW_W, CARD_SHEET_TIGHT_W, CARD_SHEET_W } from "@/lib/xidach/card-art";
import type { Card } from "@/lib/xidach/rules";
import { cardName, xidachPlayCopy } from "../copy/xidach";
import { PlayingCard } from "./PlayingCard";

/* Left edge to left edge of overlapped cards, CSS px: another hand, and an own hand of four or five. */
const SMALL_STEP = 15;
const TIGHT_STEP = 35;

/**
 * The viewer's own hand: a list of named cards, two or three side by side, four or five overlapped. A short screen
 * draws them 40 x 56, so four or five then step by 30. `compact` (the result) uses the smaller size for every hand. A new card fades in; nothing is dealt or flipped, and with reduced motion it just appears.
 */
export function OwnHand({ cards, compact }: { cards: readonly Card[]; compact?: boolean }) {
  const tight = cards.length > 3;
  const width = tight || compact ? CARD_SHEET_TIGHT_W : CARD_SHEET_W;
  return (
    <ul
      aria-label={xidachPlayCopy.yourCards}
      className={`flex shrink-0 short:[&_svg]:h-14 short:[&_svg]:w-10 ${tight ? "" : "gap-1"}`}
    >
      {cards.map((card, i) => (
        <li
          key={card}
          className="flex motion-safe:animate-[fadein_var(--duration-ui)_ease-out]"
          style={tight && i > 0 ? { marginLeft: TIGHT_STEP - width } : undefined}
        >
          <PlayingCard card={card} width={width} label={cardName(card)} />
        </li>
      ))}
    </ul>
  );
}

/** Another hand at the reveal: small overlapped cards, one image with every card named. */
export function SmallHand({ cards }: { cards: readonly Card[] }) {
  return (
    <span role="img" aria-label={cards.map(cardName).join(", ")} className="flex shrink-0">
      {cards.map((card, i) => (
        <span
          key={card}
          className="flex"
          style={i > 0 ? { marginLeft: SMALL_STEP - CARD_SHEET_ROW_W } : undefined}
        >
          <PlayingCard card={card} width={CARD_SHEET_ROW_W} />
        </span>
      ))}
    </span>
  );
}
