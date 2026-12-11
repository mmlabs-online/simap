# BUG-029: Two DB tests fail intermittently (layout audit order, members visibility)

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | S |
| Areas | db |
| Gate | none |
| Found in | CI and local `pnpm test:db` (2026-12-11) |
| Introduced in | unknown (SIM-112 for the layout test) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/454 |

## Report
Seen during batch 2026-12-11-2, not by Ming. Each test failed once and passed on a rerun with no code change.
- `src/server/layout/layout.db.test.ts:1470` "switch writes exactly one seat.set_change audit row with from/to; a no-op seatSetId writes none". This failed locally in the SIM-119.4c build.
- `src/server/members/manage.db.test.ts:487` "getMember as user: B null/[]; A full; filters and paging pick the same ids as manager". This failed in CI on PR #447; the job was re-run green.

## Environment
- `pnpm test:db` locally (Postgres 16) and in GitHub Actions CI.

## Steps to reproduce
1. Run `pnpm test:db` repeatedly (e.g. 20 times), or only the two files.

## Expected
- Both tests pass on every run.

## Actual
- Each fails now and then. Flaky CI blocks agent merges until a job is re-run.

## Root cause
- Layout test, **suspected:** the `audits()` helper (`layout.db.test.ts:1401-1403`) selects audit rows with no `order by`, so row order varies.
- Members test, **unknown; the planner investigates**. A likely cause is unstable ordering in `listMembers` when sort keys tie. If so, paging with `limit: 1` can pick different ids for the user and manager calls. If the root cause is in `listMembers` itself (not the test), it is a real paging bug and must be fixed in the query.

## Scope
- Fix both causes (test ordering, or the query's tie-breaker if the members cause is in product code).

## Out of scope
- Other tests.

## Acceptance criteria
- [ ] The layout test reads audit rows in a fixed order and passes in 50 repeated runs.
- [ ] The members test's root cause is identified and fixed; it passes in 50 repeated runs.
- [ ] If `listMembers` lacked a unique tie-breaker, its order is now total (e.g. `…, id`), and a test pins paging with tied names.
- [ ] All checks pass.

## Technical notes
- Files: `src/server/layout/layout.db.test.ts`; `src/server/members/manage.db.test.ts`; maybe `src/server/members/*.ts` (the list query).
- Test level: DB tests. Record the repeated-run evidence in impl-log.

## Notes / answers from Ming
- Plan approved (2026-12-11, batch 2026-12-11-3): defaults accepted (D195).
- Merge approved (2026-12-11, batch 2026-12-11-3).

## Handoff
- 2026-12-11 — claude — BACKLOG; created from the batch 2026-12-11-2 follow-ups (Ming: "tạo ticket cho 4 mục đó luôn").
- 2026-12-11 — claude — PLANNING → IN_PROGRESS → REVIEW → DONE (batch 2026-12-11-3). Planner (sonnet), implementer, reviewer (sonnet): PASS on attempt 1; security auditor: no 🔴, the 🟡 (product code unchanged) closed by the orchestrator's diff check. Test-only fix: ordered `audits()` rows; fixed fixture emails in `visWorld`; new D69 email-collision test and tied-name paging test. Follow-ups: non-hex `addMember` fixture emails; `pnpm test:db` ignores file args. Next: PR, CI, merge (Merge approved, D195).
- 2026-12-11 — claude — DONE → MERGED. PR #454 squash-merged by agent (batch 2026-12-11-3; real tier low; Ming's explicit "cho merge cả 3", D195).
