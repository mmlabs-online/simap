# Consult: api-platform-engineer (SIM-247)

## Findings

**Ticket and migration context.** `work/tickets/SIM-247/ticket.md` couples two things in one ticket: removing app code that touches hours, and the contract migration (set `draw_interval_minutes` not null with default 240, then drop `draw_interval_hours` and `lottery_settings_interval_check`). The SIM-243 migration (`db/migrations/20261217170000_lottery_interval_minutes.sql`) already left minutes nullable, with a check of 1..1440. It backfilled minutes from hours. It names SIM-247 as the contract step.

**Producers and consumers (src/, non-test).**
- `src/server/lottery/state.ts`
  - Line 44 types `draw_interval_hours`.
  - Line 53 selects `ls.draw_interval_hours` and coalesces minutes with hours.
  - Line 258 emits `intervalHours: settings.draw_interval_hours ?? 4` in the DTO. This is the only producer of the public `intervalHours`.
- `src/server/lottery/admin-settings.ts` (lines 124-138)
  - The upsert writes `draw_interval_hours`.
  - The insert path uses `coalesce($3::int, 4)`, where `$3` is `legacyHoursFor(put.intervalMinutes)`.
  - The conflict path uses `coalesce($3, lottery_settings.draw_interval_hours)`.
  - Because `legacyHoursFor` returns null for non-hour-multiples, the hours column keeps its old value in that case. The old image therefore reads stale hours for such rows. This is the drift already accepted in OQ-322.
- `src/server/lottery/settle.ts:93` reads `coalesce(draw_interval_minutes, draw_interval_hours * 60)`. This is a column read in SQL, so it is a hard dependency on the column.
- `src/lib/lottery/settings.ts`
  - Line 32 builds `LOTTERY_SETTINGS_SELECT` with the same coalesce.
  - Lines 60-64 define `legacyHoursFor`, which uses `LOTTERY_INTERVALS` imported from `src/lib/lottery/types.ts:26`.
  - Line 112 of `src/lib/lottery/types.ts` types `LotteryStateDto.settings.intervalHours`. The comment there already says "Dropped in SIM-247".
- `src/lib/validate/lottery-settings.ts` has no hours references. The PUT validator takes only `intervalMinutes`. `src/lib/validate/lottery-settings.test.ts:61` checks that an old-shape body (`intervalHours`) is rejected.
- UI readers:
  - `readState` in `src/ui/gaming/lottery-api.ts:71` never validates either interval field. It is already lenient and needs no change.
  - `readLotteryRule` in `src/ui/points/points-member-api.ts:187-193` falls back to `intervalHours * 60` when `intervalMinutes` is missing. The fallback can be removed. The `// A server still on the previous image` comment goes with it.
- UI form state, which is separate from the DTO. `intervalHours` in `src/ui/gaming/gaming-state.ts` (lines 20, 41, 61, 89, 151), `SiLoteriSection.tsx` (lines 52, 215-219) and `GamingDemo.tsx:18` is the "hours" input of the Hours + Minutes form, per D222. It is not the DTO field. The acceptance criterion "no `intervalHours` anywhere (grep clean)" conflicts with this. Either rename the form field (for example `drawHours`) or narrow the criterion. Renaming is cleaner.
- Fixtures and tests that must change when the DTO field goes:
  - `src/ui/gaming/lottery-fixtures.ts:46`
  - `src/app/dev/kiosk/KioskDemo.tsx:47` (`intervalHours: 0`)
  - `src/lib/lottery/kiosk-view.test.ts:63,168`
  - `src/lib/lottery/panel.test.ts:38,76`
  - `src/lib/lottery/settings.test.ts` (the `legacyHoursFor` tests)
  - `src/ui/points/points-member-api.test.ts:291,320,332` (the 320 test covers the hours-only fallback)
  - `src/server/lottery/state.db.test.ts:70-77`
  - `src/server/lottery/settle.db.test.ts:114,364`
  - `src/server/lottery/admin-settings.db.test.ts` (lines 162, 192-194, 419, 513-523, 544-555)
  - `src/server/lottery/schema.db.test.ts` (lines 161-192, 1393-1506)
  - `src/test/db/lottery.ts:20-53` (the helper inserts `draw_interval_hours`)
  - `scripts/schema-check.mjs` (lines 577, 6325-6338, 7428-7464)
- `docs/spec-v1.md` lines 3556 and 5177-5179 describe the contract as "only in a later ticket after the new image is live". Update them to say it is done.

## Compatibility analysis

1. **The migration drops a column that the previous image still names.**
   - Mid-rollout, the previous image still runs. A previous image is any image whose `settle.ts`, `state.ts` or `admin-settings.ts` names `draw_interval_hours`.
   - The ticket's "Needs Ming" says SIM-243..245 are deployed. That makes the current deployed image the first one that does not need the column for reads to work.
   - It is not the first image that stops naming it. The deployed code from SIM-243 to SIM-245 still reads and writes hours, as the listing above shows. This ticket's app change removes the last such references.
   - If the migration runs before the new container takes over (the usual migrate-then-swap order), the old container's queries fail. That affects `settle.ts` (draw settlement), `state.ts` (the state endpoint) and `admin-settings.ts` (PUT) with "column does not exist". Settlement failing is the worst case, because draws could stall.
   - A same-release migration would break R2's rule that the previous image keeps working.

2. **Browsers with an old bundle after deploy.**
   - Bundles from before SIM-245 may read only `intervalHours`. Removing the field would make their countdown or interval display NaN or blank until the tab reloads. Bundles from SIM-245 onward read `intervalMinutes` first and so are safe.
   - `readState` does not check interval fields, but render code may use them. This is not verified, so check the pre-SIM-245 bundle's behaviour. Long-lived tabs, such as a kiosk display, are the most exposed.
   - The `readLotteryRule` fallback in the opposite direction (new bundle talking to an old server) only matters during the rollout window. It can go once the server is on the new image everywhere.

3. **Sync and drift.**
   - While the previous image runs, it writes hours and leaves minutes stale or NULL. The new image's coalesce reads minutes first. A row last saved by the old image can therefore show stale minutes. OQ-322 already accepts this.
   - A NOT NULL on minutes is safe only if every row has minutes set. Rows created by an old image after the SIM-243 backfill have NULL minutes. The migration needs a repeat backfill: `update ... set draw_interval_minutes = draw_interval_hours * 60 where draw_interval_minutes is null`, run before `set not null`.
   - Order inside one migration: the backfill, then `alter column set default 240`, then `set not null`, then drop the check and the column. Use `lock_timeout`, as SIM-243 did.
   - `set not null` scans the table under a short lock. That is fine for a table with one row per org.

## Recommendations

1. **Split the ticket into two releases (R2 expand/contract).**
   - **SIM-247a (app-only release).**
     - Stop reading and writing `draw_interval_hours`:
       - `state.ts`: drop the hours select and the `intervalHours` DTO field.
       - `admin-settings.ts`: write only minutes and the anchor.
       - `settle.ts` and `LOTTERY_SETTINGS_SELECT`: use `draw_interval_minutes` directly, with a defensive `coalesce(draw_interval_minutes, 240)`. Pre-migration rows may still hold NULL, so keep the coalesce until the contract step.
     - Remove `legacyHoursFor`, `LOTTERY_INTERVALS` (if unused elsewhere), the `intervalHours` DTO type and the `readLotteryRule` fallback.
     - Update fixtures, tests and the schema-check (the `draw_interval_hours` assertions, kept only where they prove the column still exists and is ignored). Also rename the form field `intervalHours`.
     - Do not run any migration. Because the column is `NOT NULL DEFAULT 4`, inserts that do not name it still succeed. The check on the column only fires for values the app no longer writes.
   - **SIM-247b (contract release).**
     - Ship the migration (backfill, default 240, set not null, drop check, drop column) one deploy after 247a, once 247a is live and no old container runs.
     - Update `schema.db.test.ts`, `scripts/schema-check.mjs`, `src/test/db/lottery.ts` and the DB tests to assert the column is gone and minutes are not null.
   - This is a small extra deploy but it removes the "column does not exist" window. Ticket size S still holds for each part.
   - If Ming insists on a single PR, the acceptable fallback is two PRs or a clear "deploy 247a first" gate. Never put both in one image.

2. **The DTO field removal is safe in 247a only if old bundles are tolerated.**
   - Check what the pre-SIM-245 UI did with `intervalHours` (git history of `SiLoteriSection.tsx` and the kiosk view).
   - If it breaks, either keep the field one more release or accept a reload for stale tabs.

3. **Wire the acceptance criteria to what is checkable.** Fix the grep criterion (form-field rename). Add the "no `draw_interval_hours` outside `db/migrations/` and the schema checks" form for 247a.

4. **Backfill before not-null** in 247b, as above. State in the migration header that rollback is forward-only, as SIM-243 did.

## Risks

- Dropping the column in the same deploy as the app change breaks the old image's draw settlement and its state endpoint during rollout (high).
- Rows written by the old image since SIM-243 have NULL minutes. `set not null` without a repeat backfill makes the migration fail or, with a default, hides a stale value (medium).
- Stale browser tabs (kiosk) may display a wrong interval once `intervalHours` is gone (low to medium, depends on the pre-SIM-245 bundle).
- A grep-clean acceptance criterion that includes the form field forces an unplanned rename (low).
- Skipping `intervalHours` removal from fixtures leaves `LotteryStateDto` out of step with the test data (low).
- The migration is high risk by path (`db/migrations`), so it needs Ming's plan approval (the ticket has Gate: plan-approval).

## Open questions

1. Is Ming fine with two releases? The ticket's "Needs Ming" says "no image that reads draw_interval_hours still runs", which describes the state before 247b, not before 247a. Please confirm the order.
2. What did bundles from before SIM-245 do with `intervalHours`? Do they need to keep working, or is a tab reload acceptable (kiosk displays included)?
3. Should the form field be renamed (for example `drawHours`), or should the grep criterion exclude the form state?
4. Is `LOTTERY_INTERVALS` used elsewhere (UI hints, validators)? The grep shows only `settings.ts` and `types.ts`, so it looks removable.
5. How long should 247a stay live before 247b? One deploy cycle is enough if no old container remains.
