# Consult: database-optimizer (SIM-243)

Consult for SIM-243 (SiLoteri interval in minutes and schedule anchor). The plan holds up: both columns nullable, no trigger, and the old image keeps working. Read-only; I changed nothing and ran nothing.

## Findings
- `lottery_settings` is created in `/home/user/simap/db/migrations/20261216110000_lottery_schema.sql`. `draw_interval_hours` is `integer not null default 4`, with `lottery_settings_interval_check` limiting it to (1,2,3,4,6,8,12,24). The table is tiny: one row per org, and it exists only since D210.
- The newest migration timestamp is `20261217160000_lottery_any_order.sql`. The new file must sort after it, for example `20261217170000_lottery_interval_minutes.sql`. Check the folder again at implementation time.
- The previous image writes `lottery_settings` in `src/server/lottery/admin-settings.ts`. Its upsert names `draw_interval_hours` and the other old columns, and never mentions the new ones. It reads with explicit column lists in `settle.ts` and `state.ts`, not `select *`. Two nullable columns therefore cannot break it.
- The old image opens draws from `draw_interval_hours` (`settle.ts:302`, `nextDrawAt`). Nothing there depends on minutes.
- `scripts/schema-check.mjs` has the checks for this table at about lines 6211-6259 (check "45").
  - The defaults test reads `select *` but asserts field by field, so new null columns do not break it.
  - The loop over `[col, oks, bads, con]` is where the minutes check goes.
  - The helpers are `setIns`, `tx` and `refused(…, "23514", constraintName)`.
- `src/server/lottery/schema.db.test.ts` (about lines 151-197, `describe("lottery_settings (db)")`) uses an `insert(orgId, col, value)` helper and `expectRefused`. The defaults test selects explicit columns, so it is unaffected.
- The spec fixes the shape in GAM-02 *Migration* (spec lines 3554-3558) and OQ-322 (lines 5175-5181): expand only, both columns nullable, backfill minutes = hours × 60, hours column and check kept, contract in a later ticket (SIM-247). OQ-322 says outright that an old image may open a draw on the old aligned slots during the rollout, and that this is accepted.

## Recommendations
1. **Migration file** (forward-only, R2). Follow the style of the lottery migrations, with a header comment covering previous-image behaviour, rollback and the contract ticket.
   ```sql
   set local lock_timeout = '5s';
   alter table lottery_settings
     add column draw_interval_minutes integer null,
     add column schedule_anchor_at timestamptz null,
     add constraint lottery_settings_interval_minutes_check
       check (draw_interval_minutes between 1 and 1440);
   update lottery_settings set draw_interval_minutes = draw_interval_hours * 60
    where draw_interval_minutes is null;
   ```
   - Both columns are nullable with no default. Adding them is metadata-only, with no table rewrite.
   - A check on a nullable column passes for NULL (3-valued logic).
   - The ADD CONSTRAINT scan is trivial on a tiny table, so a plain `check` is fine. `not valid` plus a separate validate migration is overkill here.
   - The `update` is one statement, and the table is tiny.
   - Name the constraint explicitly, `lottery_settings_interval_minutes_check`, so tests can assert it.
2. **Leave minutes nullable with no default.** This is what the spec says, and the new image falls back to hours × 60.
   - A default of 240 would let the old image's insert, which only sets hours, create an inconsistent row such as hours = 8 with minutes = 240.
   - NULL keeps the "unset, derive from hours" meaning. A NULL for a row the old image writes is therefore correct, not a gap.
3. **Do not add a sync trigger.** OQ-322 accepts the drift.
   - Hours stays as the old image's source of truth.
   - The new image (SIM-244/245) reads `coalesce(draw_interval_minutes, draw_interval_hours*60)` and writes hours only when the new interval is one of the old allowed values.
   - A trigger would add cost and risk on a High path, and it would conflict with the rule "else leaves hours as it was".
   - Document the one real drift case in the migration header. During the rollout window an old image upserts hours (for example 6) on a row that already has minutes (240). Minutes is then stale, and the new image would read the stale value. This is the smallest acceptable risk, since the window lasts minutes and orgs change the interval rarely. The consumer ticket could note that NULLing minutes on an hours change is not possible without a trigger.
4. **Tests.**
   - Update the schema-check script. The defaults check ("45 settings defaults") should also assert `draw_interval_minutes === null` and `schedule_anchor_at === null`. Add a minutes row to the `[col, oks, bads, con]` loop: oks [1, 1440], bads [0, 1441], constraint `lottery_settings_interval_minutes_check`. Add a column-existence check on `information_schema` for type, nullability and no default.
   - Backfill proof. The migrator smoke or schema-check cannot easily insert pre-migration rows. In `schema.db.test.ts`, re-run the backfill `update` on an inserted row, or run the migration SQL against a pre-seeded row if the test DB setup allows it. At minimum, test that `update … set draw_interval_minutes = draw_interval_hours*60` yields 240 for the default row and equals hours × 60 for each of the 8 allowed hour values. Check how other expand-with-backfill tickets proved this, and reuse that pattern.
   - Add DB tests that the old-image statements still work. This means the existing upsert in `admin-settings.ts` and `src/test/db/lottery.ts` with hours only: the row inserts, minutes stays NULL, and the hours check still refuses 5.
   - Extend the defaults test in `schema.db.test.ts` with `draw_interval_minutes: null` and `schedule_anchor_at: null`.
5. **Lock and rewrite cost.** `ALTER TABLE ADD COLUMN` takes a brief ACCESS EXCLUSIVE lock and does no rewrite on PG 11+ with a null or no default. `lock_timeout = '5s'` is already the house pattern, so keep it. The row count is tiny, so the `update` is harmless.

## Risks
- Rollout drift, as in item 3. It is accepted in OQ-322, but record it in the migration header and the SIM-244/245 notes.
- High path (db, security). A plan-approval gate applies.
- Rollback is forward-only. If withdrawn, a later migration drops the two columns and the constraint. The old image is unaffected either way.
- SIM-247's later contract migration must drop the hours check together with the column. Until then, any new-image write of hours outside the old allowed set would fail the check, which is why the spec says "else leaves hours as it was".

## Open questions
- None blocking. Choose the migration timestamp at implementation time.
- Optional: should minutes get a check tying it to hours when both are set? I recommend no, because it would break the old-image drift case above.

Files: /home/user/simap/db/migrations/20261216110000_lottery_schema.sql, /home/user/simap/scripts/schema-check.mjs (~6211-6259), /home/user/simap/src/server/lottery/schema.db.test.ts (~151-197), /home/user/simap/src/server/lottery/admin-settings.ts, /home/user/simap/src/test/db/lottery.ts, /home/user/simap/docs/spec-v1.md (3554, 5175).
