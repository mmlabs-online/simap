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
