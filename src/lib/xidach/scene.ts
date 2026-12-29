/**
 * What the room map shows of a xì dách round (GAM-16 *On the map*), the same for every viewer. It is built field by
 * field, never by spreading the round, so no bank, bet, amount, cap or "has ended" hint can reach the map, and no card
 * before the reveal (not even the viewer's own). Pure code.
 */
import type { Card, Result } from "./rules";
import type { RoomXidachState, RoundView } from "./view";

export type XidachPhase = "betting" | "players" | "banker" | "finished";

export type SceneHand = {
  name: string;
  cardCount: number;
  /** At the reveal only. */
  cards?: Card[];
};
export type ScenePlayer = SceneHand & { seat: number; result?: Result };

export type XidachScene = {
  /** The same while nothing shown changes. */
  key: string;
  roomId: string;
  roundId: string;
  phase: XidachPhase;
  you: RoundView["you"];
  /** While betting is open. */
  range?: { min: number; max: number };
  /** The end of the phase, or of the reveal, in server ms. */
  until: number | null;
  banker: SceneHand;
  players: ScenePlayer[];
};

/** Null without a round, for a cancelled one and once the 10 s reveal is over. */
export function xidachScene(state: RoomXidachState, serverMs: number): XidachScene | null {
  const round = state.round;
  if (!round || round.status === "cancelled") return null;
  const phase = round.status;
  const until = round.deadlineAt === null ? null : Date.parse(round.deadlineAt);
  const finished = phase === "finished";
  if (finished && (until === null || serverMs >= until)) return null;
  const hand = (p: RoundView["banker"]): SceneHand => ({
    name: p.name,
    cardCount: p.cardCount,
    ...(finished && p.cards && { cards: [...p.cards] }),
  });
  const shown = {
    roomId: round.roomId,
    roundId: round.id,
    phase,
    you: round.you,
    ...(phase === "betting" && { range: { min: round.minBet, max: round.maxBet } }),
    until,
    banker: hand(round.banker),
    players: round.players
      .map((p) => ({
        seat: p.seat,
        ...hand(p),
        ...(finished && p.result && { result: p.result }),
      }))
      .sort((a, b) => a.seat - b.seat),
  };
  return { key: JSON.stringify(shown), ...shown };
}

export type SceneEvent = "opened" | "dealt" | "result";
/** The events that were already there or already said, as `roundId:event`. */
export type AnnounceMemory = ReadonlySet<string>;

const eventOf = (phase: XidachPhase): SceneEvent =>
  phase === "betting" ? "opened" : phase === "finished" ? "result" : "dealt";

/**
 * What a spectator hears of a new scene: opened, dealt and result once each. Nothing about what was there at the first
 * read, and nothing for the banker and the players, whose sheet says it.
 */
export function announceRound(
  memory: AnnounceMemory | null,
  scene: XidachScene | null,
): { memory: AnnounceMemory; event: SceneEvent | null } {
  const next = new Set(memory ?? []);
  if (!scene) return { memory: next, event: null };
  const event = eventOf(scene.phase);
  const key = `${scene.roundId}:${event}`;
  const known = next.has(key);
  next.add(key);
  const say = memory !== null && !known && scene.you === "spectator";
  return { memory: next, event: say ? event : null };
}

/** The member's own choice to open or close the list, and the round it was made in. */
export type ListChoice = { roundId: string | null; open: boolean };

/** A choice made with no round holds for the first round that follows, and only for it. */
export function bindChoice(choice: ListChoice | null, roundId: string | null): ListChoice | null {
  return choice && choice.roundId === null && roundId !== null ? { ...choice, roundId } : choice;
}

/**
 * Whether the list beside the map is open. A choice holds for its round (see `bindChoice`). Without one it opens by
 * itself at the reveal, on a wide screen, for a spectator only.
 */
export function listOpen(
  choice: ListChoice | null,
  o: {
    roundId: string | null;
    phase: XidachPhase | null;
    you: RoundView["you"] | null;
    desktop: boolean;
  },
): boolean {
  if (choice && choice.roundId === o.roundId) return choice.open;
  return o.phase === "finished" && o.desktop && o.you === "spectator";
}
