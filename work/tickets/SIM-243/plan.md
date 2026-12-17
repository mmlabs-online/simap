Status: READY

# Plan — SIM-243: SiLoteri interval in minutes and schedule anchor: expand migration (GAM-01, GAM-02, D222)

## Scope summary
- Spec GAM-02 *Migration* (`docs/spec-v1.md:3554-3558`): "Expand: add a nullable `draw_interval_minutes` (check 1–1,440)
  and a nullable `schedule_anchor_at` to `lottery_settings`, backfill minutes = hours × 60; keep
  `draw_interval_hours` and its check so the previous image keeps working. [...] Contract (drop `draw_interval_hours`)
  only in a later ticket after the new image is live."
- OQ-322 (`docs/spec-v1.md:5175-5181`, accepted 2026-12-17, "Duyệt mặc định D222"): "expand only in this round [...]
  the old `draw_interval_hours` column and its check stay so the previous image keeps working during the rollout; a
  later contract ticket drops it. During the rollout an old image may open a draw on the old aligned slots; accepted
  (it lasts minutes)."
- D222 (`work/decisions.md:229`): "schema change is expand-first (new minutes and anchor columns, hours kept for the
  previous image, R2)."
- CLAUDE.md R2: forward-only migration, expand then contract, never edit an applied migration.
- Ticket scope: the migration, plus schema-check script and DB tests for the new columns. Reading/writing the columns
  from the app is SIM-244/SIM-245; dropping hours is SIM-247.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | After the migration every existing row has `draw_interval_minutes = draw_interval_hours * 60`; `schedule_anchor_at` is null. | `pnpm schema:check`: new stage 12 seeds rows (hours 4 default, 1, 8, 24) with the previous image's SQL **before** the migration runs; check `48 stage 12 rows backfilled: minutes = hours x 60, anchor null, hours unchanged` passes. Plus `schema.db.test.ts › SIM-243 interval minutes (db) › the migration's backfill statement sets minutes = hours x 60 for every allowed hour value and leaves a set value alone`. |
| 2 | Inserting 0 or 1,441 minutes fails the check; 1 and 1,440 pass. | `schema.db.test.ts › … › minutes 1 and 1440 accepted; 0 and 1441 -> 23514 lottery_settings_interval_minutes_check`; `pnpm schema:check` loop line `45 settings draw_interval_minutes: 1,1440 accepted; 0,1441 refused`. |
| 3 | The previous image's reads and writes of `lottery_settings` still work (hours column and check unchanged). | `schema.db.test.ts › … › previous-image upsert (admin-settings SQL) inserts and updates with hours only; minutes stays as it was; hours 5 still refused by lottery_settings_interval_check`; existing tests `lottery_settings (db) › interval 1,2,3,4,6,8,12,24 accepted …` and `admin-settings.db.test.ts`, `settle.db.test.ts`, `state` DB tests unchanged and green; schema-check `48 previous-image upsert still works on a backfilled row`. |
| 4 | `pnpm migrate:smoke`, `pnpm schema:check` and `pnpm test:db` for lottery pass. | Implementer runs all three against local Postgres (`docker compose -f compose.dev.yml up -d`) and records output in `impl-log.md`; reviewer re-runs `pnpm test:db src/server/lottery` and `pnpm schema:check`. Also `pnpm typecheck`, `pnpm format:check`, `pnpm test`, `pnpm check:layers`. |

## Ming verification after merge
- After deploy, the migration applied cleanly on the shared mmlabs Postgres (`schema_migrations` has
  `20261217170000_lottery_interval_minutes`, or whatever timestamp the implementer picks), and the SiLoteri panel and
  Gaming settings work unchanged (the app does not read the new columns yet).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261217170000_lottery_interval_minutes.sql` (new; timestamp must sort after the newest file at implementation time, today `20261217160000_lottery_any_order.sql`) | Forward-only expand migration: two nullable columns, named check, backfill. | Ticket scope, GAM-02 *Migration*, R2. | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `scripts/schema-check.mjs` | (a) constraint-name list at lines 6107-6120 gains `lottery_settings_interval_minutes_check` (otherwise check "45 lottery_settings constraint names are exact" fails); (b) defaults check at 6214-6231 also asserts both new columns are null; (c) loop at 6232-6242 gains the minutes row; (d) new stage 12 after stage 11 (lines 484-557) seeding pre-migration rows, its lines added to `laterOnly` (559-569) and a `1 later run applies lottery_interval_minutes` check next to 604-607; (e) new section `48 lottery interval minutes (SIM-243)` after section 47 (starts line 7093). | Ticket: "Schema check script and DB tests cover the new columns"; real backfill proof. | No |
| `src/server/lottery/schema.db.test.ts` | New `describe("SIM-243 interval minutes (db)")` after the `SIM-234 any-order schema (db)` block (line 998 onward). | Ticket test plan. | No |

No app code changes (out of scope: SIM-244/SIM-245). `src/server/lottery/admin-settings.ts`, `settle.ts`, `state.ts`
and `src/test/db/lottery.ts` are read only to copy the previous image's SQL into tests.

## Data model / migration
Table `lottery_settings` (created in `db/migrations/20261216110000_lottery_schema.sql`; one row per org, tiny).

| Column | Type | Null | Default | Constraint |
|---|---|---|---|---|
| `draw_interval_minutes` | `integer` | yes | none | `lottery_settings_interval_minutes_check check (draw_interval_minutes between 1 and 1440)` (NULL passes) |
| `schedule_anchor_at` | `timestamptz` | yes | none | none |

Unchanged: `draw_interval_hours integer not null default 4` and `lottery_settings_interval_check` (1,2,3,4,6,8,12,24).

Migration body (house style of the lottery migrations: header comment, `lock_timeout`, one `alter` per change):
```sql
set local lock_timeout = '5s';
alter table lottery_settings add column draw_interval_minutes integer null;
alter table lottery_settings add column schedule_anchor_at timestamptz null;
alter table lottery_settings add constraint lottery_settings_interval_minutes_check
  check (draw_interval_minutes between 1 and 1440);
update lottery_settings set draw_interval_minutes = draw_interval_hours * 60
 where draw_interval_minutes is null;
```
Header comment must state (modelled on `20261217160000_lottery_any_order.sql:1-25`): ticket/decision refs (SIM-243,
GAM-02, D222, OQ-322); expand-only; previous image never names the new columns, its inserts leave minutes NULL (meaning
"derive from hours", the new image reads `coalesce(draw_interval_minutes, draw_interval_hours * 60)`); the accepted
rollout drift (an old image changing hours on a backfilled row leaves minutes stale; no sync trigger, OQ-322); hours and
its check stay until the SIM-247 contract, which drops the check together with the column; rollback is forward-only —
withdrawing means a later migration dropping the constraint and both columns, the previous image is unaffected.
Lock/cost: `add column` with no default is metadata-only on PG 11+; the plain check validates by scanning a tiny table;
the update touches one row per org.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/server/lottery/schema.db.test.ts` › `SIM-243 interval minutes (db)` › `insert (org_id) gives draw_interval_minutes null and schedule_anchor_at null` | AC1 (new rows written by the old image), defaults |
| › `columns: draw_interval_minutes integer nullable no default; schedule_anchor_at timestamptz nullable no default` (information_schema) | column shape |
| › `minutes 1 and 1440 accepted; 0 and 1441 -> 23514 lottery_settings_interval_minutes_check; null accepted` | AC2 |
| › `schedule_anchor_at accepts a timestamptz and null` | column shape |
| › `the migration's backfill statement sets minutes = hours x 60 for every allowed hour value and leaves a set value alone` — reads the migration file with `readFileSync` (pattern at lines 764-765), extracts the `update lottery_settings … ;` statement, runs it in a rolled-back transaction (`inTx` pattern, lines 794-803) over rows for hours 1,2,3,4,6,8,12,24 with minutes reset to null, plus one row with minutes 5; asserts minutes = hours × 60 and 5 kept. Scope rows by the test's org ids so other rows do not matter (the statement itself is unscoped by design; it is a migration). | AC1 (statement semantics) |
| › `previous-image upsert (admin-settings SQL) inserts and updates with hours only; minutes stays as it was; hours 5 still refused by lottery_settings_interval_check` — copy the SQL text of `admin-settings.ts:99-107` verbatim | AC3 |
| `scripts/schema-check.mjs` › stage 12 (before `INTERVAL_MINUTES_VERSION`): orgs with settings rows written by the previous image: default insert (hours 4), hours 1, 8, 24 | AC1 (real pre-migration rows) |
| › `1 later run applies lottery_interval_minutes` | migrator ran the file |
| › `45 lottery_settings constraint names are exact` (updated list) | AC2 constraint name |
| › `45 settings defaults: …` (also minutes null, anchor null) | defaults |
| › `45 settings draw_interval_minutes: 1,1440 accepted; 0,1441 refused` (loop row) | AC2 |
| › `48 columns and types` (`lottery_settings.draw_interval_minutes:integer:YES:`, `lottery_settings.schedule_anchor_at:timestamp with time zone:YES:`) | column shape |
| › `48 stage 12 rows backfilled: minutes = hours x 60, anchor null, hours unchanged` | AC1 |
| › `48 lottery_settings_interval_minutes_check is validated` | constraint is enforced on existing rows |
| › `48 previous-image upsert still works on a backfilled row` (in `tx(…, false)`, admin-settings SQL with hours 6; row updated, hours 6, minutes still 240) | AC3, documents the accepted drift |

No Vitest unit tests: there is no pure logic in this ticket (interval/anchor maths is SIM-244, Domain-focus edge cases
0/1/1,440/1,441 minutes are covered here at DB level).

## Approach
1. `Glob db/migrations/*` and pick a timestamp after the newest file (today: `20261217170000`). Write the migration
   with the header comment and body above. Never edit an existing migration (R2).
2. `schema-check.mjs`: add stage 12 right after the stage 11 block (after line 557), same pattern as stage 11
   (`const INTERVAL_MINUTES_VERSION = "20261217170000"`, copy files `< VERSION` into `stageDir`, `run(stageDir)`),
   seed four orgs' settings rows with the previous image's insert (`insert into lottery_settings (org_id) …` and
   `(org_id, draw_interval_hours)`); add `...stage12Lines` to `laterOnly`; add the "later run applies" check; update
   the section 45 constraint list, defaults check and loop; add section 48 after section 47.
3. `schema.db.test.ts`: add the new `describe` block with the tests above, reusing `expectRefused`, `newOrg`,
   `readFileSync` and a local `inTx` helper.
4. Run `pnpm format`, `pnpm typecheck`, `pnpm test`, `pnpm check:layers`, `pnpm migrate:smoke`, then with local
   Postgres `pnpm migrate`, `pnpm schema:check`, `pnpm test:db src/server/lottery`; record results in `impl-log.md`.

Rules: R2 (forward-only, expand only, previous image keeps working — proven by the previous-image SQL tests); R6
(no new query of org data in app code; the migration's backfill is a schema migration over all rows by nature, and
every test query is scoped by org id); R3 (no config, no secrets; tests never `select *` from `lottery_draws`); R4
(no app changes); R5 (checks green, tests for every new constraint). R1/R7 not touched.

## Specialist input used
From `consult-database-optimizer.md`:
- Adopted: migration SQL shape, `lock_timeout = '5s'`, explicit constraint name, plain (validated) check instead of
  `not valid` (Rec. 1); minutes nullable with no default (Rec. 2); no sync trigger, drift documented in the header
  (Rec. 3); schema-check additions and previous-image tests (Rec. 4); lock/rewrite analysis (Rec. 5); no cross-column
  minutes/hours check (Open questions).
- Adapted: backfill proof. The consult suggested re-running the update in the DB test; I add that, and also the real
  proof via a schema-check stage (the stage 11 pattern at `schema-check.mjs:484-557` already seeds rows before a
  migration), which the consult did not mention.
- Added: the consult missed that "45 lottery_settings constraint names are exact" (`schema-check.mjs:6107-6120`)
  lists constraints exactly and must gain the new name.
- Not adopted: extending the existing defaults test at `schema.db.test.ts:157-175`; the new columns are covered in the
  new SIM-243 block instead, so the SIM-214 tests stay as they are.

## Assumptions
- Gate questions for Ming (plan-approval, High path). All are answered by OQ-322 / the consult defaults, so the plan
  is READY; Ming confirms or overrides at the gate:
  1. **Minutes default.** No column default; rows the previous image inserts during the rollout get NULL, read as
     hours × 60 by the new image. *Default: no default (a default of 240 would contradict hours on old inserts with
     hours ≠ 4).*
  2. **Rollout drift.** No trigger keeps minutes in sync with hours. If an old image changes an org's interval during
     the rollout window, that org's minutes value is stale until an Admin saves again in the new UI. *Default: accept
     (OQ-322: "accepted (it lasts minutes)").*
  3. **No minutes/hours consistency check.** *Default: none (it would refuse the old image's hours-only update on a
     backfilled row).*
  4. **Anchor for already-enabled orgs.** `schedule_anchor_at` stays NULL for every existing row (ticket AC1); how
     SIM-244 treats an enabled org with a NULL anchor (e.g. anchor at its current open draw's time, per OQ-321) is
     decided in SIM-244, not here. *Default: NULL, no backfill.*
  5. **Constraint validation.** A plain check validated at once (table is one row per org), not `NOT VALID` plus a
     later validate. *Default: plain check.*
- Hotspot: `scripts/schema-check.mjs` and `src/server/lottery/schema.db.test.ts` were also edited by SIM-234 (board
  row says BACKLOG, but its migration `20261217160000_lottery_any_order.sql` and section 47 / stage 11 are already in
  the tree). If SIM-234 is not yet on `main` when this branch is cut, expect a rebase; the new stage must come after
  stage 11 and the new migration must sort after `20261217160000`. SIM-235/236 will likely touch the same two test
  files.
- The previous-image SQL copied into tests is the current `admin-settings.ts:99-107` upsert (hours only); `settle.ts:92`
  and `state.ts:52` read explicit column lists, so new columns cannot affect them.
- `pnpm migrate:smoke` uses its own fixture migrations (`scripts/migrate-smoke.mjs`), so it needs no change; it is run
  only as a regression check.

## Blocking questions
None. (Gate questions 1-5 under Assumptions carry defaults already accepted in OQ-322.)

## Split proposal
None (estimated ~150-200 changed lines, mostly tests).
