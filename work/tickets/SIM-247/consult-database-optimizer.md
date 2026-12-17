# Consult: database-optimizer (SIM-247)

SIM-247 consult (db). Read-only. Files read: the two migrations (the first via the 20261217170000 file, the schema via grep), schema-check.mjs sections 45/48, settings.ts, admin-settings.ts, and a repo-wide grep.

## Findings
1. Expand state: draw_interval_hours is `integer not null default 4` with `lottery_settings_interval_check` (1,2,3,4,6,8,12,24). Minutes is nullable with no default, with `lottery_settings_interval_minutes_check` (1..1440). `schedule_anchor_at` stays nullable and is untouched.
2. The old image has two write shapes.
   - SIM-243..245 image (still writes hours): `admin-settings.ts:124-135` upserts `draw_interval_hours` using `legacyHoursFor` (null for non-legacy minutes, so `coalesce($3,4)` on insert). It also writes minutes. So it never leaves minutes NULL.
   - Pre-SIM-243 image (the true "previous image" in the migration comment): its inserts never name minutes, so minutes is NULL. Ming says SIM-243..245 are deployed, so that image should be gone. But rows written by it in the rollout window can still have NULL minutes, and the backfill in 20261217170000 ran only once.
3. App references to `draw_interval_hours` (SQL):
   - `src/lib/lottery/settings.ts:32` (coalesce select) and `:60-64` (`legacyHoursFor`, plus `LOTTERY_INTERVALS` in `types.ts:26`, which is used only by it).
   - `src/server/lottery/admin-settings.ts:124-139`.
   - `src/server/lottery/settle.ts:93`.
   - `src/server/lottery/state.ts:44,53,54,258`. `state.ts:258` maps to the public `intervalHours: settings.draw_interval_hours ?? 4`.
   - `src/test/db/lottery.ts:20,43-53`. Helper option `intervalHours` and the upsert; `intervalMinutes` is added via `extra`.
4. Tests and scripts that name the column:
   - `src/server/lottery/schema.db.test.ts`: 161-192 (defaults and check), 1393-1411 (the "minutes null" test), 1415-1423, 1478-1513 (the old-image upsert and backfill tests).
   - `admin-settings.db.test.ts`: 162, 192-194, 419, 513-525, 544-555.
   - `settle.db.test.ts`: 114, 364. `state.db.test.ts`: 70-77.
   - `scripts/schema-check.mjs`: line 577 (insert with hours, probably stage 12 seeding), 6316-6352 (section 45), 7398-7470 (section 48).
5. `intervalHours` has three distinct meanings, so the "grep clean" AC is ambiguous.
   - Public API field: `types.ts:112` and `state.ts:258`. Also the fallback in `src/ui/points/points-member-api.ts:187-191`, which reads old-server responses, plus its tests at 291, 320, 332.
   - UI form field for the hours part of the hours+minutes picker: `src/ui/gaming/gaming-state.ts`, `SiLoteriSection.tsx:52,215-219`, `GamingDemo.tsx`, and tests. This is unrelated to the DB column. Renaming it is churn, and R4 covers it.
   - Test fixtures: `kiosk-view.test.ts`, `panel.test.ts`, `lottery-fixtures.ts`, `settle.db.test.ts:114`, `KioskDemo.tsx:47`, `lottery-validate` test, `lottery-settings.test.ts:61`.
6. Schema-check section 45 loop `[draw_interval_hours, ...]` (line 6338) must be removed. The 45 defaults check changes: `draw_interval_minutes === 240`, no hours property. Section 48 (7398-7470) asserts nullable YES, no default, hours unchanged and the previous-image upsert. It must flip to NOT NULL with default 240, hours column absent, and the check absent. Stage 12 seeds via hours (`s12Orgs`). Stage 12 seeding and the 48 backfill check are run against a DB migrated through some stage, so the stage-12 DB shape needs checking: if stage 12 is before the contract migration, the seed can stay and a new assertion block goes after. Otherwise it must be rewritten to seed minutes.

## Recommendations
A. Order and shipping. The drop must not ship in the same deploy as the app change. Ming confirmed SIM-243..245 are live, and that image still writes `draw_interval_hours` in the upsert (insert column list and on-conflict set). If the new migration runs before the new image takes over (the usual migrate-then-roll order), the old image's upsert fails with 42703 on every Admin settings save. So choose one of two:
   - (Preferred, two-step) Ship the app change in the current PR as a first release: remove all hours reads and writes, and keep the DB column. Then add the contract migration as the next release. This breaks the single-PR constraint "Làm gộp một PR", but only for the migration file.
   - (Single PR, safe) Split the contract in two migrations inside one PR. Either way the drop of hours is the one deploy-risk step: the old image's Admin PUT fails between migration and image swap, and that window is short and affects only Admin settings saves.
   Recommend telling Ming plainly: hours-drop in the same release as the app change gives a short window where settings saves 500 (in `saveLotterySettings`, rolled back by `withTx`, no partial write). Reads (`settle.ts`, `state.ts` selects) also break, which is worse: the old image's `settle`/`state` selects name `draw_interval_hours`, so the kiosk/state API and the settle job error until the new image is live. This makes the two-release split the right choice, since the ticket's own Needs Ming ("no image that reads draw_interval_hours still runs") is only true once the new app code is deployed.
   So: release 1 = app code change only (no migration). Release 2 = the contract migration, run after Ming confirms release 1 is live.
B. Migration SQL shape (release 2), forward-only, one file, timestamp after 20261217170000:
```sql
set local lock_timeout = '5s';
-- backfill rows the previous image wrote in the rollout window
update lottery_settings set draw_interval_minutes = draw_interval_hours * 60
 where draw_interval_minutes is null;
alter table lottery_settings alter column draw_interval_minutes set default 240;
alter table lottery_settings alter column draw_interval_minutes set not null;
alter table lottery_settings drop constraint lottery_settings_interval_check;
alter table lottery_settings drop column draw_interval_hours;
```
   - Do the backfill before the same transaction's `set not null`. Both are in the migrator's single transaction (confirm with the tudocuatui migrator). Rows inserted concurrently by an old pod between update and `set not null` would fail the NOT NULL scan. Since release 1 is live first, no writer leaves NULL then.
   - `set default` before `set not null` is not required but is harmless. Dropping the column drops its check automatically; the explicit drop is for clarity and fails if the name is wrong, so it is a useful guard.
   - Keep `lottery_settings_interval_minutes_check` (1..1440) as is.
   - `set not null` takes ACCESS EXCLUSIVE and scans the table. The table has one row per org, so the lock is milliseconds. `drop column` is metadata-only. `lock_timeout` 5s fails the migration cleanly if a long transaction holds the table, and it is safe to rerun.
C. Code to change in release 1:
   - `LOTTERY_SETTINGS_SELECT`: select `draw_interval_minutes as interval_minutes`, with no coalesce.
   - `saveLotterySettings`: drop `draw_interval_hours` from the insert and on-conflict lists and its `$3` parameter. Renumber params, or pass `put.intervalMinutes` as `$3`. Remove `legacyHoursFor` and `LOTTERY_INTERVALS`, and delete `settings.test.ts`.
   - On insert, minutes is provided. For an org with no row the insert still works. For the `select ... from (select $1::uuid)` shape nothing else changes.
   - `settle.ts:93`, `state.ts:44,53-54,258`: select minutes directly and remove `intervalHours` from the public state type (`types.ts:112`) and from `points-member-api.ts:187-191` (the old-server fallback, which a server-and-client in one Next.js app no longer needs after this release).
   - Release-1 safety problem: until the migration, the DB still has `draw_interval_hours not null default 4`, so inserts that omit it keep working. Good. Rows the app inserts have hours = 4 while minutes may be 90. That is stale but unread. Fine, and it is why release 1 must stop reading hours.
   - Test helper `src/test/db/lottery.ts`: remove `intervalHours` and the hours column. For release 1 the DB tests run against the pre-contract schema (hours still present), so tests that insert without hours still pass.
D. Schema check and tests (release 2, when the migration lands):
   - Section 45: delete the hours loop entry. Defaults check: `draw_interval_minutes === 240`. Add `r.draw_interval_hours === undefined`.
   - Section 48: replace with is_nullable NO, default 240, hours column absent from information_schema, `lottery_settings_interval_check` absent from pg_constraint, and a NULL-minutes insert refused with 23502.
   - Stage 12 backfill check: rewrite as "NULL-minute rows seeded before this migration got hours x 60". Stage 12 still has to seed with hours, and that is only possible if the seed happens before the contract migration in the stage order. Otherwise reseed via minutes and drop the check.
   - Remove the "previous-image upsert still works" check (7451-7469). It cannot hold after the drop.
   - `schema.db.test.ts` 161-192, 1393-1411, 1415-1423, 1478-1513 and `admin-settings.db.test.ts` and `settle.db.test.ts` need the same rewrite.
   - Add a test for the backfill: seed a NULL-minutes row, run the contract SQL, assert minutes = hours x 60 and NOT NULL.
E. AC: restate "grep clean" as "no `draw_interval_hours` or `legacyHoursFor` and no `intervalHours` in the API response type or `points-member-api`". Keep the UI form field `intervalHours` (hours part of the picker) out of scope, with a comment saying so, or rename it to `hoursPart` as a separate follow-up. A literal grep for `intervalHours` will never be clean without that rename.

## Risks
- Same-release drop: old image 500s on settings PUT, and the old image's selects in `settle`/`state` break (see A). The kiosk and settle job are affected. Mitigation: two releases.
- Running the contract migration while an old pod still serves traffic (rolling deploy) has the same effect for the rollout window. Ming's "Đã deploy" confirms 243..245 live, not that the SIM-247 app change is.
- A NULL-minutes row created between backfill and `set not null` fails the migration. The `lock_timeout` and single transaction keep this safe, but a failed migration blocks the deploy. Re-run after the old pods drain.
- Draw schedule drift: rows where hours and minutes disagree (accepted drift in OQ-322, an old image saved hours after a new UI saved minutes) lose the stale hours value on drop. Reads already prefer minutes, so there is no behaviour change. The only exposure is the NULL case, covered by the backfill.
- Irreversible: dropping the column loses the data. Forward-only is the rule (R2), and minutes is the source since release 1.
- The ticket is High-path? It is db plus api, and `db/migrations` is probably a High path in `.github/risk-tiers.yml`, so expect the plan-approval gate.

## Open questions
1. Two releases (app first, migration after Ming's go) or one PR with the migration included? I recommend two. If Ming wants one PR, make the migration a separate commit and hold the PR merge until the app image rolls out before running `pnpm migrate`. Does the deploy run migrations before or after the image swap? That decides the window.
2. Should the public `intervalHours` field be removed or kept for older clients? `points-member-api.ts` has a fallback for an old server, so removing it from the response is safe only once client and server deploy together (one Next.js app, so yes).
3. Is the UI form field `intervalHours` to be renamed, or is the AC's grep to exclude it?
4. Is the default 240 desired on the column, given that `LOTTERY_SETTINGS_DEFAULTS.intervalMinutes` is also 240? They agree.
5. Does stage 12 in schema-check run before or after the pending migration, and should it keep seeding via hours?
