## Attempt 1 — 2026-12-17
Verdict: PASS

Scope reviewed: plan.md step 1 only (app-only, no migration). The `## Split proposal` (SIM-247.1) is out of scope. Diff: `git diff origin/main...HEAD` (commit 6cddde72).

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 2567 files, no violations"
- `pnpm test`: exit 0, "Tests 10812 passed | 7 skipped (10819)" (the known-flaky identity test passed first time)
- `pnpm build`: exit 0 (AC5; the implementer did not run it, so the reviewer did)
- `pnpm test:db src/server/lottery src/lib/lottery src/server/points`: exit 0, "Test Files 18 passed (18), Tests 411 passed (411)"
- `pnpm schema:check`: exit 0, "schema check ok" (schema unchanged; hours still `not null default 4`, minutes nullable)
- AC1 grep `rg -n 'draw_interval_hours|legacyHoursFor|LOTTERY_INTERVALS' src scripts -g '!**/*.db.test.ts' -g '!scripts/schema-check.mjs'`: only the negative assertion in `src/lib/lottery/settings.test.ts:9,13` (the test proving the SELECT does not name the column).
- AC2 grep `rg -n 'intervalHours' src -g '!src/ui/gaming/**' -g '!src/app/dev/gaming/**' -g '!src/lib/validate/lottery-settings.test.ts'`: only the intended negative tests `src/ui/points/points-member-api.test.ts:318,320` and `src/server/lottery/state.db.test.ts:70,75`.

### Acceptance criteria
- [x] AC1 No app code reads or writes `draw_interval_hours`; `legacyHoursFor` and `LOTTERY_INTERVALS` removed. Evidence: AC1 grep above; `src/lib/lottery/settings.ts:32`, `src/server/lottery/settle.ts:93`, `src/server/lottery/state.ts:53`, upsert in `src/server/lottery/admin-settings.ts:123-145` no longer names hours; `src/lib/lottery/types.ts` drops `LOTTERY_INTERVALS` and the DTO field.
- [x] AC2 Public DTO has no `intervalHours`; client has no hours fallback. Evidence: AC2 grep; typecheck green; `src/ui/points/points-member-api.ts:187-188`; `state.db.test.ts` › "settings has intervalMinutes and no intervalHours; ..." passes; `points-member-api.test.ts` › "a body with only intervalHours (no intervalMinutes) is not ok" passes.
- [x] AC3 No behaviour change: minutes read, NULL minutes reads 240. Evidence: `settings.test.ts` › "LOTTERY_SETTINGS_SELECT reads draw_interval_minutes with a 240 fallback ..."; `admin-settings.db.test.ts` › "read returns intervalMinutes: a minutes row gives its minutes; a NULL-minutes row gives 240"; `state.db.test.ts` NULL-row case; `settle.db.test.ts` › "240 -> 60 min ..." and the two "anchor NULL row (240 min)" tests (asserts unchanged at 4 h). All pass.
- [x] AC4 Saves write only minutes; hours keeps its value; previous image still works. Evidence: `admin-settings.db.test.ts` › "saves write minutes only: hours keeps its value after saves of 90 and 360" (hours stays 4) and › "the previous image's upsert still works on a row written by the new image" (kept, `admin-settings.db.test.ts:542-558`). Both pass.
- [x] AC5 Checks green: see Checks.

Ming verification after merge (not verified by the reviewer; the PR must carry these):
1. Before deploying: `select count(*) from lottery_settings where draw_interval_minutes is null and draw_interval_hours <> 4;` expect 0 (else run the SIM-243 backfill by hand, plan Q2).
2. After deploy: Admin › Gaming SiLoteri interval, kiosk countdown and My Portal rule show the same interval; reload kiosk tabs open since before the SIM-245 deploy (Q4).
3. Tell the orchestrator "step 1 live" to unblock SIM-247.1.

### Deploy compatibility (checked)
- New image against the current schema: the new upsert omits `draw_interval_hours`; the column is `not null default 4`, so a first insert gets 4 and an update leaves it unchanged (covered by the "saves write minutes only" DB test against the real schema). `settle.ts:263` insert `(org_id, carried_jackpot)` is unchanged and still valid. Reads use `coalesce(draw_interval_minutes, 240)`, identical to the old `hours * 60` for any row whose hours is the default 4.
- Previous image (SIM-245) against the same schema while both run: it reads `coalesce(draw_interval_minutes, draw_interval_hours * 60)`, and the new image always writes minutes, so it reads the new value. Its own upsert still succeeds on a row written by the new image (kept test). The only stale value is hours on rows saved with a non-hour interval, which neither image reads when minutes is set.
- Divergence window: a row with NULL minutes and hours other than 4 would read 240 on the new image instead of hours × 60. Since SIM-243 every image writes minutes on save and the backfill ran, so only a pre-SIM-243 rollout could leave such a row. Ming verification 1 checks for it before deploy (plan Q2). Accepted by Ming at the plan gate.
- Client bundles: SIM-243+ bundles read `intervalMinutes` first, so dropping `intervalHours` does not affect them. Pre-SIM-243 tabs are handled by plan Q4 (reload once).

### Scope
Every changed file is in the plan's file table. `work/ming-todo.md` (M-248 entry), `work/tickets/SIM-247/*` are workflow files. No `db/migrations/**`, no `*.sql`, no High path touched. `scripts/schema-check.mjs` and `schema.db.test.ts` correctly left alone (plan "Not touched in step 1").

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: no new cross-layer imports (check:layers green). R2: no schema change; previous image keeps working (kept compat test). R6: all queries still go through `orgQuery` with `org_id = $1`; the upsert param renumbering matches `orgQuery` prepending the org id ($2..$9 for 8 values, `admin-settings.ts:135-144`). R7: no auth-code changes. R4: plan files only. R5: new tests for the new SELECT and client reader.

### Blockers from review agents
None.

### Nits (do not block)
- impl-log.md records "pnpm build not run" although plan AC5 lists it; the reviewer ran it green. Run every AC5 check next time.
- `src/lib/lottery/settings.test.ts:11` asserts the exact SQL fragment; a harmless coupling to the string (SIM-247.1 will change it anyway).

### Follow-ups (out of scope)
- SIM-247.1: contract migration per plan `## Split proposal` (High), only after Ming confirms step 1 is live.
- Optional: rename the Admin form's `intervalHours` hours-part field (plan Q3), if Ming wants the grep fully clean.
