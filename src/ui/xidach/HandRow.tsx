import { CARD_SHEET_OWN_W, CARD_SHEET_SMALL_W } from "@/lib/xidach/card-art";
import type { Card } from "@/lib/xidach/rules";
import { cardName, xidachPlayCopy } from "../copy/xidach";
import { PlayingCard } from "./PlayingCard";

/** Left edge to left edge of another hand's overlapped cards, CSS px. */
const SMALL_STEP = 20;

/**
 * The viewer's own hand: a list of named cards, side by side. A new card fades in; nothing is dealt or flipped, and
 * with reduced motion it just appears.
 */
export function OwnHand({ cards }: { cards: readonly Card[] }) {
  return (
    <ul aria-label={xidachPlayCopy.yourCards} className="flex flex-wrap gap-1">
      {cards.map((card) => (
        <li key={card} className="flex motion-safe:animate-[fadein_var(--duration-ui)_ease-out]">
          <PlayingCard card={card} width={CARD_SHEET_OWN_W} label={cardName(card)} />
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
          style={i > 0 ? { marginLeft: SMALL_STEP - CARD_SHEET_SMALL_W } : undefined}
        >
          <PlayingCard card={card} width={CARD_SHEET_SMALL_W} />
        </span>
      ))}
    </span>
  );
}
