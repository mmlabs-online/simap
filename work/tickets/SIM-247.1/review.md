# Review — SIM-247.1

## Attempt 1 — 2026-12-17
Verdict: PASS

Reviewed commit 3124dfeb on `claude/cool-sagan-8o7f6b`, diff `origin/main...HEAD` (16 files).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 2567 files, no violations".
- `pnpm test` — exit 0, "Tests 10812 passed | 7 skipped (10819)" (flaky identity test did not fail).
- `pnpm build` — exit 0 (impl-log said not run locally; reviewer ran it, green).
- `pnpm migrate:smoke` — exit 0, "migrate smoke ok".
- `pnpm schema:check` — exit 0, "schema check ok"; includes "1 later run applies lottery_interval_contract", "1 second run is up to date", "45 lottery_settings constraint names are exact", "45 settings defaults: off, 240 min, …", "48 columns and types", "48 stage 12 rows backfilled …", "48 stage 14 NULL-minute rows got 240; a set value kept", "48 draw_interval_hours column is gone", "48 lottery_settings_interval_check is gone", "48 NULL minutes refused (23502)", "48 lottery_settings_interval_minutes_check is validated".
- `pnpm test:db src/server/lottery src/lib/lottery src/server/points` — exit 0, "Test Files 18 passed (18), Tests 408 passed (408)". Matches impl-log.
- AC3 `rg -n 'draw_interval_hours' src scripts` — 9 matches, exactly the expected set: `scripts/schema-check.mjs:577` (stage 12 seed), `:628` (stage 14 seed b), `:6347` (45 defaults `!("draw_interval_hours" in r)`), `:7472`/`:7477` (48 gone); `src/lib/lottery/settings.test.ts:9,12` (not.toContain); `src/server/lottery/schema.db.test.ts:1444,1448` (gone test).

### R2 / previous-image compatibility (reviewer evidence)
- Forward-only: `git diff --name-status origin/main...HEAD -- db/migrations` shows only `A 20261217200000_lottery_interval_contract.sql` and `M README.md`; no applied migration edited. Timestamp sorts after the latest file `20261217190100_lobby_contract.sql`.
- Previous image never names the column: `git grep draw_interval_hours origin/main -- src ':!*.test.ts'` returns nothing; outside `src`, only applied migrations and schema-check name it (no view, function or trigger depends on the column, so the plain `drop column` cannot be blocked).
- **SIM-247 image run against the post-contract schema:** extracted `origin/main` (git archive) into the scratchpad, added only the new migration file, ran its `pnpm test:db src/server/lottery src/server/points src/lib/lottery`: 402 passed, 9 failed. All 9 failures are schema/test-only assertions that read or write `draw_interval_hours` directly or expect nullable minutes (2 in `admin-settings.db.test.ts`, 7 in `schema.db.test.ts`), i.e. exactly the tests this ticket rewrites or deletes. Every app-code path of the live image (settings read, `settle.ts` select + no-row insert, `state.ts` read, admin upsert, draw/ticket flows) passes, so `coalesce(draw_interval_minutes, 240)` works on the not-null column.
- Transaction / lock behaviour: `db/migrator.js:264-281` wraps each file in `begin … commit` with `rollback` on error and refuses transaction-control statements; the file's `set local lock_timeout = '5s'` (`20261217200000_lottery_interval_contract.sql:12`) overrides the migrator's 10 s inside that transaction. Order is correct: backfill (L14) before `set not null` (L16); explicit `drop constraint lottery_settings_interval_check` (L17, name matches `20261216110000_lottery_schema.sql:44`) before `drop column` (L18). `lottery_settings_interval_minutes_check` kept (schema-check 45/48 and `schema.db.test.ts:1444`).
- Rollback note: in the migration header (L9-11) and in `db/migrations/README.md:499-506` (never below SIM-247 #539; SIM-245 and older fail with 42703; forward-only undo described).

### Acceptance criteria
- [x] AC1 `draw_interval_minutes` is `integer not null default 240`; hours column and its check gone — evidence: schema:check "48 columns and types", "48 draw_interval_hours column is gone", "48 lottery_settings_interval_check is gone", "48 NULL minutes refused (23502)", "45 lottery_settings constraint names are exact"; `schema.db.test.ts:1444` (gone test), columns test (`is_nullable: "NO"`, `column_default: "240"`), null -> 23502 test, `:1459` backfill-statement test (NULL -> 240, 90 kept); all green.
- [x] AC2 migrate:smoke, schema:check, test:db lottery pass; second migrate up to date — evidence: outputs above; schema:check "1 second run is up to date".
- [x] AC3 rg matches only gone assertions and stage-12/14 seeds — evidence: rg output above.
- [x] AC4 no behaviour change — evidence: `settings.test.ts:9` (direct select, no coalesce), `state.db.test.ts:70` and `admin-settings.db.test.ts:190` (row without minutes reads 240, 90 reads 90), no-row defaults kept at `settle.ts:98-106` and `state.ts:257` (`?? 240`, left join); `settle.db.test.ts` unchanged and green.
- [x] AC5 checks green — evidence: all checks above, including `pnpm build`.

Ming verification after merge (not reviewer's; carry in the PR): optional prod NULL-minutes count; migrate log shows `applied 20261217200000_lottery_interval_contract` (on `lock_timeout` failure nothing changed, re-run deploy); Admin › Gaming › SiLoteri, kiosk countdown and My Portal rule show the same interval, one Admin save succeeds; rollback floor is the SIM-247 image (#539).

### Scope
Every code/doc file is in the plan's file list. `work/ming-todo.md` (M-249 closed) and `work/tickets/SIM-247/ticket.md` (state MERGED + handoff) are orchestrator bookkeeping, not code.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R2: forward-only contract after the expand, previous image verified compatible, no applied file edited. R6: reads still go through `orgQuery` scoped by `org_id = $1` (`settle.ts:90-95`, `state.ts:49-57`). R1/R3/R7: no import, config or auth change (check:layers green). R5: new schema tests + schema-check stage 14 and checks 1/45/48.

### Blockers from review agents
None.

### Nits (do not block)
- impl-log `Out-of-plan files: None` does not mention the two `work/` bookkeeping files; harmless.
- impl-log says `pnpm build` not run; the reviewer ran it (green).

### Follow-ups (out of scope)
- `db/migrations/README.md` has no entry for SIM-243's expand migration `20261217170000_lottery_interval_minutes.sql` (already noted by the implementer).
- `20261217170000_lottery_interval_minutes.sql:2-3` header still names "SIM-247" as the contract ticket; it cannot be edited (applied), the new README entry is the correction.
