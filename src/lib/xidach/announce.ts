/** What the play and result sheets say to a screen reader, each thing once (GAM-16). Pure code; the words are copy. */
import { LAST_SECONDS } from "./look";
import type { Card } from "./rules";
import { ownHand, turnOf } from "./sheet";
import type { RoundView } from "./view";

export type Said =
  | { kind: "dealt"; cards: Card[]; seconds: number | null }
  /** `byServer`: the time had ended; who drew each of them is not known. */
  | { kind: "drew"; cards: Card[]; byServer?: true }
  | { kind: "turn"; seconds: number | null }
  | { kind: "ten" }
  | { kind: "result" };

/** What is new about an own round, and the keys to remember so that it is not said again. */
export function announce(i: {
  said: ReadonlySet<string>;
  round: RoundView;
  /** The seconds left of the phase; null while unknown. */
  seconds: number | null;
  /** The time of this hand ran out (`playedByServer`). */
  serverDrew?: boolean;
}): { events: Said[]; keys: string[] } {
  const { said, round, seconds } = i;
  const events: Said[] = [];
  const keys: string[] = [];
  const cards = ownHand(round)?.cards ?? [];
  const cardKey = (n: number) => `${round.id}:card:${n}`;
  const fresh = cards.filter((_, n) => !said.has(cardKey(n)));
  const once = (key: string, event: Said) => {
    if (said.has(key)) return;
    events.push(event);
    keys.push(key);
  };

  if (round.status === "finished") {
    // The result covers any card that was never said.
    once(`${round.id}:result`, { kind: "result" });
    cards.forEach((_, n) => !said.has(cardKey(n)) && keys.push(cardKey(n)));
    return { events, keys };
  }
  if (round.status !== "players" && round.status !== "banker") return { events, keys };

  if (fresh.length > 0) {
    events.push(
      fresh.length === cards.length
        ? { kind: "dealt", cards: fresh, seconds: round.status === "players" ? seconds : null }
        : {
            kind: "drew",
            cards: fresh,
            ...(i.serverDrew && turnOf(round) !== "act" && { byServer: true as const }),
          },
    );
    cards.forEach((_, n) => !said.has(cardKey(n)) && keys.push(cardKey(n)));
  }
  if (round.you === "banker" && round.status === "banker") {
    once(`${round.id}:turn`, { kind: "turn", seconds });
  }
  if (turnOf(round) === "act" && seconds !== null && seconds > 0 && seconds <= LAST_SECONDS) {
    once(`${round.id}:ten`, { kind: "ten" });
  }
  return { events, keys };
}
