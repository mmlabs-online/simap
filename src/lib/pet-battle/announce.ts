/**
 * What a fighter's screen reader hears (GAM-11): each round's start and result once, never every second. Items are keyed
 * by match, round and type; the caller keeps the keys already said. Pure code.
 */
import type { BattlePhase } from "./phase";
import type { BattleView, PastRound } from "./view";

export type Announcement = {
  keys: string[];
  /** A round's result, said first. */
  result: PastRound | null;
  /** The number of the round that started. */
  start: number | null;
  /** The match ended. */
  end: boolean;
};

/** null = nothing new. After a reload (no key of this match yet) only the current state is said. */
export function dueAnnouncements(
  battle: BattleView,
  phase: BattlePhase,
  seen: ReadonlySet<string>,
): Announcement | null {
  const of = (round: number, type: "start" | "result") => `${battle.id}:${round}:${type}`;
  const due: Announcement = { keys: [], result: null, start: null, end: false };
  const known = [...seen].some((k) => k.startsWith(`${battle.id}:`));
  const addResult = (round: PastRound) => {
    if (seen.has(of(round.no, "result"))) return;
    due.result = round;
    due.keys.push(of(round.no, "result"));
  };
  const last = battle.past.at(-1);
  if (phase.kind === "reveal") addResult(phase.round);
  else if (phase.kind === "choose") {
    const key = of(phase.round.no, "start");
    if (!seen.has(key)) {
      // The last result was missed: it is said with this start.
      if (known && last) addResult(last);
      due.start = phase.round.no;
      due.keys.push(key);
    }
  } else if (phase.kind === "result") {
    const key = `${battle.id}:end`;
    if (!seen.has(key)) {
      if (known && last && last.resolvedAt === battle.result?.endedAt) addResult(last);
      due.end = true;
      due.keys.push(key);
    }
  }
  return due.keys.length > 0 ? due : null;
}
