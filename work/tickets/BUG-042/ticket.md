# BUG-042: Chat retention DB tests fail now and then

| Field | Value |
|---|---|
| Type | bug |
| State | BACKLOG |
| Severity | S3 |
| Priority | P2 |
| Size | XS |
| Areas | db |
| Gate | none |
| Found in | local full `pnpm test:db` run in SIM-229.2 (2026-12-17) |
| Introduced in | unknown |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | — |

## Report
SIM-229.2 impl-log (2026-12-17): a full `pnpm test:db` run failed 2 tests, `src/server/chat/chat-images.db.test.ts:352` (org sweep, 20 expired image messages) and `src/server/chat/chat.db.test.ts:270` (retention, at most 500 expired rows). Reruns passed on the branch and on origin/main.

## Environment
- main (local dev / tests); not a production report.

## Steps to reproduce
1. Run the full `pnpm test:db` several times on a local database.

## Expected
- Both tests pass every run.

## Actual
- They failed once, then passed in isolation and in full runs.

## Root cause
unknown — planner investigates (likely time- or ordering-dependent: work date / retention cut-off near "now", or rows from another test file).

## Scope
- Fix the cause above; nothing else.

## Acceptance criteria
- [ ] The cause is found and recorded (confirmed by a repeatable run, e.g. a fixed clock or loop).
- [ ] Both tests are deterministic (pass in a loop of full runs), without skipping or loosening what they assert.

## Technical notes
- Files: `src/server/chat/chat-images.db.test.ts`, `src/server/chat/chat.db.test.ts`, `src/server/chat/**` retention code

## Test plan
- Regression test first (fails before the fix), at the level `loop.config.md` names for bugs.

## Notes / answers from Ming
- 2026-12-17 — Ming: "Create follow-up tickets" (lobby epic follow-ups).

## Handoff
