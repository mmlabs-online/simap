# BUG-031: EXPLAIN test in ranking.db.test.ts fails when Postgres picks another plan

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | S |
| Areas | db |
| Gate | none |
| Found in | CI `db integration tests` on PR #459 (2026-12-12) |
| Introduced in | unknown (the points ranking ticket that added the test) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-12 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/463 |

## Report
Seen during batch 2026-12-12-2, not by Ming. The CI job `db integration tests` failed on PR #459. That PR made a UI-only change. A re-run of the failed job passed with no code change.

```
FAIL src/server/points/ranking.db.test.ts > music rows in the ranking (db) > EXPLAIN: earned-in-month query uses points_ledger_org_month_member_idx
AssertionError: expected 'Hash Join  (cost=46.20..52.99 rows=1 …' to contain 'points_ledger_org_month_member_idx'
```

## Environment
CI Postgres service, full `pnpm test:db` run (76 files, `fileParallelism: false`).

## Steps to reproduce
Run the full `pnpm test:db` repeatedly. The failure is intermittent; the test passed again on the re-run.

## Expected
The test checks that the ranking query can use `points_ledger_org_month_member_idx`. It should pass whenever that index serves the query, whatever else is in the shared test database.

## Actual
The planner sometimes picks a plan without that index, for example a Hash Join over another `points_ledger` index. The test sets `enable_seqscan = off`, but that only rules out sequential scans, not other indexes. The other candidates are `points_ledger_org_member_created_idx` and `points_ledger_org_actor_month_idx`.

## Root cause
Suspected; to be confirmed in the plan. The test runs `analyze points_ledger` on a table shared with earlier test files in the same database. The statistics, and so the cheapest plan, depend on what those files left behind. Asserting one exact index name in the `explain` text is sensitive to that.

## Scope
- Make the test deterministic while it still proves the query is served by `points_ledger_org_month_member_idx`. Options for the planner to weigh:
  - Explain with settings that leave only the intended access path, for example also turning off bitmap scans or hash joins inside the same `begin … rollback`.
  - Assert on the access path of the `points_ledger` scan node from `explain (format json)` instead of the raw text.
  - Isolate the statistics the test depends on.
- Do not weaken it into a test that would pass if the index were dropped.

## Out of scope
- Product code (`src/server/points/ranking.ts`, `RANKING_SQL`).
- The index itself or any migration.

## Acceptance criteria
- [ ] The test fails if `points_ledger_org_month_member_idx` is dropped. Check by dropping it locally inside a transaction or a throwaway DB, and record the result in impl-log.
- [ ] The test passes in a repeated loop of the full `pnpm test:db`, or of the file after a heavy file has filled `points_ledger` (impl-log).
- [ ] All checks pass.

## Technical notes
- Test file: `src/server/points/ranking.db.test.ts` (around line 245).
- Index: `db/migrations/20261209120000_points_ledger.sql:49` (partial index).
- `pnpm test:db <file>` accepts file paths (SIM-210).

## Notes / answers from Ming
- Plan approved (2026-12-12, batch 2026-12-12-3): defaults accepted (D198).
- Merge approved (2026-12-12, batch 2026-12-12-3).

## Handoff
- 2026-12-12 — claude — BACKLOG; created from the batch 2026-12-12-2 follow-ups (Ming: "tạo ticket cho mấy follow-up đó luôn").
- 2026-12-12 — claude (batch 2026-12-12-3) — PLANNING → IN_PROGRESS → REVIEW → REWORK → REVIEW → DONE. Test-only fix of the ranking EXPLAIN test: inside a rolled-back transaction it drops the competing `points_ledger` indexes and (rework 1) the two constraint-backed `org_id` indexes, then asserts from `explain (format json)` that the scan uses exactly `points_ledger_org_month_member_idx`; the control test (all paths gone) expects `[]`; a failed rollback discards the client. Re-review PASS; the reviewer's large-data scenarios A–E all pick the target index. Security: no 🔴; diff confirmed test-only. Agent calls: planner 1 (sonnet), implementer 2, reviewer 2, security 1 (sonnet). Merge approved (D198).
- 2026-12-12 — claude — DONE → MERGED. PR #463 squash-merged by agent (batch 2026-12-12-3; real tier low; merged on Ming's explicit "cho merge cả 2", D198).
