/**
 * Pet battle timing (GAM-10). All instants are epoch milliseconds and `now` is always a parameter:
 * nothing here reads a clock.
 *
 * Contract for callers: call `advance`, `pickMove` and `giveUp` only on a match with status
 * `running`, under the match row lock; persist `changed` and, when `result` is set, the outcome in
 * the same transaction. A refusal from `pickMove` may still carry overdue rounds to persist. Rounds
 * hold pending moves, so they must never be sent to a client as they are.
 */
import {
  applyRound,
  initialStanding,
  roundDamage,
  verdictAfter,
  type BySide,
  type PetMove,
  type Side,
  type Standing,
  type Verdict,
} from "./rules";

export const GET_READY_MS = 5_000;
export const CHOOSE_MS = 8_000;
export const SHOW_MS = 2_000;

/** One PetBattleRound row. `damage` and `resolvedAt` are null while open. */
export type Round = {
  no: number;
  deadlineAt: number;
  moves: BySide<PetMove | null>;
  resolvedAt: number | null;
  damage: BySide<number> | null;
};

export type MatchResult = Verdict & { endedAt: number };

export type Advance = {
  /** All rounds after advancing, ascending. */
  rounds: Round[];
  /** Rows to upsert by `no`: newly resolved, newly picked or newly created. */
  changed: Round[];
  standing: Standing;
  /** null = running. */
  result: MatchResult | null;
};

export type PickResult = Advance &
  ({ ok: true; replay: boolean } | { ok: false; code: "already_picked" | "round_closed" });

export const roundOpensAt = (r: Round): number => r.deadlineAt - CHOOSE_MS;

const openRound = (no: number, deadlineAt: number): Round => ({
  no,
  deadlineAt,
  moves: { challenger: null, opponent: null },
  resolvedAt: null,
  damage: null,
});

export const firstRound = (startedAt: number): Round =>
  openRound(1, startedAt + GET_READY_MS + CHOOSE_MS);

const sortedCopy = (rounds: readonly Round[]): Round[] =>
  rounds.map((r) => ({ ...r, moves: { ...r.moves } })).sort((a, b) => a.no - b.no);

/** HP and misses from the resolved rounds only. */
export function standingOf(rounds: readonly Round[]): Standing {
  return sortedCopy(rounds)
    .filter((r) => r.resolvedAt !== null)
    .reduce((s, r) => applyRound(s, r.moves), initialStanding());
}

/** Resolves every overdue round from its stored deadline and opens the next one. */
export function advance(startedAt: number, rounds: readonly Round[], now: number): Advance {
  const all = sortedCopy(rounds);
  const changed = new Set<Round>();
  if (all.length === 0) {
    const first = firstRound(startedAt);
    all.push(first);
    changed.add(first);
  }

  let standing = initialStanding();
  let result: MatchResult | null = null;
  // `all` grows while it is walked: each resolved round without a verdict appends the next one.
  for (let i = 0; i < all.length; i++) {
    const round = all[i];
    let { resolvedAt } = round;
    if (resolvedAt === null) {
      if (now < round.deadlineAt) break;
      resolvedAt = round.deadlineAt;
      round.resolvedAt = resolvedAt;
      round.damage = roundDamage(round.moves);
      changed.add(round);
    }
    standing = applyRound(standing, round.moves);
    const verdict = verdictAfter(standing, round.no);
    if (verdict) {
      result = { ...verdict, endedAt: resolvedAt };
      break;
    }
    if (i === all.length - 1) {
      const next = openRound(round.no + 1, resolvedAt + SHOW_MS + CHOOSE_MS);
      all.push(next);
      changed.add(next);
    }
  }
  return { rounds: all, changed: [...changed], standing, result };
}

/** Records a choice; the round resolves at once when it is the second one. */
export function pickMove(
  startedAt: number,
  rounds: readonly Round[],
  side: Side,
  roundNo: number,
  move: PetMove,
  now: number,
): PickResult {
  const before = advance(startedAt, rounds, now);
  const round = before.rounds.find((r) => r.no === roundNo);

  const chosen = round?.moves[side];
  if (chosen) {
    return chosen === move
      ? { ...before, ok: true, replay: true }
      : { ...before, ok: false, code: "already_picked" };
  }
  if (
    before.result ||
    !round ||
    round.resolvedAt !== null ||
    now < roundOpensAt(round) ||
    now >= round.deadlineAt
  ) {
    return { ...before, ok: false, code: "round_closed" };
  }

  round.moves[side] = move;
  if (round.moves.challenger && round.moves.opponent) {
    round.resolvedAt = now;
    round.damage = roundDamage(round.moves);
  }
  const after = advance(startedAt, before.rounds, now);
  const touched = new Set([...before.changed, round, ...after.changed].map((r) => r.no));
  return {
    ...after,
    changed: after.rounds.filter((r) => touched.has(r.no)),
    ok: true,
    replay: false,
  };
}

/** The opponent wins at once, unless overdue rounds had already decided the match. */
export function giveUp(
  startedAt: number,
  rounds: readonly Round[],
  side: Side,
  now: number,
): Advance {
  const state = advance(startedAt, rounds, now);
  if (state.result) return state;
  const winner: Side = side === "challenger" ? "opponent" : "challenger";
  return { ...state, result: { outcome: "forfeit", winner, endedAt: now } };
}
