## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `src/lib/xidach/phases.ts` (new) | Deal, draw, stand, `advance`, returns, table check (AC 4, 6, 7) |
| `src/lib/xidach/round.ts` | `PLAYERS_MS`, `BANKER_MS`, `EMPTY_ROUNDS.max` = 5 (AC 4, 9) |
| `src/lib/xidach/view.ts` | Cards, results, amounts, `handEnded`, `canBet`, `last` (AC 2, 9) |
| `src/lib/validate/xidach.ts` | Draw body (AC 5) |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts`, `src/ui/copy/no-literals.test.ts` | Six codes and messages |
| `src/server/xidach/shuffle.ts`, `play.ts`, `actions.ts` (new) | Cryptographic shuffle; the only reader of the deck and writer of cards, results and returns; deal, draw, stand |
| `src/server/xidach/store.ts` | Row columns, viewer-filtered card query |
| `src/server/xidach/rounds.ts` | Deal at the sixth bet, new codes, lock comment, exports for `actions.ts` |
| `src/server/xidach/settle.ts` | Overdue rounds with a bet, participants, wait `"all"` |
| `src/server/xidach/read.ts` | Reveal, last result, `betCap` for near members only |
| `src/server/points/event-hold.ts`, `src/app/api/admin/points/event-hold/route.ts` | Resolve, then refuse with `xidach_running` (AC 8) |
| `src/app/api/xidach/rounds/[id]/{deal,draw,stand}/route.ts` (new) | API |
| `src/app/api/points/me/route.ts` | Comment only |
| `src/test/db/xidach.ts` | `deal`/`draw`/`stand`, `stackDeck`/`dealDeck`, `age`, results in `addFinishedRound` |

### Deviations from the plan
- `loadTable` also runs `tableProblem` on the stored table (not betting) before anything is computed, then again on the
  result. Without the first check the server could play on from a corrupted hand.
- "Holds and returns sum to 0" is checked against the `xidach_hold` rows actually in the ledger, not against computed holds.
- An overdue `betting` round without a bet is cancelled in the shared part of the three actions, so all three answer
  `round_gone` (the plan only spelled out the order for deal).
- `rounds.db.test.ts`: the `table_full` bet breaker is removed (no longer reachable); the refusal-order pairs now end at
  `already_playing`.
- `EventHoldCard.test.tsx`: the dialog takes the message text, so the test passes `apiErrorMessage("xidach_running")` as the
  card does.

### Tests added / changed
- New: `phases.test.ts` (deal, draw and stand, one step or many, returns and table check), `shuffle.test.ts`,
  `play.db.test.ts` (deal, phases, re-sends, results, parallel settlement, 30 random rounds, signals, nothing leaks).
- Changed: `view.test.ts`, `round.test.ts`, `validate/xidach.test.ts`, `routes.test.ts`, `admin-points-routes.test.ts`,
  `EventHoldCard.test.tsx`, `rounds.db.test.ts` (limit 5, sixth bet deals, event hold), `settle.db.test.ts` (late reads,
  stop reasons, own balance read, locked round), `read.db.test.ts` (viewers, reveal, last result, `betCap`).

### Checks (actual output summary)
- typecheck: exit 0.
- check:layers: 2844 files, no violations.
- format:check: all matched files use the correct format.
- test: 1110 files passed, 1 skipped; 12097 tests passed, 7 skipped.
- build: exit 0; the deal, draw and stand routes are listed.
- test:db: 114 files, 2013 tests passed (local Postgres).
- schema:check: "schema check ok".
- Repeat: `test:db src/server/xidach src/server/points/event-hold` 8 times, 158/158 each time.
- Grep: `deck` is selected only in `play.ts`; no write to `xidach_participants` and no delete from xì dách tables in
  `src/server`.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `src/server/identity/sync.ts` has no deadlock retry (SIM-264 follow-up, High path).
- SIM-288 removes the "game cannot be switched on" block and flips `XIDACH_AVAILABLE`.
- SIM-285 should depend on SIM-284 (it needs the deal route).
- (Closed in "Fixes after review": test of the "holds and returns do not match" guard.)

### Scope self-check
- Could the diff be smaller? No: each file is in the plan's list.
- Diff size: modified files +1083 / -154 (without the new files); 10 new files, 1604 lines, of which 632 production.
  No screenshot: only one error text changes on screen.

## Fixes after review — 2026-12-29

- **Security finding 1.** `loadTable` locks the banker and the players `for key share`, in id order, whenever the round is
  betting and has hands, so before any shuffle (resolver, deal, sixth bet). `pay` uses the same helper for rounds dealt
  earlier. Lock order stays round, then members by id; the comment in `rounds.ts` says so.
- **Security finding 2.** Bet, deal, draw and stand set the resolver's 1 s `lock_timeout` (`setLockTimeout` in `tx.ts`,
  `withShortLocks` in `rounds.ts`). A 55P03 answers **503 `unavailable`** with `Retry-After: 1` and keeps nothing. Client:
  `apiFetch` does not re-send a 503 by itself; a screen shows "The service is not available right now. Try again in a
  moment." and the member presses again, which is safe (bet has its `requestId`, draw its `cardCount`, deal and stand are
  idempotent). No xì dách screen exists yet (SIM-285 and SIM-286). Open and cancel are unchanged.
- **Review nit.** DB test for "holds and returns do not match": a hand inserted without its hold, so nothing is paid, the
  round stays and the log holds no card.
- Tests added: `play.db.test.ts` › "locks (db)" (held member row: deal, sixth bet and resolver leave the round betting and
  never call `shuffledDeck`; held round row: bet, deal, draw, stand answer 503 and write nothing), "holds and returns (db)";
  `routes.test.ts` › 503 with `Retry-After`.
- Checks: typecheck exit 0; check:layers 2844 files, no violations; format:check clean; test 12098 passed, 7 skipped; build
  exit 0; test:db 114 files, 2016 passed; schema:check ok; `test:db src/server/xidach src/server/points/event-hold` 5 times,
  161/161 each.
