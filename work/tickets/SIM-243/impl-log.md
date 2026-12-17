
## Attempt 1 (2026-12-17)

### Files touched
- `db/migrations/20261217170000_lottery_interval_minutes.sql` (new): required because GAM-02 Migration / R2 (expand only: two nullable columns, named check, backfill).
- `scripts/schema-check.mjs`: required because the plan lists the exact-constraint-name list, defaults check, interval loop row, stage 12 (pre-migration rows), "later run applies" check, and section 48.
- `src/server/lottery/schema.db.test.ts`: required because of the plan's `SIM-243 interval minutes (db)` block.

### Tests added
- `schema.db.test.ts` › SIM-243 interval minutes (db): defaults null; column shape; 1/1440/null accepted, 0/1441 refused; anchor timestamptz; backfill statement (read from the migration file, run in a rolled-back tx); previous-image upsert (hours only, minutes unchanged, hours 5 refused).
- schema-check: stage 12, `1 later run applies lottery_interval_minutes`, `45` updates, `48` section (4 checks).

### Check results (local Postgres 127.0.0.1:5432)
- pnpm typecheck: exit 0
- pnpm format:check: All matched files use the correct format.
- pnpm test: exit 0
- pnpm check:layers: no violations (2543 files)
- pnpm migrate:smoke: migrate smoke ok
- pnpm schema:check: schema check ok
- pnpm test:db src/server/lottery: Test Files 5 passed, Tests 175 passed

### Out-of-plan files
None.

### Follow-ups
None.

### Scope self-check
Only the three planned files changed; no app code; hours column and its check untouched.
