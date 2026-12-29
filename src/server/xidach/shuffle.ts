import "server-only";
import { randomInt } from "node:crypto";
import { newDeck, type Card } from "@/lib/xidach/rules";

/** A new deck in random order (Fisher-Yates, cryptographic generator). Takes no argument: no caller picks a deck. */
export function shuffledDeck(): Card[] {
  const deck = newDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return deck;
}
