## Attempt 1 — 2026-12-23

### Reproduction before the fix (unchanged source, only the new DB tests added)
`pnpm test:db` on `flood.db.test.ts`, `play.db.test.ts`, `challenge.db.test.ts`: exit 1, `Tests 4 failed | 57 passed (61)`.
All four tests marked "Fails today: Yes" failed:

- `flood.db.test.ts › one member's flood holds one connection; another member is answered`: `expected +0 to be 3` (none of the 8 opens was answered within 2 s).
- `play.db.test.ts › a spectator's move and give up do not wait for the match lock`: `expected { answered: false }`.
- `challenge.db.test.ts › a stranger's cancel does not wait for the match lock`: `expected { answered: false }`.
- `challenge.db.test.ts › accepting a match that is no longer open does not wait for its lock`: `expected { answered: false }`.

A temporary probe copy of the flood test (deleted after the run) measured the unchanged code: 5 lock waiters (the whole
pool), the other member's open answered 503, and the flood ended `201,409,500,500,500,409,409,409`.

The other rows marked "Yes" (`routes.test.ts`, `play-flow.test.ts`) were written together with the fix; their failure on
the old code was not run.

### Files touched
| File | Required because |
|---|---|
| `src/server/pet-battle/in-flight.ts` (new) | the gate (1 running, 4 waiting, 5 s, 429 with `Retry-After: 1`) |
| `src/app/api/pet-battles/route.ts`, `[id]/{accept,cancel,moves,give-up}/route.ts` | settle and service run inside the gate |
| `src/server/pet-battle/challenge.ts` | unlocked check in cancel; not-open accept refused before the match lock; lock comment |
| `src/server/pet-battle/play.ts` | unlocked fighter check before the lock |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | new code and its message |
| `src/ui/pet-battle/play-flow.ts` | a busy move or give up is sent again |
| `docs/spec-v1.md` | GAM-09 *Requests at once*, GAM-10 *Outsiders* |
| test files below | R5 |

### Tests added / changed
- `flood.db.test.ts › one member's flood holds one connection; another member is answered`; `› double press and re-send wait, none is refused`
- `play.db.test.ts › a spectator's move and give up do not wait for the match lock`
- `challenge.db.test.ts › a stranger's cancel does not wait for the match lock`; `› accepting a match that is no longer open does not wait for its lock`; `› the challenger's cancel waits and sees the change made while it waited`
- `in-flight.test.ts` (5 tests, as planned)
- `routes.test.ts › over the in-flight cap is 429 before any work`
- `play-flow.test.ts › a busy refusal sends the same move again`; `› a busy refusal retries the give up, then says it failed`

### Deviations from the plan
- `routes.test.ts`: the six calls cover all five writes (open twice) and the test takes the first answer, not
  "the 6th call", because routes without a body reach the gate first.
- The small lock-wait helper `answersUnderMatchLock` is in both `play.db.test.ts` and `challenge.db.test.ts`
  (`src/test/db/**` is not in the file list).

### Checks (actual output summary)
- format:check: exit 0, "All matched files use the correct format" (after `pnpm format`; only ticket files changed)
- check:layers: exit 0, "2750 files, no violations"
- typecheck: exit 0
- test: exit 0, `Test Files 1079 passed | 1 skipped`, `Tests 11759 passed | 7 skipped`
- build: exit 0
- test:db (the three touched files only): `Test Files 3 passed (3)`, `Tests 61 passed (61)`; the rest is left to CI

### Not tested
- The UI in a browser (the message and the resend are covered by unit tests and the copy type only).
- More than one app instance (the gate is per process).
- The 5 s waiter timeout and an aborted request through a real route (the timeout is unit tested with fake timers).

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- The auth wrapper's member-gate query still takes a pool connection before the gate (plan, *Assumptions*).

### Scope self-check
- Could the diff be smaller? no
- Diff size: +217 / -15 in tracked files, plus 310 lines in three new files (not counting this log)
