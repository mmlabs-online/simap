# BUG-042: Chat retention DB tests fail now and then

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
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
| PR | https://github.com/mmlabs-online/simap/pull/641 |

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
**suspected**, see the 2026-12-23 note below. Earlier guess: unknown — planner investigates (likely time- or ordering-dependent: work date / retention cut-off near "now", or rows from another test file).

## Scope
- Fix the cause above; nothing else.

## Acceptance criteria
- [x] The cause is found and recorded (confirmed by a repeatable run, e.g. a fixed clock or loop).
- [x] Both tests are deterministic (pass in a loop of full runs), without skipping or loosening what they assert.

## Technical notes
- Files: `src/server/chat/chat-images.db.test.ts`, `src/server/chat/chat.db.test.ts`, `src/server/chat/**` retention code

## Test plan
- Regression test first (fails before the fix), at the level `loop.config.md` names for bugs.

## Notes / answers from Ming
- 2026-12-17 — Ming: "Create follow-up tickets" (lobby epic follow-ups).
- 2026-12-23 — seen again in the SIM-263 review (Ming: "Tạo ba ticket lỗi"): `chat-images.db.test.ts` › org sweep failed 1 of
  1687 in a full run, 30 rows deleted instead of 20; it passed alone and in later full runs.
  - **Likely cause, mechanism reproduced:** `delete … where id in (select … order by … limit 20 for update skip locked)`
    does not guarantee the limit. With statistics taken when the tables were almost empty, Postgres 16 chose a *Nested
    Loop Semi Join* that ran the subquery once per outer row (31 loops), and all 30 of 30 expired rows were deleted. With fresh statistics it
    used a hash join and deleted 20. This ran on temporary tables with the same query shape, not in the failing test itself.
  - Same query shape: `src/server/chat/images.ts:184-192`, `src/server/chat/chat.ts:124-128` (the other test in this
    ticket) and `src/server/notifications/write.ts:70-73`.
  - Fix idea: put the select in a `with … as materialized` clause, so it runs once.
  - Effect in production: only rows that are already expired are deleted, but one request can delete more than its batch
    limit. No live data is lost.
- Plan approved (2026-12-29, batch 2026-12-29-4). Merge approved (2026-12-29, batch 2026-12-29-4). Ming: "Duyệt hết, cho merge". Question 2: default (the notifications delete is fixed here too).

## Handoff
- 2026-12-23 — claude — recorded; record PR https://github.com/mmlabs-online/simap/pull/577

### 2026-12-29 — claude — DONE
- Agent calls: 4, tokens as reported: planner×1 sonnet 113k, implementer×1 80k, reviewer×1 (see the batch file), security×1 67k
- Done: three bounded deletes select their rows once; root cause confirmed; review and security review PASS on attempt 1.
- In progress / next: merge under the batch rule once CI (PostgreSQL 17) is green.
- Gotchas: a red control case in `bounded-delete.db.test.ts` means Postgres chose another plan, not that a sweep is wrong.
