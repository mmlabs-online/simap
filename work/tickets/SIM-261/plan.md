Status: READY

# Plan — SIM-261: Pet battle rules library (GAM-10)

## Scope summary
`docs/spec-v1.md` §6 GAM-10 (lines 3913-3939):
- "Each pet starts with 3 HP, whatever the pet. **Attack** beats Special for 1 damage, **Guard** beats Attack for 1 damage (a counter), **Special** beats Guard for 2 damage. The same move on both sides does nothing."
- "After a 5 s "Get ready", each round gives 8 s to choose, then 2 s to show both moves. A round resolves as soon as both have chosen. A choice is final: the same choice sent again returns the first result, another one is 409 `already_picked`, a late one is 409 `round_closed`. The server's clock decides."
- "If only one fighter chose, the other loses 1 HP. If neither chose, nothing happens. A fighter who misses two rounds in a row forfeits."
- "(a) A pet at 0 HP loses. (b) Both fighters reach two misses in a row in the same round: the match is void. (c) One fighter reaches two misses in a row: void if that fighter never chose a move in the match, otherwise they forfeit. (d) After round 10 the higher HP wins; equal HP is a draw. So a match always ends, at the latest 105 s after it starts."
- "A fighter may give up after a confirmation; the opponent wins at once."
- "Several overdue rounds are resolved in order from their stored deadlines, so the result does not depend on when it is read."

§4 (lines 183-184): PetBattle has "status (open / cancelled / expired / running / finished), outcome (win / forfeit / draw / void), winner"; PetBattleRound has "round no. (1–10), deadline, each fighter's move (attack / guard / special; empty = not chosen), damage to each, resolved at". D236; OQ-343, OQ-345, OQ-349 (lines 5560-5586).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Nine move pairs give the GAM-10 damage; HP starts at 3, never below 0 | `rules.test.ts` › "all nine move pairs", "2 damage on 1 HP leaves 0" |
| 2 | One miss with the opponent chosen costs 1 HP; neither chose does nothing | `rules.test.ts` › "a missed round" |
| 3 | End rules in the GAM-10 order | `rules.test.ts` › the "end rules" group |
| 4 | Overdue rounds resolve in order from stored deadlines, same result at any read time | `match.test.ts` › "overdue rounds resolve in order", "read time does not change the result" |
| 5 | Every match ends at most 105 s after it starts | `match.test.ts` › "longest match ends within 105 s" |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/pet-battle/rules.ts` | Create: types, constants, move table, round damage, standing, end rules | Move resolution, missed rounds, end order | No |
| `src/lib/pet-battle/match.ts` | Create: timing, `advance`, `pickMove`, `giveUp` | Deadlines and overdue resolution, consumed by SIM-264 | No |
| `src/lib/pet-battle/rules.test.ts` | Create | AC 1-3 | No |
| `src/lib/pet-battle/match.test.ts` | Create | AC 4-5 | No |

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `rules.test.ts` › all nine move pairs | `it.each` over the 9 pairs, exact damage per side |
| `rules.test.ts` › a missed round | only challenger chose; only opponent chose; neither chose (no damage, both streaks +1); choosing resets the streak but keeps `chose` |
| `rules.test.ts` › 2 damage on 1 HP leaves 0 | HP floor; outcome `win` |
| `rules.test.ts` › end rules: 0 HP before two misses | r1 challenger attack vs guard; r2, r3 only opponent chooses: `win` for opponent, not `forfeit` |
| `rules.test.ts` › end rules: both at two misses is void | two rounds with no picks, both at the start and after earlier picks |
| `rules.test.ts` › end rules: one at two misses, never chose | `void`, winner null |
| `rules.test.ts` › end rules: one at two misses, had chosen | r1 same move; r2, r3 only opponent: `forfeit`, winner opponent |
| `rules.test.ts` › end rules: single miss then an empty round | only the fighter with the earlier miss reaches two: `forfeit`/`void` by `chose` |
| `rules.test.ts` › end rules: round 10 | higher HP `win`; equal HP `draw`; round 9 does not end on HP difference; two misses reached in round 10 gives `forfeit`, not `win` |
| `match.test.ts` › first round timing | `[]` creates round 1 with deadline start + 13 000, opens at start + 5 000 |
| `match.test.ts` › deadline boundary | at deadline - 1 ms still open and a pick is accepted; at the deadline it is resolved and the pick is `round_closed` |
| `match.test.ts` › both chosen resolves early | second pick sets `resolvedAt = now`; next deadline = now + 10 000 |
| `match.test.ts` › overdue rounds resolve in order | one late `advance` over several deadlines; each `resolvedAt` equals its deadline; with one pick stored in the first open round; ends void or forfeit at the right round |
| `match.test.ts` › read time does not change the result | advance at intermediate times, feed rows back, compare with one late `advance`; a second `advance` returns no `changed` |
| `match.test.ts` › pick refusals and re-send | same move again (open and already resolved) is `ok` with `replay: true` and no change from the pick; other move `already_picked`; during get ready, during the 2 s show, past round, future round, ended match: `round_closed` |
| `match.test.ts` › give up | opponent wins with `forfeit` at `now`; a match already decided by overdue rounds keeps that result |
| `match.test.ts` › longest match ends within 105 s | 10 rounds, both picks at deadline - 1 ms (and a variant resolved by timeouts): `endedAt + SHOW_MS <= start + 105 000` |

## Approach
1. `rules.ts` (pure, no imports outside `src/lib`):
```ts
export const PET_MOVES = ["attack", "guard", "special"] as const;
export type PetMove = (typeof PET_MOVES)[number];
export const isPetMove = (v: unknown): v is PetMove;
export type Side = "challenger" | "opponent";
export type BySide<T> = Record<Side, T>;
export const MAX_HP = 3, MAX_ROUNDS = 10, MISS_DAMAGE = 1, MISS_LIMIT = 2;
/** What each move beats and for how much (also used by the UI, SIM-265). */
export const BEATS: Record<PetMove, { move: PetMove; damage: number }>;
// attack -> special 1, guard -> attack 1, special -> guard 2
/** Damage TAKEN by each side in one resolved round; null = no choice. */
export function roundDamage(moves: BySide<PetMove | null>): BySide<number>;
export type Standing = { hp: BySide<number>; misses: BySide<number>; chose: BySide<boolean> };
export type Outcome = "win" | "forfeit" | "draw" | "void";
export type Verdict = { outcome: Outcome; winner: Side | null }; // winner null for draw and void
export const initialStanding: () => Standing;
export function applyRound(s: Standing, moves: BySide<PetMove | null>): Standing; // no mutation
export function verdictAfter(s: Standing, roundNo: number): Verdict | null; // rules (a)-(d) in order
```
2. `match.ts`. All instants are epoch milliseconds; `now` is always a parameter; nothing reads a clock.
```ts
export const GET_READY_MS = 5_000, CHOOSE_MS = 8_000, SHOW_MS = 2_000;
/** One PetBattleRound row. `damage` and `resolvedAt` are null while open. */
export type Round = {
  no: number; deadlineAt: number; moves: BySide<PetMove | null>;
  resolvedAt: number | null; damage: BySide<number> | null;
};
export const roundOpensAt = (r: Round): number; // deadlineAt - CHOOSE_MS
export function firstRound(startedAt: number): Round;
/** HP and misses from the resolved rounds only (reading a finished match). */
export function standingOf(rounds: readonly Round[]): Standing;
export type MatchResult = Verdict & { endedAt: number };
export type Advance = {
  rounds: Round[];      // all rounds after advancing, ascending
  changed: Round[];     // rows to upsert by `no` (newly resolved or newly created)
  standing: Standing;
  result: MatchResult | null; // null = running
};
export function advance(startedAt: number, rounds: readonly Round[], now: number): Advance;
export type PickResult = Advance &
  ({ ok: true; replay: boolean } | { ok: false; code: "already_picked" | "round_closed" });
export function pickMove(startedAt: number, rounds: readonly Round[], side: Side,
  roundNo: number, move: PetMove, now: number): PickResult;
export function giveUp(startedAt: number, rounds: readonly Round[], side: Side, now: number): Advance;
```
3. `advance`: copy the input (never mutate), sort by `no`; if empty, add `firstRound`. Replay from `initialStanding`. For each round in order: if unresolved and `now < deadlineAt`, stop (running); if unresolved and overdue, set `resolvedAt = deadlineAt` and `damage`. Apply it; if `verdictAfter` returns a verdict, stop with `endedAt = resolvedAt`. Otherwise, if there is no next round, add one with `deadlineAt = resolvedAt + SHOW_MS + CHOOSE_MS`. `advance` never uses `now` as a stored time, so the result is independent of when it is read.
4. `pickMove`: run `advance` first. If `side` already has a move in round `roundNo`: same move gives `ok, replay: true`; another gives `already_picked`. Otherwise refuse with `round_closed` unless the match is running, round `roundNo` is unresolved and `roundOpensAt <= now < deadlineAt`. Accept: set the move; if both are set, set `resolvedAt = now` and `damage`, then run `advance` again (verdict or next round). `changed` is the union of both steps, one entry per `no`. Refusals still return the advanced state.
5. `giveUp`: run `advance`; if running, `result = { outcome: "forfeit", winner: other side, endedAt: now }`. The open round stays unresolved.
6. Contract to document in a doc comment for SIM-264: call these only on a match with status `running`, under the match row lock; persist `changed` and, when `result` is set, the outcome in the same transaction. A refusal from `pickMove` may carry overdue rounds that must be persisted (or call `advance` in an earlier transaction, as the SIM-260 consult §5 step 1 suggests). The rows contain the pending moves, so they must never be sent to a client as they are (GAM-12 *Secrecy*).
7. Rules: R1 (lib imports only lib, `pnpm check:layers`), R4, R5.

## Specialist input used
None for this ticket (fast lane). `work/tickets/SIM-260/consult-software-architect.md` was read as background:
- Adopted: a pure advance function with `now` as a parameter (§4); no timers.
- Rejected: its 9-round cap, "both miss once is void" and `none` move value; the spec (GAM-10, OQ-343, OQ-345) says 10 rounds, two misses in a row, and an empty move.

## Assumptions
- HP, misses and "ever chose" are derived from the round rows, so SIM-260 needs no extra columns for them.
- A pick sent before the round opens (get ready or the 2 s show) is `round_closed`; the spec names no other code.
- Giving up is recorded as outcome `forfeit` (§4 lists win / forfeit / draw / void).
- The client sends the round number with its pick, so a late pick never lands in the next round.
- Request validation, refusal order, stakes, payouts, daily cap, challenge expiry and per-viewer redaction belong to SIM-264.
- Hotspots: none. All files are new, in `src/lib/pet-battle/`.

## Blocking questions
None.

## Split proposal
None.
