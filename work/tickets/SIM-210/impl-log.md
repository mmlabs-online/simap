## Attempt 1 — 2026-12-12

### Files touched
| File | Required because |
|---|---|
| scripts/test-db-args.mjs (new) | Pure `buildVitestArgs` test seam |
| scripts/test-db.mjs | Spawns vitest with `buildVitestArgs(vitestBin, process.argv.slice(2))`; header comment |
| scripts/test-db.test.ts | 4 `buildVitestArgs` cases (existing 3 guard tests unchanged) |
| README.md | Step 4 mentions `pnpm test:db <file> [-t <name>]` |
| CLAUDE.md | Commands entry: "accepts test file paths and `-t`" |
| work/tickets/SIM-210/impl-log.md | This log |

### Tests added / changed
- scripts/test-db.test.ts › buildVitestArgs › no extra args / appends file paths / passes -t and flags / does not mutate input
- Skipped the optional "guard exits 2 with file args" case (guards unchanged, run before spawn).

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0
- check:layers: 2267 files, no violations
- test: Test Files 893 passed | 1 skipped (894); Tests 9247 passed | 7 skipped
- build: exit 0
- Manual: `pnpm test:db src/server/members/manage.db.test.ts` (local DB): exit 0, Test Files 1 passed (1), Tests 30 passed. Afterwards `pg_database` showed one `simap_test_*` DB, created during the run and owned by a concurrent SIM-209 vitest process (wt-SIM-209), not this run; this run's DB was dropped. DATABASE_URL never logged.

### Out-of-plan files
None. `.claude/loop.config.md` unchanged (as planned).

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +40 / -4 lines
