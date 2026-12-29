## Attempt 1 — 2026-12-29

### Plan step 1: the game cannot be switched on (checked on the code)
- `saveXidachSettings` (`src/server/xidach/settings.ts`) is the only writer of `xidach_settings` in `src/`, `scripts/` and `db/`
  (the migration only creates the table; tests seed it directly).
- It refuses off to on while `available` is false; the default is `XIDACH_AVAILABLE = false`.
- `PUT /api/xidach/settings` passes four arguments, never `available` (pinned by its route test).
- Added on top (ticket *Technical notes*): open and bet also require `XIDACH_AVAILABLE`, so a stored "on" opens nothing.
- Merged names match the plan.

### Files touched
| File | Required because |
|---|---|
| `src/lib/xidach/round.ts`, `view.ts`, `src/lib/validate/xidach.ts` (+ tests) | Terms, pure refusals, viewer filter, bodies (AC 2, 5, 7) |
| `src/lib/realtime/signal.ts` (+ `signal.test.ts`, `validate/room-signal.test.ts`) | Kind `xidach` |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | 15 codes and messages |
| `src/server/xidach/tx.ts`, `store.ts`, `rounds.ts`, `settle.ts`, `read.ts`, `in-flight.ts`, `respond.ts` | Service (AC 1-7) |
| `src/server/pet-battle/arena.ts` | `findRoomFixture` extracted; `findArena` calls it |
| `src/server/points/event-hold.ts` | `lockEventHoldShared`, one key constant |
| `src/app/api/xidach/{route,me/route,rounds/route,rounds/[id]/bets/route,rounds/[id]/cancel/route}.ts` | API |
| `src/app/api/xidach/settings/route.ts` (+ test) | Resolver on GET and after a saved PUT |
| `src/app/api/points/me/route.ts` (+ `points-routes.test.ts`) | Own round settled before the balance |
| `src/test/db/xidach.ts` | DB fixtures |

### Deviations from the plan
- `XIDACH_AVAILABLE` (ticket note, replaces the plan's assumption): `openRound` and `placeBet` take `available` (default the
  constant) and refuse with `xidach_off`. `roundGate` takes it as an argument; the resolver and the room read pass `true`.
  No route passes it (route test). The test "game cannot be switched on" also covers a stored "on".
- `withXidachTx` (`tx.ts`) wraps `withBattleTx` and strips database errors to SQLSTATE and constraint, so no `detail`
  leaves the service (ticket note).
- Bet: a room the caller's tier may not see answers 404 (a User and a disabled room), after the round lookup. The plan's bet
  order does not name it; its test row "User gets 404 and Admin `no_table` for a disabled room" covers open and bet.
- API messages say "card game" / "card table": `no-literals.test.ts` bans Vietnamese diacritics in copy outside listed
  exceptions (D36), so "xì dách" is not used in the new messages.
- "Two bets by one member at two tables": a member is checked in to one room, so one bet is refused by the check-in rule,
  not by the balance.

### Tests added / changed
- `lib/xidach/round.test.ts`, `view.test.ts`, `lib/validate/xidach.test.ts`, `server/xidach/tx.test.ts`,
  `app/api/xidach/routes.test.ts`
- `server/xidach/rounds.db.test.ts`, `settle.db.test.ts`, `read.db.test.ts`
- Cases added to `signal.test.ts`, `room-signal.test.ts`, `settings/route.test.ts`, `points-routes.test.ts`

### Checks (actual output summary)
- format:check: All matched files use the correct format (2972 files)
- typecheck: passed; check:layers: 2819 files, no violations
- test: 1102 files passed, 1 skipped; 12023 tests passed, 7 skipped
- build: passed, the five new routes listed
- test:db (full): 112 files, 1959 tests passed
- `rounds`, `settle`, `read` DB tests run 8 more times in a row: 78/78 each time

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- SIM-285: decide whether the API messages should use the game's name (needs a D36 exception as in D255).
- From the plan: correct the release notes of SIM-283/SIM-284 and the SIM-280 plan; add "SIM-280 and SIM-284 live one
  release earlier" to SIM-288.

### Scope self-check
- Could the diff be smaller? No: every file is in the plan.
- Diff size: about 1,150 new production lines and 1,800 test and fixture lines, plus +161 / -6 in existing files.

### Orchestrator edit before the review
The API messages use the name "xì dách" (D255, OQ-369) instead of "card game"; the exact strings are exempt in `no-literals.test.ts`.
