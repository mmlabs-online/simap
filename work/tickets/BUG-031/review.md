# Review — BUG-031

## Attempt 2 (re-review of REWORK 1, cfccb436) — 2026-12-12
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0.
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: exit 0.
- `pnpm test`: exit 0 (Test Files 893 passed | 1 skipped; Tests 9262 passed | 7 skipped).
- `pnpm build`: exit 0.
- `pnpm test:db src/server/points/ranking.db.test.ts` 10 times in a row: 10/10 green (16 tests each).
- `pnpm test:db src/server/points/points.db.test.ts src/server/points/ranking.db.test.ts` 3 times: 3/3 exit 0 (2 files, 35 tests).
- Full `pnpm test:db`: exit 0 (Test Files 76 passed; Tests 1187 passed). This matches impl-log Attempt 2.
- Adversarial planner check:
  - Setup: a throwaway local DB `bug031_adv`, built with the real migrator, then dropped. Afterwards `pg_database` has 0 rows for that name.
  - Data: the same scenarios A–E as Attempt 1, plus the 300-row org shaped like the test seed and `analyze`.
  - Statement: the exact one at `src/server/points/ranking.db.test.ts:298-300`.

### Acceptance criteria
- [x] "The test fails if `points_ledger_org_month_member_idx` is dropped."
  - The positive test expects `[TARGET_IDX]` (`:318`).
  - In the reviewer's run, dropping the target as well leaves only a Seq Scan, so the helper returns `[]` and the positive assertion would fail. impl-log Attempt 2 records the same (received `[]`).
- [x] The test is deterministic and passes after a heavy file has filled `points_ledger`.
  - With the rework, the target index is the only usable path in all five scenarios. The scan is a Bitmap Index Scan on `points_ledger_org_month_member_idx` in each:
    - A: 200k rows, 1000 orgs, all 2026-12 `grant`. In Attempt 1 this chose `points_ledger_org_id_key`.
    - B: 200k rows, 5 orgs. In Attempt 1 this also chose `points_ledger_org_id_key`.
    - C: only the test org.
    - D: 2k rows, 200 orgs.
    - E: 90 % `purchase`.
  - Every remaining index on `points_ledger` is either keyed on something other than `org_id` or partial with a predicate the query does not imply. That leaves `points_ledger_pkey (id)` and `points_ledger_org_reverses_key ... where reverses is not null`. So the plan no longer depends on statistics.
  - Loops: see Checks.
- [x] "All checks pass." See Checks.

### Verification points from the orchestrator
1. Scenarios A–E all choose the target index. Evidence is above.
2. The rollback restores everything. After all the rolled-back transactions in the throwaway DB:
   - These constraints were all present: `points_ledger_org_id_key`, `points_ledger_org_member_source_ref_key`, `points_ledger_reverses_fkey`, `wardrobe_unlocks_ledger_fkey`.
   - All 7 `points_ledger` indexes were present: pkey, org_id_key, member_source_ref_key, org_reverses_key, org_member_created_idx, org_month_member_idx, org_actor_month_idx.
   - The full `pnpm test:db` (76 files) passed after the ranking file had run. That includes the wardrobe and reversal tests that depend on those FKs, although Vitest's file order is not guaranteed.
3. The control test is meaningful.
   - It now asserts `toEqual([])` (`:320-324`). In all five scenarios the reviewer saw a Seq Scan with the target and all competitors dropped.
   - This proves that no other `org_id` access path is left, which is what makes the positive test independent of statistics. If a later migration adds another index that leads with `org_id`, the control fails and points at the drop list.
4. Clients and locks.
   - No pooled client is patched.
   - `rollback` runs in `finally`. If it throws, the client is discarded with `c.release(broken)` (`:292`, `:304-311`).
   - `set local lock_timeout = '5s'` runs before any DDL (`:296`).
   - The ACCESS EXCLUSIVE locks on `points_ledger` and the FK-drop lock on `wardrobe_unlocks` exist only inside the rolled-back transaction.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R4: one test file plus ticket files. The deviation (2 extra constraints dropped) was directed by the review and is justified in impl-log Attempt 2.
- R5: checks are green and the control test covers the new check.
- R1, R2, R3, R6, R7: not touched.

### Blockers from review agents
None.

### Nits (do not block)
- `:299`: the statement indexes `COMPETING_CONSTRAINTS[0]` and `[1]` by position. Building it with `.map((n, i) => ...)` would keep it right if the list changes. Today the list and the statement match.

### Follow-ups (out of scope)
- None.

## Attempt 1 — 2026-12-12
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check`: exit 0 ("All matched files use the correct format").
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: exit 0 ("2268 files, no violations").
- `pnpm test`: exit 0 (Test Files 893 passed | 1 skipped; Tests 9262 passed | 7 skipped).
- `pnpm build`: exit 0.
- `pnpm test:db src/server/points/ranking.db.test.ts` 10 times in a row: 10/10 green (16 tests each).
- `pnpm test:db src/server/points/points.db.test.ts src/server/points/ranking.db.test.ts`: exit 0 (2 files, 35 tests).
- Adversarial planner check (reviewer, throwaway DB `bug031_adv` built with the real migrator and dropped afterwards, local only): see Issue 1.

### Acceptance criteria
- [x] "The test fails if `points_ledger_org_month_member_idx` is dropped." Evidence: the positive test asserts `toEqual([TARGET_IDX])` (`src/server/points/ranking.db.test.ts:302`). impl-log reports the variant with the target dropped failed with `points_ledger_org_id_key`. The reviewer reproduced this: with the target gone, the plan uses `points_ledger_org_id_key`.
- [ ] The goal in Scope: "Make the test deterministic". Also, "passes in a repeated loop … after a heavy file has filled `points_ledger`". FAILED, see Issue 1. The local loops are green, but the plan still depends on statistics. Plausible ledger contents flip it to another index.
- [x] "All checks pass." Evidence: see Checks above.

### Issues
#### Issue 1 — 🔴 blocker — correctness of the fix (test still statistics-dependent)
- **Where**: `src/server/points/ranking.db.test.ts:246-249` (`COMPETING_IDX`) and `:288` (only `drop index` is used).
- **Expected**: Inside the rolled-back transaction, the target is the only index that can serve `org_id = $1`. Then the plan does not depend on `analyze` results (plan "Chosen approach", D198, ticket Scope).
- **Actual**: Two more indexes lead with `org_id` and stay in place. They are constraint-backed: `points_ledger_org_id_key (org_id, id)` and `points_ledger_org_member_source_ref_key (org_id, member_id, source, ref)` (`db/migrations/20261209120000_points_ledger.sql:24-25`). They are more than a theoretical risk:
  - The `earn_month` equality only helps the target when `earn_month` is selective. When most ledger rows fall in the queried month, its selectivity is about 1. The partial predicate `source <> 'purchase'` only helps when many rows are purchases.
  - In those cases the target scans as many tuples as `org_id_key`, but its tuples are wider (uuid + date + uuid + include int vs uuid + uuid). So `org_id_key` is cheaper.
  - Reviewer run: throwaway DB, test-shaped org (300 rows as in `seedLedger`), `analyze`, the same `enable_seqscan = off` and the same two drops as the test. Results:
    - A: 200k rows, 1000 orgs, all `2026-12` `grant`: **Bitmap Index Scan on `points_ledger_org_id_key`**.
    - B: 200k rows, 5 orgs, all `2026-12` `grant`: **`points_ledger_org_id_key`**.
    - C: only the test org: target.
    - D: 2k rows, 200 orgs, `2026-12` `checkin`: target.
    - E: 200k rows, 90 % `purchase`: target.
  - So a shared test DB whose earlier files wrote many current-month, non-purchase rows makes the rewritten test fail again. The test's `earn` default date is `2026-12-05` and the query month is `2026-12-01`, so that is the normal shape. The bug is not fixed, only made less likely.
- **Fix instruction** (same file, same approach, rolled back as before):
  1. In `explainWithout`, after the `drop index` statements, also neutralise the two constraint-backed paths in the same transaction:
     `alter table points_ledger drop constraint points_ledger_org_id_key cascade, drop constraint points_ledger_org_member_source_ref_key`
     The `cascade` drops the two FKs that depend on `points_ledger_org_id_key`: `points_ledger_reverses_fkey` and `wardrobe_unlocks_ledger_fkey`. Postgres DDL is transactional, so the existing `rollback` in `finally` restores all of it. The reviewer checked this: after the rollback, all 4 constraints exist again. The extra lock on `wardrobe_unlocks` stays inside the same transaction, which already sets `lock_timeout = '5s'`.
     The reviewer ran the same five scenarios A–E with this statement added. All five chose `points_ledger_org_month_member_idx`.
     Keep the constraint names as test constants next to `COMPETING_IDX` (for example `COMPETING_CONSTRAINTS`). Do not interpolate any input.
  2. Strengthen the control test (`:305-308`): expect `toEqual([])` instead of `not.toContain(TARGET_IDX)`. With the target and all competitors gone, the reviewer saw a Seq Scan, so no index is listed. A dropped index can never appear in a plan, so the current assertion is trivially true. `[]` also proves that no other `org_id` path is left. If a future migration adds such an index, the control fails and points to the drop list.
  3. Update the comment at `:280-281` to list what is neutralised. Add an `Out-of-plan`/deviation note in impl-log: the drop list grows from the plan's 2 indexes to 2 indexes + 2 constraints. That is needed for the plan's own stated goal ("the only usable access path left"), so it is not a scope change. Re-run the 10x loop and the heavy-file-first runs, and record them.

### Rules (CLAUDE.md)
No violations found:
- R4: one test file plus the ticket files.
- R1, R2, R6, R7: not touched (no product code, no migration).
- R3: no config or secrets.
- R5: checks green, but see Issue 1 for the test's determinism.

Other points the orchestrator asked about:
- Pooled clients: no client is patched. `pool.connect()` is used directly (`:283`).
- Rollback and release: both run in `finally`, with `release` in a nested `finally` (`:291-296`).
- Locks: the ACCESS EXCLUSIVE locks from `drop index` are taken only inside the `begin … rollback` on that client, after `set local lock_timeout` (`:285-288`).
- Index walk: the JSON walk collects `Index Name` under any node whose `Relation Name` is `points_ledger`, including Bitmap Index Scan children (`:273-277`). This is correct.

### Blockers from review agents
None.

### Nits (do not block)
- `:295`: if `rollback` throws (broken connection), `c.release()` puts a possibly broken client back into the pool. `c.release(err)` with the caught error would destroy it instead.
- `:286`: `set local lock_timeout` runs after `begin`, which is right. Consider also `set local statement_timeout` so a slow planner run cannot hang the file. This is optional.

### Follow-ups (out of scope)
- None.
