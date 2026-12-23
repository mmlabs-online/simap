## Attempt 1 — 2026-12-23

No migration, no High path, nothing committed or pushed.

### Files touched
| File | Required because |
|---|---|
| `src/lib/pet-battle/view.ts` | Response types and `battleViewFor`, the only match-to-answer path (AC 4) |
| `src/lib/pet-battle/gates.ts` | Stake refusal order, payout rows, finished-move reply, `OPEN_EXPIRY_MS` (AC 1, 3, 7) |
| `src/lib/validate/pet-battle.ts` | Open, accept and move bodies |
| `src/server/pet-battle/{arena,tx,store,settle,challenge,play,read}.ts` | Service (AC 1 to 7) |
| `src/server/pet-battle/respond.ts` | Out of plan, see below |
| `src/app/api/pet-battles/{route,me/route,[id]/route,[id]/{cancel,accept,moves,give-up}/route}.ts` | Endpoints |
| `src/app/api/pet-battles/settings/route.ts` | Settle before GET and PUT (AC 5) |
| `src/app/api/points/me/route.ts` | Await the own-match settlement before the balance; D86 skips it (AC 5) |
| `src/lib/realtime/signal.ts` | `battle` room signal kind |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | 11 new codes and their messages |
| `src/server/README.md` | Lock order bullet |
| `src/test/db/pet-battle.ts` | DB fixtures |

### Response types (SIM-265 to SIM-267)
`src/lib/pet-battle/view.ts` matches the plan's *Response types* exactly: `BattleStatus`, `BattlePet`, `BattleFighter`,
`PastRound`, `SpectatorBattle`, `FighterBattle`, `BattleView`, `RoomBattleState`, `MyBattleState`, `BattleAnswer`.
No field was added, removed or renamed. Also exported: `RESULT_LINGER_MS` (10 000) and `BattleRecord` (server input of
`battleViewFor`, never sent). `OPEN_EXPIRY_MS` is in `gates.ts`.

Behaviour clients can rely on:
- New codes: `battles_off`, `no_arena`, `arena_busy`, `already_in_battle`, `challenge_gone`, `no_pet`, `own_challenge`,
  `stake_limit` (`cap`), `daily_stake_limit` (`remaining`), `already_picked`, `round_closed`.
- Open and accept answer 201, replays 200; cancel, moves and give-up answer 200.
- A bad body or `roomId` is 400 and a malformed `[id]` is 404, both before any settlement.
- D86 on `/me`: real `enabled` and `maxStake`, `dailyLeft` 0, `balance`, `pet` and `battle` null.

### Tests added / changed
- `src/lib/pet-battle/view.test.ts`, `gates.test.ts`, `src/lib/validate/pet-battle.test.ts`
- `src/server/pet-battle/tx.test.ts`, `src/app/api/pet-battles/routes.test.ts`
- `src/server/pet-battle/{challenge,play,settle,read}.db.test.ts`
- Extended: `signal.test.ts`, `room-signal.test.ts`, `pet-battles/settings/route.test.ts`, `points-routes.test.ts`

### Guards shown to matter
Each was removed once by a scratch script, its test failed, and the file was restored.

| Guard removed | Test that failed |
|---|---|
| Member row locks in accept | parallel: accept against a gift; accept waits for the spend; lock order |
| Ascending member lock order (made descending) | locks: ascending id order |
| Deadlock retry | locks: deadlock with a sync-like lock |
| Match row lock | both final moves; move against give-up; 5 parallel settles; accept against cancel |
| `status = 'running'` in `finishMatch` | play: stale running row (the schema trigger would still refuse the update) |
| Pending-move secrecy in the view | `view.test.ts` (both sides) and play: secrecy |
| Spectator stake hidden | read: spectator |
| Challenger recheck | challenge: challenger recheck |
| Battles-off check | challenge: switched off |
| Open replay, accept replay | challenge: replay |
| Finished match answered from stored rows | play: moves and give-up on a finished match |
| Draw and void excluded from the daily cap | challenge: daily cap |
| `23505` mapped to `arena_busy` | challenge: two members open in one room |
| Per-match error catch in settlement | settle: one failing match (the test was fixed first: it passed by chance of id order) |
| Own settlement does not queue on a locked match | settle: does not queue |
| Settle first in a route | `routes.test.ts` |
| `points/me` awaits the settlement | `points-routes.test.ts` |

### Checks (actual output summary)
- typecheck: `pnpm typecheck` ok; `check:layers` 2660 files, no violations
- format:check: all matched files use the correct format
- test: 1044 files passed, 1 skipped; 11296 tests passed, 7 skipped
- build: ok
- test:db: 102 files, 1754 tests passed
- flake loop: `pnpm test:db src/server/pet-battle` 81/81, 15 runs in a row after the last test edit (10 more before it)

### Deviations from the plan
- `respond.ts` added: one result-to-response helper instead of the same `cap`/`remaining` mapping in seven routes.
- `store.ts` also holds the shared reads (`readPet`, `stakedToday`, member helpers), used by both writes and reads.
- "One member accepting on two arenas" and "A accepts C while B accepts D with crossed ids" cannot both pass the reach
  check through the service, because a member is checked in to one room. The tests assert one match (or two refusals);
  the `pet_battle_fighters` key mapping is covered in `tx.test.ts`, and lock order by the deterministic test that holds
  the lower id and checks that the higher one is still free.
- `read.db.test.ts` disables the fighters trigger inside one transaction of the throwaway database, to age `ended_at`
  past the 10 s window.

### Out-of-plan files
`src/server/pet-battle/respond.ts` (reason above).

### Follow-ups (noticed, not done)
- Order the member lock in `src/server/identity/sync.ts` (High path); until then a sync run can be the deadlock victim.
- Database guard on `stake`, pets and `room_id` of a running match (High path).

### Scope self-check
- Could the diff be smaller? No; everything maps to a plan row or a listed test.
- Diff size: 10 tracked files +145 / -1; new files about 4,000 lines, of which more than half are tests and fixtures.

## Attempt 2 — 2026-12-23

Small fixes after review (PASS) and the security review. Not committed. No migration, no index, no rate limit (finding 2
and the index of finding 1 wait for Ming).

### Files touched
| File | Required because |
|---|---|
| `settle.ts` | Findings 3, 7, 8 |
| the eight `pet-battles/**/route.ts` handlers that sweep | Finding 3: only open and accept queue on a match |
| `read.ts` | Finding 1, the part without a migration |
| `tx.ts` | Finding 7 |
| `gates.ts` | Comment cites OQ-346 |
| tests (`*.db.test.ts`, `tx.test.ts`, both route tests) | Below |

### What changed
- Finding 3: `settleBattlesDue(pool, scope, wait?)` replaces the `"wait" | "skip"` mode. Without `wait` every locked
  match is skipped (reads, moves, give-up, cancel, settings GET and PUT). Open passes `{sub, roomId}` and accept
  `{sub, matchId}`; the sweep queues only on the caller's matches, that room's, the named challenge and its challenger's.
  Every settlement transaction sets `lock_timeout = '1s'`. An action still locks its own match with a wait and advances
  its overdue rounds itself; if a skipped or timed-out match is still stale, open and accept can only refuse
  (`arena_busy`, `already_in_battle`, balance or cap), never move cookies wrongly.
- Left as is: the sweep is sequential, so several due matches that each wait on a lock add up to 1 s apiece.
- Finding 1: the room read looks for the live match first (partial index) and searches finished ones only if there is
  none. The history search still has no index.
- Finding 7: the settle failure log carries `matchId` when a single match failed. No throttling.
- Finding 8: the due probe states `status in ('open', 'running')`.

### EXPLAIN (throwaway database, 20 000 ended matches plus one open)
- Due probe, with and without the new predicate: `Index Scan using pet_battles_org_room_live_key`. This Postgres already
  inferred it; the predicate removes the reliance on that inference.
- Live room read: `Index Scan using pet_battles_org_room_live_key`.

### Tests added / changed
- `settle.db.test.ts` *locked matches*: a move in match B with A locked answers under 800 ms; an action settles its own
  overdue match after the sweep skipped it; open and accept queue only on blocking matches, give up after the lock
  timeout and log the match id. *Does not queue* tightened from 2000 ms to 800 ms.
- `challenge.db.test.ts`: *one member accepting on two arenas in parallel* (review Issue 1).
- `routes.test.ts`, settings route test, `tx.test.ts`, `play.db.test.ts`: the new arguments and log field.

Guards removed once: sweep waiting on every match, sweep never waiting, and no `lock_timeout` each fail a *locked
matches* test. The new parallel accept test fails only with both the slot check and the `23505` mapping removed: either
one alone still refuses the second accept, and the member lock alone is covered by the gift, spend and lock-order tests.

### Correction to attempt 1
The statement that the two-arena parallel case cannot pass the reach check twice was wrong: a member can change check-in
after the first accept has passed it. The new test does exactly that.

### Checks (actual output summary)
- typecheck and check:layers: ok, 2660 files, no violations
- format:check: ok
- test: 11296 passed, 7 skipped (1044 files, 1 skipped)
- build: ok
- test:db: 102 files, 1758 tests passed
- flake loop: `pnpm test:db src/server/pet-battle` 85/85 in 15 runs in a row

### Out-of-plan files
None new.

### Follow-ups (noticed, not done)
- Before any org turns battles on (Ming): rate limit on open and cancel (finding 2); index such as
  `(org_id, room_id, ended_at) where status = 'finished'` (finding 1).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: 19 files, +238 / -74 (before this log).
