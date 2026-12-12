Status: READY

# Plan — BUG-031: EXPLAIN test in ranking.db.test.ts fails when Postgres picks another plan

Fast lane (size S, Gate none): no consult. Test-only change, no High path.

## Scope summary
From ticket.md:
- "Make the test deterministic while it still proves the query is served by `points_ledger_org_month_member_idx`."
- "Do not weaken it into a test that would pass if the index were dropped."
- Out of scope: "Product code (`src/server/points/ranking.ts`, `RANKING_SQL`). The index itself or any migration."

### Root cause (confirmed from the SQL)
- `RANKING_SQL` (`src/server/points/ranking.ts:22-29`) reads `points_ledger` with `org_id = $1 and source not in (...) and earn_month = $2::date`, then joins `members`. A `Hash Join` is the top node of every plan for this query (CTE `e` joined to `members`). So "Hash Join" in the failure text is normal and is not the cause. The cause is which index feeds the `points_ledger` side.
- Indexes on `points_ledger` that can serve `org_id = $1`:
  - `points_ledger_org_month_member_idx (org_id, earn_month, member_id) include (amount) where source <> 'purchase'` (`20261209120000_points_ledger.sql:49-50`): the intended one. It is partial. It is usable only because `source not in (..)` implies `source <> 'purchase'`.
  - `points_ledger_org_member_created_idx (org_id, member_id, created_at desc, id desc)` (`20261209120000_points_ledger.sql:47`): same leading column `org_id`, not partial. This is the competitor. A plain or bitmap scan on `org_id` alone, with `earn_month` and `source` as filter, is a valid and similar-cost path.
  - `points_ledger_org_actor_month_idx` (`20261209130000_points_notifications.sql:20`): partial on `source in ('grant','mission')`. The query does not imply that predicate, so it is unusable here. Likewise `points_ledger_org_reverses_key` (`where reverses is not null`).
- The test seeds 300 rows for one org, then runs `analyze points_ledger` on a table shared with earlier files (`fileParallelism: false`, one database). The row-count and `n_distinct`/histogram estimates for `org_id` and `earn_month` depend on what earlier files left behind, and autovacuum may also have analyzed in between. With `enable_seqscan = off` only seq scans are penalised. The cost gap between the month index (more selective, with `include (amount)`) and the `org_id` prefix of `org_member_created_idx` is small (the failing plan costs 46..53, rows=1). The shared stats can flip the winner. The test asserts one index name in the plan text, so a flip fails it. Confirmed as the ticket suspected; no product bug.

### Chosen approach (most robust)
Remove the dependence on statistics instead of tuning them. Inside the existing `begin ... rollback`, drop the two competing `points_ledger` indexes that could serve the query (`points_ledger_org_member_created_idx`, `points_ledger_org_actor_month_idx`). Postgres DDL is transactional, so the rollback restores them. With `enable_seqscan = off`, the only usable access path left is `points_ledger_org_month_member_idx`, whatever the statistics are. Assert on `explain (format json)`: every `points_ledger` scan node uses exactly that index. The JSON check replaces the text `toContain`, so the index name cannot match by accident, for example in a `Filter` line.
- Why not only `enable_bitmapscan = off` / `enable_hashjoin = off`: the plain index scan on `org_member_created_idx` still stays a valid competitor, so the flip remains possible. Disabling the join does not affect the `points_ledger` access path at all.
- Why not isolate statistics: needs a separate database or table, much more setup, and still cost-sensitive.
- The test still fails if the index is dropped (see the control test): with the target index gone, no usable index remains and the plan has no reference to it.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | "The test fails if `points_ledger_org_month_member_idx` is dropped." | Control test `EXPLAIN control: with the index dropped the plan no longer uses it` (drops it in a rolled-back transaction and asserts the helper returns no `points_ledger_org_month_member_idx`). Also, implementer drops the index once in a throwaway DB (temporarily comment out the `create index` in a scratch copy, or `drop index` then run only the main test), confirms the main test fails, records it in impl-log. |
| 2 | "The test passes in a repeated loop of the full `pnpm test:db`, or of the file after a heavy file has filled `points_ledger`." | impl-log records: (a) `for i in $(seq 1 10); do pnpm test:db src/server/points/ranking.db.test.ts || break; done` all green; (b) `pnpm test:db <heavy points_ledger test file> src/server/points/ranking.db.test.ts` (the implementer finds the heaviest by `grep -l "insert into points_ledger" src/**/*.db.test.ts`; order is file order) green, repeated at least 3 times. Needs a local `DATABASE_URL` (`docker compose -f compose.dev.yml up -d`). |
| 3 | "All checks pass." | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db` (CI, and locally for the file). |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/points/ranking.db.test.ts` | Rewrite the EXPLAIN test (lines 245-269): drop the competing indexes inside the transaction, JSON explain, assert index names; add one control test | The only place the bug lives | No |

No other file is touched. No product code, no migration.

## Data model / migration
None. (The test drops indexes only inside a transaction that is always rolled back.)

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `ranking.db.test.ts` › `music rows in the ranking (db)` › `EXPLAIN: earned-in-month query uses points_ledger_org_month_member_idx` (rewritten) | Positive. Seeds as today (300 rows, `analyze`). In one connection: `begin`, `set local lock_timeout = '5s'`, `set local enable_seqscan = off`, `drop index points_ledger_org_member_created_idx`, `drop index points_ledger_org_actor_month_idx`, `explain (format json) ${RANKING_SQL}` with `[s.orgId, "2026-12-01"]`. Collect `Index Name` of all plan nodes (recursive over `Plans`) whose `Relation Name` is `points_ledger`, including `Bitmap Index Scan` children, which carry no `Relation Name`: walk the `points_ledger` node's subtree. Assert the set equals `{points_ledger_org_month_member_idx}`. Always `rollback` in `finally` before `release`. |
| same describe › `EXPLAIN control: with the index dropped the plan no longer uses it` (new) | Negative control, fails the proof if the helper were lenient. Same transaction setup, but also `drop index points_ledger_org_month_member_idx`. Assert the collected index names do not contain it (the plan is a Seq Scan / other path). Proves the check is sensitive to the index and so would fail on a dropped index. |

Both tests share a small local helper `explainLedgerIndexes(dropExtra: string[])` in the test file (pure plumbing, no export). The seed loop moves into a helper or `beforeAll` of the describe so both tests reuse one seeded org; the data must stay identical (300 rows, same sources and months).

## Approach
1. In `ranking.db.test.ts`, extract the seeding into a helper (same 300 rows, then `analyze points_ledger`).
2. Add `ledgerIndexNames(plan)`: parse `plan.rows[0]["QUERY PLAN"]` (an array; the node is `[0].Plan`), walk `Plans` recursively. Once inside a node with `Relation Name === "points_ledger"` (or a `Bitmap Heap Scan` on it), collect every `Index Name` in that subtree.
3. Write `explainWith(dropIndexes: string[])`: `begin`; `set local lock_timeout = '5s'`; `set local enable_seqscan = off`; the `drop index` statements (identifier names are constants in the test, not user input); `explain (format json)`; `finally { rollback; release }` (rollback also on error, so a failed assertion never leaves a poisoned open transaction in the pool).
4. Positive test: drop the two competitors; expect names equal `["points_ledger_org_month_member_idx"]`. Control test: drop the two competitors and the target; expect names not to contain the target.
5. Locking: `drop index` takes ACCESS EXCLUSIVE on `points_ledger` until the rollback. This is safe because `pnpm test:db` runs files serially (`fileParallelism: false`) in a throwaway database, and the lock is held for one `explain`. `lock_timeout` makes a surprise contention fail fast instead of hanging.
6. Rules: R4 (stay in the plan: test only), R5 (new check has a control; checks green). R1/R2/R6 are unaffected (no product code, no schema change).

## Specialist input used
None (fast lane).

## Assumptions
- `NOT_EARNED_SQL` includes `'purchase'`, so the partial-index predicate is implied (the existing test passed on that assumption). Not re-read; the implementer sees it in the first positive run.
- Hotspot: `src/server/points/ranking.db.test.ts` could also be edited by another open points ticket; a rebase may be needed. None known.
- The `explain` runs through `pg` with parameters (extended protocol, unnamed statement), so the planner sees the real `$1`/`$2` values (custom plan). That stays as in the current test.
- The `points_ledger` table name stays unqualified (default `public` schema in the throwaway DB, as the current test already assumes).

## Blocking questions
None.

## Split proposal
None.
