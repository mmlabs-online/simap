## Attempt 1 — 2026-12-02

### Files touched
| File | Required because |
|---|---|
| src/server/chat/chat.db.test.ts | Two tests stale after D100 (the only file in the plan) |

### Tests added / changed
- chat.db.test.ts › post › "any org member posts without a check-in or a seat; hasSeat follows the room's seats (D100)": y's R1 post now at `at(2000)` (past the 1 s rate window); `post` helper takes optional time.
- chat.db.test.ts › retention › "a post deletes at most 500 of the room's expired rows; others untouched": refused caller is now a uuid with no member row (422 `not_allowed`); 600 assertion kept. The `seed(... w.y ...)` line is KEPT (plan said remove) because the final `msgCount(r1) == 3` counts it. The sub must be a uuid (the column is uuid; a plain string raised a DB error).

### Checks (actual output summary)
- Before the fix, `pnpm test:db`: `Tests 2 failed | 444 passed (446)`; both named tests failed.
- After the fix, `pnpm test:db`: `Test Files 27 passed (27)`, `Tests 446 passed (446)`.
- format:check: all matched files use the correct format.
- typecheck: exit 0. test: exit 0. check:layers: no violations (1197 files).
- build: not run (test-only change).

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +15 / -4 lines.
