# Review — SIM-243

## Attempt 1 — 2026-12-17
Verdict: PASS

### Checks (run by reviewer)
Local Postgres at 127.0.0.1:5432, branch HEAD 919010e (implementation e1bfad5), compared with origin/main.
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, "check-layers: 2543 files, no violations"
- `pnpm test`: exit 0, Test Files 1003 passed | 1 skipped, Tests 10592 passed | 7 skipped
- `pnpm build`: exit 0
- `pnpm migrate:smoke`: exit 0, "migrate smoke ok"
- `pnpm migrate`: exit 0, "applied 20261217170000_lottery_interval_minutes (29 ms)"
- `pnpm schema:check`: exit 0, "schema check ok", 0 failures; new or updated lines pass: `1 later run applies lottery_interval_minutes`, `45 lottery_settings constraint names are exact`, `45 settings defaults …`, `45 settings draw_interval_minutes: 1,1440 accepted; 0,1441 refused`, `48 columns and types`, `48 stage 12 rows backfilled: minutes = hours x 60, anchor null, hours unchanged`, `48 lottery_settings_interval_minutes_check is validated`, `48 previous-image upsert still works on a backfilled row`
- `pnpm test:db src/server/lottery`: exit 0, Test Files 5 passed, Tests 175 passed. A run with `-t SIM-243 --reporter=verbose` shows all 6 `SIM-243 interval minutes (db)` tests passing.
These results match impl-log.md attempt 1.

### Acceptance criteria
- [x] After the migration every existing row has `draw_interval_minutes = draw_interval_hours * 60`, and `schedule_anchor_at` is null. Evidence: schema-check stage 12 (`scripts/schema-check.mjs` ~559-581) seeds rows with hours 4 (default), 1, 8 and 24 using the previous image's SQL before the migration runs, and `48 stage 12 rows backfilled …` passes. `schema.db.test.ts` › SIM-243 › `the migration's backfill statement sets minutes = hours x 60 for every allowed hour value and leaves a set value alone` passes.
- [x] Inserting 0 or 1,441 minutes fails the check, and 1 and 1,440 pass. Evidence: `minutes 1 and 1440 accepted; 0 and 1441 -> 23514 lottery_settings_interval_minutes_check; null accepted` passes, and so does schema-check `45 settings draw_interval_minutes: 1,1440 accepted; 0,1441 refused`.
- [x] The previous image's reads and writes of `lottery_settings` still work. The hours column and its check are unchanged. Evidence: the migration only adds columns and a constraint and never touches `draw_interval_hours` or `lottery_settings_interval_check`. `previous-image upsert (admin-settings SQL) …` passes, and its SQL matches `src/server/lottery/admin-settings.ts:99-107` verbatim. Schema-check `48 previous-image upsert still works on a backfilled row` passes. The existing lottery DB suites still pass (175 tests).
- [x] `pnpm migrate:smoke`, `pnpm schema:check` and `pnpm test:db` for lottery pass (see Checks).

Ming verification after merge (for the PR): after deploy, the migration applied cleanly on the shared mmlabs Postgres (`schema_migrations` has `20261217170000_lottery_interval_minutes`), and the SiLoteri panel and Gaming settings work unchanged.

### Issues
None.

### Scope
Implementation commit e1bfad5 changes only the three planned files plus impl-log.md:
- `db/migrations/20261217170000_lottery_interval_minutes.sql` (High path, named in the plan and approved by Ming)
- `scripts/schema-check.mjs`
- `src/server/lottery/schema.db.test.ts`

The other files in `git diff origin/main...HEAD` come from earlier commits on the session branch, not from this ticket's implementation:
- the D222 spec, decision and tickets commit b93dabe
- board, ming-todo and SIM-234/236 bookkeeping

No app code changed. The migration's timestamp sorts after `20261217160000_lottery_any_order.sql`, and no applied migration was edited.

### Rules (CLAUDE.md)
No violations found.
- R2: forward-only expand migration. The hours column and its check are kept for SIM-247. The header documents the rollout drift and how to roll back.
- R6: every test query is scoped by test org ids. The migration's backfill is unscoped by nature.
- R3: no config or secrets.
- R4: stays within the plan.
- R5: green checks, and every new constraint has tests.
- R1 and R7 are not touched.

### Blockers from review agents
None.

### Nits (do not block)
- `schema.db.test.ts` SIM-243 backfill test: the `update` statement runs unscoped over the whole throwaway test database inside a rolled-back transaction. This is harmless and the plan says it is intended. A parallel DB test file writing `lottery_settings` could briefly wait on row locks, but files run against their own database, so in practice this has no effect.

### Follow-ups (out of scope)
- None beyond the planned SIM-244/245 (read and write the new columns) and SIM-247 (contract: drop hours and its check together).
