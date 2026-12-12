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
