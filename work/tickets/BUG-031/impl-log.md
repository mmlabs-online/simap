# Implementation log — BUG-031

## Attempt 1
### Files touched
- `src/server/points/ranking.db.test.ts`: rewrote the EXPLAIN test (seed helper, JSON explain, competing indexes dropped inside a rolled-back transaction, index-name set assertion) and added the control test. Required because the bug lives only there.

### Tests added
- Rewritten `EXPLAIN: earned-in-month query uses points_ledger_org_month_member_idx`.
- New `EXPLAIN control: with the index dropped the plan no longer uses it`.
- Clients are never monkey-patched; `rollback` then `release` in `finally`.

### Evidence
- Drop-the-index proof: temporarily made the positive test also drop `points_ledger_org_month_member_idx`; it failed (received `points_ledger_org_id_key` instead). Reverted.
- Repeated: 10x `pnpm test:db src/server/points/ranking.db.test.ts` all green (16 tests).
- Heavy file first, then ranking file: points.db.test.ts, history.db.test.ts, grants.db.test.ts, each 3x, all green.
- Full `pnpm test:db`: Test Files 76 passed, Tests 1187 passed.
- Checks: format:check, typecheck, check:layers, test, build all exit 0.

### Out-of-plan files
None.

### Follow-ups / residual risk
- The plan's drop list is not exhaustive: `points_ledger_org_id_key (org_id, id)` and `points_ledger_org_member_source_ref_key (org_id, member_id, source, ref)` also lead with `org_id`. They back constraints/FKs and cannot be dropped in the test. The target stays the cheaper path in all runs so far, but the test is not fully independent of statistics.

### Scope self-check
Test-only, one file, no product code or migration.

## Attempt 2 (REWORK 1)

### Files touched
- `src/server/points/ranking.db.test.ts` — required because the review showed the two constraint-backed `org_id` indexes can still win on large current-month data.

### Changes
- After the two `drop index` statements, the same rolled-back transaction runs `alter table points_ledger drop constraint points_ledger_org_id_key cascade, drop constraint points_ledger_org_member_source_ref_key` (constants in `COMPETING_CONSTRAINTS`, no interpolated input). The cascade drops `points_ledger_reverses_fkey` and `wardrobe_unlocks_ledger_fkey`; the rollback restores all. `set local lock_timeout = '5s'` still runs before any DDL.
- Control test now asserts `toEqual([])` (no index path left, Seq Scan).
- If `rollback` throws, the client is discarded with `c.release(err)` instead of returning it to the pool.
- Comment updated.

### Deviation (review-directed)
The drop list grew beyond the plan's two indexes to 2 indexes + 2 constraints. This is needed for the plan's own goal ("the only usable access path left"); not a scope change.

### Evidence
- Drop-the-target proof: also dropping `points_ledger_org_month_member_idx` from the positive test failed (expected the target, received `[]`). Reverted.
- 10x `pnpm test:db src/server/points/ranking.db.test.ts`: 10/10 green.
- missions-api + auto (heavy) with ranking file, 3x: 90 tests passed each time.
- Full `pnpm test:db`: Test Files 76 passed, Tests 1187 passed.
- Large-data scenario (reviewer's B shape): temporary copy of the file seeded 200k extra `grant` rows (2026-12) in another org, then `analyze`; both EXPLAIN tests passed (2 passed). Temp file deleted. It ran inside the throwaway DB that `test:db` creates and drops (a single 200k insert hit the statement timeout, so it was chunked).
- Checks: format, format:check, typecheck, check:layers, test, build all exit 0.

### Out-of-plan files
None.

### Scope self-check
Test-only, one file, no product code or migration.
