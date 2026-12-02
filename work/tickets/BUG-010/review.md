Verdict: PASS

## Attempt 1 — 2026-12-02

### Checks (run by reviewer)
- `DATABASE_URL=postgres://simap@localhost:55433/simap pnpm test:db` — exit 0, 27 files, 446 passed (446).
- Regression: origin/main's `chat.db.test.ts` copied to a temp file and run — 2 failed | 472 passed, failing exactly `post > any org member posts without a check-in or a seat; hasSeat follows the room's seats (D100)` and `retention > a post deletes at most 500 of the room's expired rows; others untouched`. Temp file removed.
- `pnpm format:check` — exit 0. `pnpm typecheck` — exit 0. `pnpm check:layers` — 1197 files, no violations. `pnpm test` — exit 0.
- build — not run (test-only change). Matches impl-log (before 2 failed/444 passed, after 446 passed).

### Acceptance criteria
- [x] Regression: the two named tests fail before the fix and pass after — evidence: run above against origin/main's version (2 failures) and the fixed version (green).
- [x] Tests still check their purpose — evidence: diff keeps both hasSeat assertions (true in R2, false in R1 for `y`, `y`'s R1 post now at `at(2000)`, past the 1 s window); the refused post is still followed by the 600-row assertion; the later accepted-post assertions are untouched. The refused caller is now a uuid with no member row (the 422 `not_allowed` case, `chat.ts:103-104`).
- [x] `pnpm test:db` fully green; all checks pass — evidence: above.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. Only `src/server/chat/chat.db.test.ts` changed outside `work/` (R4 satisfied). No product code touched. The kept `seed(... w.y ...)` line is justified in impl-log (the final `msgCount == 3` counts it).

### Blockers from review agents
None

### Nits (do not block)
- The refusal assertion is `status: 422` only; the plan allowed tightening to `code: "not_allowed"` if exposed. Optional.

### Follow-ups (out of scope)
- None

### Ming verification after merge
None (CI's DB integration check should go green on the PR).
