Status: READY

# Plan — SIM-247.1: Drop lottery_settings.draw_interval_hours: contract migration (GAM-02, D222)

> This is slice 2 of SIM-247. Ming approved it with the SIM-247 plan ("Duyệt plan SIM-247": two releases, column
> default 240). Its precondition is met: Ming said "Step 1 live" on 2026-12-17, and SIM-247 (#539) is deployed. The
> **High path** is `db/migrations/**`, so this plan goes to the plan-approval gate.

## Scope summary
- Ticket *Goal*: "Contract step of GAM-02 *Migration* (D222, OQ-322, R2): `draw_interval_minutes` becomes not null
  with default 240; `draw_interval_hours` and `lottery_settings_interval_check` are dropped."
- Ticket *Scope*: "Forward-only contract migration: backfill NULL minutes to 240, default 240, not null, drop
  `lottery_settings_interval_check`, drop `draw_interval_hours`." / "App reads select `draw_interval_minutes` directly
  (no `coalesce(…, 240)` on the column; no-row defaults stay)." / "`db/migrations/README.md` entry;
  `scripts/schema-check.mjs` stage 14 and sections 45/48; `schema.db.test.ts` and lottery DB tests updated."
- Ticket *Out of scope*: "Any behaviour change. Renaming the Admin form's `intervalHours` field."
- Spec GAM-02 *Migration* (`docs/spec-v1.md:3554-3560`): "Contract (drop `draw_interval_hours`) only in a later ticket
  after the new image is live. SIM-247 (app only) stops reading and writing hours and drops `intervalHours` from the
  public API; SIM-247.1 drops the column after that image is live."
- OQ-322 (`docs/spec-v1.md:5177-5183`, accepted): "the old `draw_interval_hours` column and its check stay so the
  previous image keeps working during the rollout; a later contract ticket drops it."
- Expand migration header (`db/migrations/20261217170000_lottery_interval_minutes.sql:2-3`): "The contract step (drop
  draw_interval_hours and lottery_settings_interval_check together) is SIM-247, after the new image is live."
- CLAUDE.md R2: "forward-only SQL migration (… expand then contract, so the previous image keeps working); never edit an
  applied migration."
- `work/tickets/SIM-247/plan.md` › `## Split proposal`: the migration SQL, file list, schema-check and test changes.
  This plan re-verifies every line reference in it against the current code.

**The previous image is SIM-247 (#539).** In the current code it never names `draw_interval_hours`. The only remaining
references to the column are in tests and `scripts/schema-check.mjs`. It reads a NULL minutes value as 240:
`settings.ts:32`, `settle.ts:93` and `state.ts:53` use `coalesce(draw_interval_minutes, 240)`. Its upsert
(`admin-settings.ts:123-128`) writes only minutes and the anchor. So the drop cannot break the running image. Images
from SIM-245 or older would break.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | After `pnpm migrate`, `draw_interval_minutes` is `integer not null default 240`; `draw_interval_hours` and `lottery_settings_interval_check` are gone (ticket AC1) | `pnpm schema:check` passes the checks "48 columns and types", "48 draw_interval_hours column is gone", "48 lottery_settings_interval_check is gone", "48 NULL minutes refused (23502)" and "45 lottery_settings constraint names are exact". `schema.db.test.ts` › "SIM-247.1 contract: …" tests (see *Tests to write*). |
| 2 | `pnpm migrate:smoke`, `pnpm schema:check` and `pnpm test:db` for lottery pass; a second `pnpm migrate` is up to date (ticket AC2) | Run the commands against local Postgres (`compose.dev.yml`). `schema:check` › "1 later run applies lottery_interval_contract" and "1 second run is up to date". `pnpm test:db src/server/lottery` is green. A second `pnpm migrate` prints `up to date` (`db/migrator.js:255-256`). Record the outputs in `impl-log.md`. |
| 3 | `rg -n 'draw_interval_hours' src scripts` matches only the "column is gone" assertions and the stage-12/14 seeds (ticket AC3) | Run the command. Expected matches and nothing else: `scripts/schema-check.mjs` stage-12 seed (today L577), stage-14 seed (b), the 45 defaults check (`!("draw_interval_hours" in r)`) and check 48 "column is gone". `schema.db.test.ts` › the "SIM-247.1 contract: … gone" test. `src/lib/lottery/settings.test.ts` › the `not.toContain("draw_interval_hours")` assertion, which is also a "gone" assertion. Record the output in `impl-log.md`. |
| 4 | No behaviour change: a row reads the same interval as before; no row still gives 240 | `settings.test.ts` › "LOTTERY_SETTINGS_SELECT reads draw_interval_minutes directly …". `state.db.test.ts` and `admin-settings.db.test.ts` › the retitled "row inserted without minutes reads the column default 240" tests, plus the no-row case (`state.ts:257` `?? 240`, `settle.ts:98-106` defaults). All existing lottery DB tests pass, `settle.db.test.ts` unchanged. |
| 5 | Checks green | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm test:db` (CI). `pnpm schema:check` and `pnpm migrate:smoke` locally, because the ticket changes `db/migrations` (`loop.config.md:37`). |

## Ming verification after merge
1. *Optional, before merging. A read-only check on prod:*
   `select count(*) from lottery_settings where draw_interval_minutes is null;`
   Any count is fine because the migration backfills those rows with 240, the value the live SIM-247 image already
   serves for them.
2. On deploy, the migrate log shows `applied 20261217200000_lottery_interval_contract`. If it fails on `lock_timeout`
   (5 s), nothing changed (one transaction). Re-run the deploy.
3. After deploy, check that these still show the same interval as before:
   - Admin › Gaming › SiLoteri (interval hours + minutes)
   - the kiosk countdown
   - the My Portal rule

   Also check that one Admin save of the settings succeeds.
4. **Rollback note:** from now on, never roll the app back below the SIM-247 image (#539). SIM-245 and older images name
   `draw_interval_hours` and fail with 42703.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261217200000_lottery_interval_contract.sql` (new) | The SQL under *Data model / migration*. | Ticket scope bullet 1 | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | Append after the last entry (today L490-498, "Lobby contract"): "Lottery interval contract (SIM-247.1, GAM-02, D222, OQ-322, `20261217200000_lottery_interval_contract.sql`)". It covers the backfill to 240, default 240 + not null, the explicit drop of the check, then the column; `lottery_settings_interval_minutes_check` is kept. Previous image (R2): SIM-247 never names hours and reads NULL as 240. Rollback note: never below SIM-247; the forward-only undo re-adds `draw_interval_hours integer not null default 4`, backfills it and restores the check. | Ticket scope bullet 3; repo convention (one entry per migration) | **Yes** (`db/migrations/**` also matches the README; the Split proposal said "No") |
| `src/lib/lottery/settings.ts` | L25-35: the `intervalMinutes` branch emits `"draw_interval_minutes as interval_minutes"` (no coalesce, no cast). Doc comment: "the interval is `draw_interval_minutes` (not null since SIM-247.1)". | Ticket scope bullet 2 | No |
| `src/lib/lottery/settings.test.ts` | L8-15: the test expects `"draw_interval_minutes as interval_minutes"`, `not.toContain("coalesce")` and keeps `not.toContain("draw_interval_hours")`. Retitle. | Follows the change (R5) | No |
| `src/server/lottery/settle.ts` | L93: `select enabled, draw_interval_minutes as interval_minutes,`. L98-106 no-row defaults stay. | Scope bullet 2 | No |
| `src/server/lottery/state.ts` | L53: `ls.draw_interval_minutes as interval_minutes` (left join: NULL only when there is no row). L44 type stays `number \| null`. L257 `?? 240` stays (no-row default). | Scope bullet 2 | No |
| `scripts/schema-check.mjs` | Stage 14, the check-1 line, and sections 45 and 48 (see *Data model / migration* › schema-check). | Scope bullet 3 | No |
| `src/server/lottery/schema.db.test.ts` | See *Tests to write*. Edits at L157-175 and L186-197, and in `describe("SIM-243 interval minutes (db)")` L1390-1520. | Scope bullet 3 | No |
| `src/server/lottery/admin-settings.db.test.ts` | Delete L512-521 ("saves write minutes only: hours keeps its value …") and L542-558 ("the previous image's upsert still works …"): both name the dropped column. Retitle L190 (see tests). | The column is gone | No |
| `src/server/lottery/state.db.test.ts` | Retitle L70 (see tests). The body stays: L79's `insert (org_id, enabled)` now gets the column default 240. | The test title says "NULL minutes", which can no longer exist | No |
| `docs/spec-v1.md` | L3559-3560: change "SIM-247.1 drops the column after that image is live." to "SIM-247.1 dropped the column and its check and made minutes not null, default 240." | Keep the spec true (it is the source of truth) | No |

Not touched, with reasons:
- `src/server/lottery/admin-settings.ts`: since SIM-247 it neither reads nor writes hours. L76-78 doc comment stays
  true.
- `src/server/lottery/settle.db.test.ts`: SIM-247 already moved it to minutes (L355-391). It does not name the column.
- `src/test/db/lottery.ts`: it always writes `draw_interval_minutes` (L41-51, default 240) and never names hours.
- The UI form field `intervalHours` (`src/ui/gaming/**`, `GamingDemo.tsx`) and `src/lib/validate/lottery-settings.test.ts`
  are out of scope (ticket) and do not touch the column.
- Applied migrations, including `20261217170000_lottery_interval_minutes.sql` (R2: never edit an applied file). Its
  header still says the contract is "SIM-247"; the README entry corrects that.

## Data model / migration
**Table `lottery_settings` after the migration:**
- `draw_interval_minutes integer not null default 240` with `lottery_settings_interval_minutes_check` (1..1440), kept.
- `draw_interval_hours` dropped.
- `lottery_settings_interval_check` dropped.
- `schedule_anchor_at` unchanged.

**New file** `db/migrations/20261217200000_lottery_interval_contract.sql`. The timestamp is after the latest file on
main, `20261217190100_lobby_contract.sql`; no file dated 20261218 or later exists.
```sql
-- SIM-247.1 (GAM-02 Migration, D222, OQ-322, R2): contract step of SIM-243 (20261217170000_lottery_interval_minutes).
-- Runs only after the SIM-247 image is live. That image never reads or writes draw_interval_hours and reads a NULL
-- draw_interval_minutes as 240 (coalesce(draw_interval_minutes, 240)).
-- 1. Backfills NULL minutes with 240, the value the live image already serves for them. Such rows come only from the
--    settle insert for an org without a settings row; their hours is the default 4, so this equals hours x 60.
-- 2. draw_interval_minutes gets default 240 and NOT NULL. The scan is one row per org, under lock_timeout.
-- 3. Drops lottery_settings_interval_check explicitly (fails loudly if the name is wrong), then draw_interval_hours.
-- lottery_settings_interval_minutes_check (1..1440) stays.
-- Rollback note: never roll the app back below the SIM-247 image after this. SIM-245 and older images name
-- draw_interval_hours and fail with 42703. Forward-only: the undo is a new migration that re-adds
-- draw_interval_hours integer not null default 4, backfills it from minutes and restores the check.
set local lock_timeout = '5s';

update lottery_settings set draw_interval_minutes = 240 where draw_interval_minutes is null;
alter table lottery_settings alter column draw_interval_minutes set default 240;
alter table lottery_settings alter column draw_interval_minutes set not null;
alter table lottery_settings drop constraint lottery_settings_interval_check;
alter table lottery_settings drop column draw_interval_hours;
```
- The `update` must stay a single line starting with `update lottery_settings` and ending in `;`. The new
  `schema.db.test.ts` test extracts it with the regex already used at `schema.db.test.ts:1466`.

**Migrator transaction (verified).** `db/migrator.js:264-279` runs each pending file inside its own `begin` … `commit`.
- It first sets `set local lock_timeout = '10s'`, `statement_timeout = '5min'` and `simap.migrating = 'on'`, then runs
  the file as one `client.query(file.sql)`.
- On any error it runs `rollback` (L280-281). The backfill, `set not null` and both drops are therefore atomic.
- The file's `set local lock_timeout = '5s'` is valid inside that transaction and overrides the migrator's 10 s for the
  rest of it. Every recent migration uses the same line, e.g. `20261217190100_lobby_contract.sql:11` and
  `20261217170000_lottery_interval_minutes.sql:14`.
- The file has no transaction-control statement. The migrator refuses those (`db/migrator.js:82-84`, L270-274).

**Locks and cost.** `set not null` takes ACCESS EXCLUSIVE and scans a table with one row per org (milliseconds). The two
drops are catalog-only. The `lock_timeout` bounds the wait.

**Stage 14 in `scripts/schema-check.mjs`.** Stage 14 is free. The stages today are:
- stage 12, `INTERVAL_MINUTES_VERSION`, at L559-581
- stage 13, `PETS_BOYS_VERSION = "20261217180000"`, at L583-615

The lobby contract has no stage: only its check at L650-653.

**schema-check changes, current lines:**
- **Stage 14** goes after L615, before `laterOnly`. Comment: `// Stage 14 (SIM-247.1): before lottery_interval_contract. NULL-minute rows (only possible before the contract) and a set value.`
  - Set `const INTERVAL_CONTRACT_VERSION = "20261217200000";` and copy every `.sql` file `< INTERVAL_CONTRACT_VERSION`
    into `stageDir`, using the L562-567 pattern. This also applies `wardrobe_pets_boys`, `lobby_contract_check` and
    `lobby_contract`. Their checks use `laterOnly`, so they stay green.
  - Then `stage14Lines.push(...(await run(stageDir)))`.
  - Seed `s14Orgs` with `randomUUID()`:
    - (a) `insert into lottery_settings (org_id) values ($1)`, giving hours 4 and minutes NULL.
    - (b) `insert into lottery_settings (org_id, draw_interval_hours) values ($1, 6)`, giving minutes NULL.
    - (c) `insert into lottery_settings (org_id, draw_interval_minutes) values ($1, 90)`.
- **`laterOnly`** (L617-629): add `...stage14Lines` after `...stage13Lines`. The final `run()` then applies only the
  contract file.
- **New check** after L679: "1 later run applies lottery_interval_contract", written as
  `laterOnly.some((l) => l.includes("lottery_interval_contract"))`.
- **Section 45:**
  - L6208-6222 "45 lottery_settings constraint names are exact": remove `"lottery_settings_interval_check"`. The Split
    proposal missed this line. Without the change the check fails.
  - L6316-6335: rename to "45 settings defaults: off, 240 min, price 10, starting 1000, names on, carried 0".
    - Replace `r.draw_interval_hours === 4` with `!("draw_interval_hours" in r)`.
    - Replace `r.draw_interval_minutes === null` with `r.draw_interval_minutes === 240`.
    - Other fields stay as they are.
  - L6336-6343: delete the `draw_interval_hours` entry from the loop. The `draw_interval_minutes` entry stays.
- **Section 48** (L7398-7470); rename the header comment to `// 48 lottery interval minutes (SIM-243, SIM-247.1 contract)`:
  - L7413-7422 "48 columns and types": expect `"lottery_settings.draw_interval_minutes:integer:NO:240"`. The
    `schedule_anchor_at` line is unchanged.
  - L7423-7442: rename to "48 stage 12 rows backfilled: minutes = hours x 60, anchor null". Select
    `draw_interval_minutes, schedule_anchor_at` and compare with `hours * 60` from `s12Orgs`. There is no hours
    comparison.
  - New check "48 stage 14 NULL-minute rows got 240; a set value kept": (a) gives 240, (b) gives 240, (c) gives 90.
  - New check "48 draw_interval_hours column is gone": `information_schema.columns` returns no row for
    `table_name = 'lottery_settings' and column_name = 'draw_interval_hours'` in `current_schema()`.
  - New check "48 lottery_settings_interval_check is gone": `pg_constraint` returns no row with that `conname`.
  - New check "48 NULL minutes refused (23502)": `refused(await tx(q("insert into lottery_settings (org_id,
    draw_interval_minutes) values ($1, null)", [randomUUID()]), false), "23502", undefined)`. This follows the pattern
    at L1924-1925.
  - L7443-7450: keep "48 lottery_settings_interval_minutes_check is validated".
  - L7451-7469: delete "48 previous-image upsert still works on a backfilled row".
- **Stage 12 seeding** (L559-581) is unchanged. It runs before `20261217170000`, while hours still exists.

## API contract
None. No route handler, DTO or response changes. `LotteryStateDto` and `LotteryAdminView` are unchanged.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/lottery/settings.test.ts` › "LOTTERY_SETTINGS_SELECT reads draw_interval_minutes directly (no coalesce) and never names draw_interval_hours" (rewrite of L9-14) | AC3, AC4 (pure) |
| `src/server/lottery/schema.db.test.ts` › L157 retitled "insert (org_id) gives enabled false, interval 240 min, price 10, starting 1000, show names true, carried 0". Select `draw_interval_minutes` instead of `draw_interval_hours` (L161) and expect `draw_interval_minutes: 240` (L168). | AC1 |
| `schema.db.test.ts` › L186-197 "interval 1,2,3,4,6,8,12,24 accepted …": **delete** | AC1 |
| `schema.db.test.ts` › L1392-1396 `hoursIns` helper: **delete**. `minutesIns` stays. | AC3 |
| `schema.db.test.ts` › L1403-1413 becomes "insert (org_id) gives draw_interval_minutes 240 and schedule_anchor_at null". Select only those two columns and expect `[{ draw_interval_minutes: 240, schedule_anchor_at: null }]`. | AC1 |
| `schema.db.test.ts` › L1415-1435 becomes "columns: draw_interval_minutes integer not null default 240; schedule_anchor_at timestamptz nullable no default". Minutes: `is_nullable: "NO"`, `column_default: "240"`. | AC1 |
| `schema.db.test.ts` › L1437-1443 becomes "minutes 1 and 1440 accepted; 0 and 1441 -> 23514 lottery_settings_interval_minutes_check; null -> 23502". Replace `minutesIns(…, null)` with `expectRefused(minutesIns(newOrg().orgId, null), "23502", …)`. The implementer checks the `expectRefused` signature for a constraint-less code and records the form used. | AC1 |
| `schema.db.test.ts` › L1464-1488 SIM-243 backfill-statement test: **delete**. It seeds hours. Schema-check stage 12 / check 48 still cover that backfill. | AC3 |
| `schema.db.test.ts` › L1490-1519 previous-image upsert test: **delete** | AC1, AC3 |
| `schema.db.test.ts` › new "SIM-247.1 contract: draw_interval_hours and lottery_settings_interval_check are gone; lottery_settings_interval_minutes_check kept". Query `information_schema.columns` and `pg_constraint` (`conrelid = 'lottery_settings'::regclass`). | AC1, AC3 |
| `schema.db.test.ts` › new "SIM-247.1 contract backfill statement sets NULL minutes to 240 and leaves a set value alone" (see the steps below) | AC1, ticket test plan "the backfill statement" |
| `admin-settings.db.test.ts` › L190 retitled "read returns intervalMinutes: a row inserted without minutes reads the column default 240; a 90 row reads 90". The body is unchanged. | AC4 |
| `state.db.test.ts` › L70 retitled "settings has intervalMinutes and no intervalHours; a minutes row gives its minutes; a row inserted without minutes gives 240". The body is unchanged. | AC4 |
| `scripts/schema-check.mjs`: stage 14 plus the 1/45/48 checks above (scripted check, `pnpm schema:check`) | AC1, AC2 |
| All other lottery unit and DB tests, unchanged | AC4, AC5 |

Steps for the new contract backfill test in `schema.db.test.ts`:
1. Read `db/migrations/20261217200000_lottery_interval_contract.sql` and extract the `update` line with the regex at
   L1465-1466.
2. On a dedicated client, run `begin`, then `alter table lottery_settings alter column draw_interval_minutes drop not null`.
3. Insert a NULL row (`minutesIns(nullOrg, null)`) and a 90 row.
4. Run the update. Assert `{ nullOrg: 240, keptOrg: 90 }`.
5. `rollback` in `finally`.

DB test files run one at a time (`vitest.db.config.ts:20`, `fileParallelism: false`), so the short ACCESS EXCLUSIVE
lock blocks no other test.

Domain focus: the null case is the NULL-minutes row. The backfill test, stage 14 (a) and (b) and the 23502 refusal
cover it. No dates or diacritics are involved.

## Approach
1. Write the migration file (SQL above). Run `pnpm migrate` twice on local Postgres: the first run applies the file,
   the second prints `up to date`.
2. Update `settings.ts` L25-35 and `settings.test.ts`, then `settle.ts:93` and `state.ts:53`.
3. Update `scripts/schema-check.mjs`: stage 14, the check-1 line, and sections 45 and 48. Run `pnpm schema:check` and
   `pnpm migrate:smoke`.
4. Update the DB tests: `schema.db.test.ts`, `admin-settings.db.test.ts`, `state.db.test.ts`. Run
   `pnpm test:db src/server/lottery`.
5. Add the README entry and the spec sentence.
6. Run the AC3 grep and the Checks. Record all outputs in `impl-log.md`.

Rules:
- R2: forward-only. The new file is the contract half of SIM-243's expand. The previous image (SIM-247) keeps working,
  because it never names hours and reads minutes, which become non-null. No applied file is edited.
- R4: only the files listed.
- R5: tests above, and the scripted schema check.
- R6: the reads stay scoped by `org_id = $1` through `orgQuery`.
- R1, R3 and R7: no import, config or auth change.

## Specialist input used
Both consults are the SIM-247 consults, reused as instructed: `work/tickets/SIM-247/consult-database-optimizer.md` and
`consult-api-platform-engineer.md`.
- **database-optimizer B** (migration shape, backfill before not null, explicit check drop, `lock_timeout`):
  **adopted**. One change, already approved in the Split proposal: the backfill writes `240` instead of
  `draw_interval_hours * 60`. This keeps the value the live SIM-247 image serves. It is the same number for every NULL
  row that image can create (`settle.ts` insert, hours default 4).
- **database-optimizer C** (select minutes with no coalesce): **adopted now**. It was deferred from step 1 because the
  column is nullable until this migration.
- **database-optimizer D** (schema-check 45/48 and test rewrites; stage-12 order): **adopted**. Stage 12 runs before
  `20261217170000` and keeps seeding hours. Stage 14 seeds the NULL rows that only exist before the contract.
- **database-optimizer, risk "NULL row between update and set not null"**: not reachable. The SIM-247 image writes
  minutes on every upsert (`admin-settings.ts:123-128`). The only insert that omits minutes is the `settle.ts` insert
  at L263, and it runs in its own transaction. A conflicting write would wait on the migration's ACCESS EXCLUSIVE lock,
  and once the migration commits the default 240 applies.
- **api-platform-engineer Rec. 1 "SIM-247b"** and **Rec. 4** (backfill before not-null, forward-only rollback note in
  the header): **adopted**.
- **api-platform-engineer Rec. 1 "SIM-247b": update `src/test/db/lottery.ts`**: **not needed**. Step 1 already made
  the helper minutes-only.

## Assumptions
- Ming's "Step 1 live" means only the SIM-247 image (#539) serves traffic. No SIM-245 or older pod remains (ticket
  *Notes*).
- `pnpm migrate:smoke` (`scripts/migrate-smoke.mjs`) does not depend on the newest file name. It tests migrator behaviour
  on synthetic files. The implementer confirms this by running it.
- The SIM-243 expand migration has no `db/migrations/README.md` entry (grep finds only the SIM-214 entry, L404-429). The
  new entry describes the final contract state and names the expand file. Writing the missing SIM-243 entry is a
  follow-up, not part of this ticket.
- Hotspots: no other ticket in `IN_PROGRESS`, `REVIEW` or `DONE` touches these files.
  - SIM-225 (`DONE`) touches no lottery, schema-check or migration file.
  - SIM-248 (`PLANNING`, UI) does not mention them either.
  - `scripts/schema-check.mjs` and `db/migrations/README.md` are append-heavy shared files. If another migration lands
    first, re-check the stage number, the timestamp order and the README position on rebase.
- Size: S, about 150-180 changed lines (net negative in the tests).

## Blocking questions
None.

**For Ming at the plan gate (High path):** approve the migration as written. The big decisions are already made (two
releases, default 240, step 1 live). The only change from the approved Split proposal is a correction:
`db/migrations/README.md` is marked High, because `db/migrations/**` matches it.

## Split proposal
None. This ticket is slice 2 of SIM-247 and fits one cycle.
