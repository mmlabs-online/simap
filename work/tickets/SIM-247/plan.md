Status: READY

# Plan — SIM-247: Drop lottery_settings.draw_interval_hours: contract migration (GAM-02, D222)

> **Plan-gate question 1 for Ming (read first):** this plan splits the ticket into **two releases**. The drop of
> `draw_interval_hours` must not ship in the same deploy as the app change. The live SIM-243..245 image still names the
> column in `settle.ts:93`, `state.ts:53-54` and `admin-settings.ts:124-129`. If the drop migration runs before the new
> image takes over, the draw settle job, `GET /api/lottery` and the Admin settings save all fail with 42703 until the swap
> finishes (R2: the previous image must keep working). Both consults agree on this.
> - **Step 1 = this ticket (SIM-247).** App-only release with no migration and no High path.
> - **Step 2 = new ticket SIM-247.1 (High).** The contract migration, run only after step 1 is live. It is fully
>   specified under `## Split proposal` so it can be created as-is.
>
> This replaces "Làm gộp một PR" for this ticket only. Default: **two releases**.

## Scope summary
- Ticket SIM-247 *Goal*: "Finish the expand/contract change: the interval lives only in minutes."
- Ticket *Scope*: "App code stops reading and writing `draw_interval_hours`; public settings drop `intervalHours`
  (clients use `intervalMinutes`)." / "Forward-only contract migration: make `draw_interval_minutes` not null (with
  default 240) and drop `draw_interval_hours` and its check." / "Schema check and DB tests updated."
- Ticket *Out of scope*: "Any behaviour change."
- Spec GAM-02 *Migration* (`docs/spec-v1.md:3554-3558`): "Contract (drop `draw_interval_hours`) only in a later ticket
  after the new image is live."
- OQ-322 (`docs/spec-v1.md:5175-5181`, accepted): "a later contract ticket drops it … The public API adds
  `intervalMinutes` next to `intervalHours` until the contract."
- Migration header `db/migrations/20261217170000_lottery_interval_minutes.sql:2-3`: "The contract step (drop
  draw_interval_hours and lottery_settings_interval_check together) is SIM-247, after the new image is live."
- CLAUDE.md R2: "forward-only SQL migration (… expand then contract, so the previous image keeps working)".
- Ticket *Needs Ming*: "no image that reads draw_interval_hours still runs". That is true only once **step 1** is live.
  Today's live image (SIM-243..245) still reads the column. This is why the drop is step 2.

**This plan implements step 1 only.** Ticket ACs 2 and 3 (the migration, plus `migrate:smoke` and `schema:check` on
it) move to SIM-247.1.

## Acceptance criteria → verification
Step 1 (this ticket):

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | No app code reads or writes `draw_interval_hours`; `legacyHoursFor` and `LOTTERY_INTERVALS` are gone (ticket AC1, narrowed per Q3) | `rg -n 'draw_interval_hours\|legacyHoursFor\|LOTTERY_INTERVALS' src scripts -g '!**/*.db.test.ts' -g '!scripts/schema-check.mjs'` prints nothing. Tests that still name the column are exactly the ones listed under *Tests to write*: schema-shape tests plus the previous-image compatibility tests, which stay true until SIM-247.1. |
| 2 | The public state DTO has no `intervalHours`; the client has no hours fallback (ticket AC1, narrowed per Q3) | `rg -n 'intervalHours' src -g '!src/ui/gaming/**' -g '!src/app/dev/gaming/**' -g '!src/lib/validate/lottery-settings.test.ts'` prints nothing. `pnpm typecheck` is green with `LotteryStateDto.settings` lacking the field. `state.db.test.ts` › "settings has intervalMinutes and no intervalHours" passes. |
| 3 | No behaviour change: the interval is still read from minutes, and a row with NULL minutes reads 240 as before (the hours default 4 × 60) | `settings.test.ts` › "LOTTERY_SETTINGS_SELECT reads draw_interval_minutes with a 240 fallback". `admin-settings.db.test.ts` and `state.db.test.ts` › the NULL-minutes tests. `settle.db.test.ts` › "minutes-only row …" tests. All existing lottery DB tests stay green. |
| 4 | Saves write only `draw_interval_minutes` (and the anchor); hours keeps whatever it held, so the previous image still works during the rollout | `admin-settings.db.test.ts` › "saves write minutes only: hours keeps its value (90 and 360)" and › "the previous image's upsert still works on a row written by the new image" (kept). |
| 5 | Checks green | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm test:db` (CI). |

## Ming verification after merge
1. **Before deploying step 1**, run this read-only query against prod:
   `select count(*) from lottery_settings where draw_interval_minutes is null and draw_interval_hours <> 4;`
   Expected: 0. Only the pre-SIM-243 image, during its rollout window, could leave such a row. If the count is above 0,
   see Q2.
2. After deploy, the Admin › Gaming SiLoteri interval still shows the saved hours + minutes, and the kiosk countdown and
   My Portal rule still show the same interval. Reload any kiosk tab that has been open since before the SIM-245 deploy
   (Q4).
3. Tell the orchestrator "step 1 live" (for example "Đã deploy SIM-247"). That unblocks SIM-247.1.

## Files to create / modify
Step 1 only. **No High path is touched** (no `db/migrations/**`, no `*.sql`, nothing under `src/server/http/**`, no
config). The security reviewer still triggers on `src/server/`.

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/lottery/settings.ts` | L25-35: `LOTTERY_SETTINGS_SELECT` emits `coalesce(draw_interval_minutes, 240)::int as interval_minutes` and updates the doc comment. L1: drop the `LOTTERY_INTERVALS` import. L60-64: delete `legacyHoursFor`. | Stop reading hours. The 240 fallback keeps a NULL-minutes row at the value it reads today when hours is the default 4 (AC3). | No |
| `src/lib/lottery/settings.test.ts` | Replace the `legacyHoursFor` test with one on `LOTTERY_SETTINGS_SELECT`. | `legacyHoursFor` is removed; new logic needs a test (R5). | No |
| `src/lib/lottery/types.ts` | L26: delete `LOTTERY_INTERVALS`, used only by `legacyHoursFor`. L111-112: delete `intervalHours` and its comment from `LotteryStateDto.settings`. | Scope bullet 1 | No |
| `src/server/lottery/admin-settings.ts` | L4-11: drop the `legacyHoursFor` import. L77-80: fix the doc comment. L121-147: the upsert no longer names `draw_interval_hours`. Params renumbered (SQL below). | Stop writing hours | No |
| `src/server/lottery/settle.ts` | L93: `coalesce(draw_interval_minutes, 240)::int as interval_minutes`. | Stop reading hours | No |
| `src/server/lottery/state.ts` | L44: drop `draw_interval_hours` from the row type. L53-54: select `coalesce(ls.draw_interval_minutes, 240)::int as interval_minutes` and no `ls.draw_interval_hours`. L258: delete `intervalHours`. L259 keeps `?? 240` for the no-row case. | Stop reading hours; drop the DTO field | No |
| `src/ui/points/points-member-api.ts` | L187-192: remove the `intervalHours` fallback and its comment. `intervalMinutes` must be an integer, else `undefined` (a bad body). | Scope bullet 1. Client and server ship in one Next.js image. | No |
| `src/ui/points/points-member-api.test.ts` | L291: drop `intervalHours` from `body()`. L318-326: replace the fallback test with "a body with only intervalHours (no minutes) is not ok". L332: drop `intervalHours`. | Follows the client change | No |
| `src/ui/gaming/lottery-fixtures.ts` | L46: drop `intervalHours: 4`. | DTO type change | No |
| `src/app/dev/kiosk/KioskDemo.tsx` | L47: drop `intervalHours: 0`. | DTO type change (dev demo page) | No |
| `src/lib/lottery/kiosk-view.test.ts` | L63, L168: drop `intervalHours`. | DTO type change | No |
| `src/lib/lottery/panel.test.ts` | L38, L76: drop `intervalHours`. | DTO type change | No |
| `src/test/db/lottery.ts` | L18-31: remove the `intervalHours` option. `intervalMinutes` is always written, defaulting to 240. L38-60: the upsert names `draw_interval_minutes` in the fixed column list and never names `draw_interval_hours`; drop it from `extra`. Doc comments updated. | The helper must not write hours. Always writing minutes matches the SIM-247.1 NOT NULL. | No |
| `src/server/lottery/admin-settings.db.test.ts` | L160-168: `draw_interval_hours: 6` becomes `draw_interval_minutes: 360`. L190-196: rewrite as NULL-minutes reads 240 (see tests). L416-420: `draw_interval_hours: 24` becomes `draw_interval_minutes: 1440`. L510-519: rewrite as "writes minutes only". L521-529: drop `intervalHours: 6` from the helper call. L540-556: **keep** (the previous image still runs during the step-1 rollout). | Follows the code change | No |
| `src/server/lottery/state.db.test.ts` | L70-79: rewrite (see tests). | DTO field dropped | No |
| `src/server/lottery/settle.db.test.ts` | L111-115: drop `intervalHours: 4` (helper default 240 = same interval). L355-373: rename "4 h -> 1 h on a legacy row" to "240 -> 60 min". L364: `update lottery_settings set draw_interval_minutes = 60`. L376, L384: retitle "legacy row (minutes and anchor NULL)" to "anchor NULL row (240 min)". The asserted 4 h is unchanged. | Helper no longer makes hours-only rows | No |
| `docs/spec-v1.md` | L3556-3558: one sentence. SIM-247 (app) stops reading and writing hours and drops `intervalHours` from the public API. SIM-247.1 drops the column after that image is live. | Keep the spec true (it is the source of truth). | No |

Not touched in step 1, with reasons:
- `scripts/schema-check.mjs`, `src/server/lottery/schema.db.test.ts`: they assert the DB schema, which does not change
  in step 1. Every expectation they hold (hours `not null default 4`, minutes nullable, the old check, the
  previous-image upsert) stays true until SIM-247.1. All their rewrites are in the split proposal.
- `src/lib/validate/lottery-settings.test.ts:61`: a negative test proving an old-shape body with `intervalHours` is
  refused. Keep it.
- UI form field `intervalHours` in `src/ui/gaming/gaming-state.ts`, `SiLoteriSection.tsx`, `GamingDemo.tsx`,
  `gaming-state.test.ts` and `GamingSettingsView.test.tsx`: this is the hours part of the D222 hours + minutes picker,
  not the DB column or the DTO (Q3).

## Data model / migration
None in step 1. The DB stays in the SIM-243 expand state:
- `draw_interval_hours integer not null default 4` with check `lottery_settings_interval_check`
- `draw_interval_minutes integer null` with check 1..1440

Inserts that omit hours still succeed (default 4). Hours goes stale for rows saved with non-hour minutes. Nothing in
the new image reads it, and the previous image reads minutes first, so this is harmless. The contract migration is
SIM-247.1 (Split proposal).

New `saveLotterySettings` upsert (`admin-settings.ts:121-147`):
```sql
insert into lottery_settings (org_id, enabled, ticket_price, starting_jackpot, show_winner_names,
  two_digit_prize, updated_by, updated_at, draw_interval_minutes, schedule_anchor_at)
select o.org_id, $2, $3, $4, $5, $6, $7::uuid, now(), $8::int, $9::timestamptz
from (select $1::uuid as org_id) o where o.org_id = $1::uuid
on conflict (org_id) do update set enabled = excluded.enabled,
  draw_interval_minutes = excluded.draw_interval_minutes,
  schedule_anchor_at = coalesce($9::timestamptz, lottery_settings.schedule_anchor_at),
  ticket_price = excluded.ticket_price,
  starting_jackpot = excluded.starting_jackpot, show_winner_names = excluded.show_winner_names,
  two_digit_prize = excluded.two_digit_prize,
  updated_by = excluded.updated_by, updated_at = excluded.updated_at
-- params: [put.enabled, put.ticketPrice, put.startingJackpot, put.showWinnerNames, put.twoDigitPrize,
--          actorSub, put.intervalMinutes, anchor]   ($1 = org id, added by orgQuery)
```
The implementer must confirm that `orgQuery` prepends the org id as `$1`, as the current call implies
(`admin-settings.ts:136-146` passes nine values for `$2..$10`).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/lottery` (state) | unchanged | `settings` loses `intervalHours`; `intervalMinutes`, `ticketPrice`, `showWinnerNames`, `twoDigitPrize` unchanged | unchanged | unchanged (member) |
| GET/PUT | `/api/lottery/settings` (Admin) | unchanged (`intervalMinutes` only, since SIM-243) | unchanged | unchanged | unchanged (Admin) |

The route handlers do not change. `LotteryStateDto` is the only contract change.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/lottery/settings.test.ts` › "LOTTERY_SETTINGS_SELECT reads draw_interval_minutes with a 240 fallback and never names draw_interval_hours" | AC1, AC3 (pure) |
| `src/lib/lottery/settings.test.ts` › "lotterySettingsFromRow maps interval_minutes to intervalMinutes; no row = defaults (240)" | AC3 (pure) |
| `src/ui/points/points-member-api.test.ts` › "a body with only intervalHours (no intervalMinutes) is not ok" (replaces "falls back to hours x 60") | AC2 |
| `src/server/lottery/state.db.test.ts` › "settings has intervalMinutes and no intervalHours; a minutes row gives its minutes; a row with NULL minutes gives 240" (NULL row via `insert into lottery_settings (org_id, enabled) values ($1, true)`) | AC2, AC3 |
| `src/server/lottery/admin-settings.db.test.ts` › "read returns intervalMinutes: a minutes row gives its minutes; a NULL-minutes row gives 240" | AC3 |
| `src/server/lottery/admin-settings.db.test.ts` › "saves write minutes only: hours keeps its value after saves of 90 and 360" (row inserted with hours 4; after save 360, `draw_interval_hours` is still 4 and `draw_interval_minutes` is 360) | AC4 |
| `src/server/lottery/admin-settings.db.test.ts` › "the previous image's upsert still works on a row written by the new image" (existing, kept) | AC4 / R2 |
| `src/server/lottery/settle.db.test.ts` › "240 -> 60 min: the open draw keeps its time; the next one opens exactly 1 h after it" (edited) | AC3 |
| `src/server/lottery/settle.db.test.ts` › "anchor NULL row (240 min) with an open draw …" and "… no draws …" (retitled, asserts unchanged) | AC3 |
| All other existing lottery unit and DB tests, unchanged apart from fixture edits | AC3, AC5 |

Domain focus: the empty/null case is the NULL-minutes row, covered above. No dates or diacritics are involved.

## Approach
1. `types.ts`: remove `LOTTERY_INTERVALS` and the DTO `intervalHours`. Let `pnpm typecheck` list every fixture to fix
   (expected: exactly the files in the table).
2. `settings.ts`: new `LOTTERY_SETTINGS_SELECT` fallback; delete `legacyHoursFor`; rewrite `settings.test.ts`.
3. `admin-settings.ts`: the upsert above. `settle.ts:93` and `state.ts:44-54,258`: minutes with the 240 fallback.
4. `points-member-api.ts`: drop the fallback and update its tests.
5. `src/test/db/lottery.ts` helper, then the DB tests as listed.
6. Spec sentence. Run the grep commands from AC1 and AC2 and record their output in `impl-log.md`.

Rules:
- R1: no import changes across layers.
- R2: no schema change. The previous (SIM-245) image keeps working against the same schema, and its upsert test stays.
- R4: only the files listed.
- R5: tests above.
- R6: every query is still scoped by `org_id = $1` through `orgQuery`.
- R7: no auth-code changes.

## Specialist input used
- database-optimizer A / api-platform-engineer Rec. 1 (two releases): **adopted**. This is the core of the plan and
  question Q1.
- database-optimizer B (migration SQL shape): **adopted for SIM-247.1**, with one change. The backfill writes `240`
  instead of `draw_interval_hours * 60`, so the migration preserves what the step-1 image already serves for a NULL row.
  It is the same value for every row the step-1 image can create. See Split proposal and Q2.
- database-optimizer C, which suggests selecting minutes with no coalesce: **rejected** for step 1. The DB still allows
  NULL minutes until SIM-247.1. `settle.ts:263` still inserts `(org_id, carried_jackpot)` for an org with no row, which
  leaves minutes NULL. Today that row reads 4 × 60 = 240, so `coalesce(…, 240)` keeps the same value.
- api-platform-engineer Rec. 1, defensive `coalesce(draw_interval_minutes, 240)`: **adopted**.
- api-platform-engineer Rec. 1, rename the form field: **rejected** (R4 churn). The form draft pairs
  `intervalHours`/`intervalMinutes` as the two parts of one picker, and renaming one half alone reads worse. The grep
  AC is narrowed instead (Q3).
- database-optimizer D and E (schema-check and test rewrites; narrowed grep AC): **adopted**. D lands in SIM-247.1 and
  E in this plan's AC1/AC2.
- api-platform-engineer Rec. 2 (old bundles): handled as Q4 and in Ming verification step 2.
- database-optimizer Q5 (stage 12 order): answered from code. Stage 12 seeds before `20261217170000`
  (`schema-check.mjs:559-581`), so it can keep seeding hours. SIM-247.1 adds a stage 14 before the contract file.
- Migrator transaction: confirmed. Each migration file runs as one transaction (`db/migrations/README.md:490-493`,
  SIM-230 precedent), so the backfill and `set not null` are atomic.

## Assumptions
- Ming's "Đã deploy, chạy SIM-247" means the SIM-243..245 image is the only image serving traffic. No pre-SIM-243 pod
  remains.
- The current client bundle reads no DTO `intervalHours`: the grep finds only `readLotteryRule`'s fallback.
  `lottery-api.ts` `readState` does not validate interval fields (api-platform-engineer findings). So only tabs opened
  before the SIM-245 deploy could still read `intervalHours`.
- `LOTTERY_INTERVALS` has no other users (the grep shows only `settings.ts` and `types.ts`).
- Hotspots: no other ticket is open in `IN_PROGRESS`/`REVIEW` on these files. SIM-225 is `DONE`, but its plan touches
  no lottery or `points-member-api` file.

## Blocking questions
None blocking. The plan proceeds with the defaults below; Ming confirms or changes them at the plan gate.

**Decisions for Ming (plan gate):**
1. **Two releases?** Step 1 = SIM-247, app only, no migration. Step 2 = SIM-247.1, contract migration (High), merged
   and run only after Ming confirms step 1 is live. This overrides "Làm gộp một PR" for this ticket.
   *Default: yes, two releases.* If Ming insists on one PR, the only safe variant is to hold the PR until a step-1 image
   is deployed and then migrate. That is the same two deploys, hidden in one PR, so it is not recommended.
2. **What if the pre-deploy count (Ming verification 1) is not 0?** *Default:* before deploying step 1, Ming runs the
   already-applied SIM-243 backfill once by hand. It is idempotent:
   `update lottery_settings set draw_interval_minutes = draw_interval_hours * 60 where draw_interval_minutes is null;`
   Then deploy. Expected: not needed (count 0).
3. **Grep AC scope.** *Default:* "no `draw_interval_hours`, `legacyHoursFor` or `LOTTERY_INTERVALS` in app code, and
   no `intervalHours` in the API DTO, the client reader or fixtures". The `intervalHours` hours-part of the Admin form
   (`src/ui/gaming/**`, `GamingDemo.tsx`) stays as is. The validator test that rejects an old-shape body also stays.
   No rename (a rename is a separate follow-up if Ming wants one). In step 1, the schema tests and schema-check still
   name the column because the column still exists. After SIM-247.1, only `db/migrations/**` and the "column is gone"
   assertions name it.
4. **Stale tabs.** Tabs opened before the SIM-245 deploy (kiosk displays) may read `intervalHours`. *Default:* accept
   it and reload those tabs once after step 1 deploys. No extra release keeps the field.
5. **Column default 240 in SIM-247.1.** It matches `LOTTERY_SETTINGS_DEFAULTS.intervalMinutes` (240) and the ticket.
   *Default: yes.*

## Split proposal
**Slice 1 = this plan (SIM-247, Low/Medium, no High path).** Everything above.

**Slice 2 = new ticket SIM-247.1 (High, Gate: plan-approval, Depends on: SIM-247, Needs Ming: the SIM-247 image is
deployed and live, so no image that reads `draw_interval_hours` still runs).** It covers ticket SIM-247's AC2 and AC3.
Ready to create as-is:

*Goal:* contract step of GAM-02 *Migration* (D222, OQ-322, R2). `draw_interval_minutes` becomes not null with default
240; `draw_interval_hours` and `lottery_settings_interval_check` are dropped.

*Precondition check, Ming, read-only, before merging:* the SIM-247 image is the only one serving traffic. Optional:
`select count(*) from lottery_settings where draw_interval_minutes is null;`. Any count is fine because the backfill
covers it.

*Migration* `db/migrations/<timestamp after the latest file on main, today 20261217190100>_lottery_interval_contract.sql`
(High):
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

*Files (SIM-247.1):*
| File | Change | High? |
|---|---|---|
| `db/migrations/<ts>_lottery_interval_contract.sql` (new) | The SQL above | **Yes** |
| `db/migrations/README.md` | Entry "Lottery interval contract (SIM-247.1 …)": what it does, previous image, rollback note | No (but under `db/`; security reviewer triggers) |
| `src/lib/lottery/settings.ts`, `src/server/lottery/settle.ts:93`, `src/server/lottery/state.ts:53-54` | Drop the `coalesce(…, 240)` and select `draw_interval_minutes` directly. Keep `state.ts` `?? 240` for the no-row left join and `settle.ts:98-100` no-row defaults. Update the `settings.test.ts` expectation. | No |
| `scripts/schema-check.mjs` | See checks below | No |
| `src/server/lottery/schema.db.test.ts` | See tests below | No |
| `src/server/lottery/admin-settings.db.test.ts` | Delete the step-1 "hours keeps its value" test and L540-556 "previous image's upsert". Rewrite the NULL-minutes read test as a minutes-only read test. | No |
| `src/server/lottery/state.db.test.ts` | Drop the NULL-minutes part of the step-1 test (NULL is now refused) | No |
| `docs/spec-v1.md:3554-3558` | Mark the contract done (SIM-247.1) | No |

*Schema-check changes (`scripts/schema-check.mjs`):*
- New **stage 14** after stage 13 (L583-615). Run all files `< CONTRACT_VERSION` (the new file's timestamp). Seed
  `s14Orgs`:
  - (a) `insert into lottery_settings (org_id) values ($1)`, giving hours 4 and minutes NULL;
  - (b) `insert into lottery_settings (org_id, draw_interval_hours) values ($1, 6)`, giving minutes NULL;
  - (c) `insert into lottery_settings (org_id, draw_interval_minutes) values ($1, 90)`.
  Add `...stage14Lines` to `laterOnly` (L617-629).
- New check "1 later run applies lottery_interval_contract", in the style of L651-652.
- Section 45 (L6316-6352):
  - The defaults check becomes `r.draw_interval_minutes === 240 && !("draw_interval_hours" in r)`, with the other
    fields as now. Rename it to "45 settings defaults: off, 240 min, price 10, starting 1000, names on, carried 0".
  - Delete the `draw_interval_hours` entry (L6337-6342) from the loop.
- Section 48 (L7398-7470):
  - "48 columns and types" expects `lottery_settings.draw_interval_minutes:integer:NO:240` and
    `lottery_settings.schedule_anchor_at:timestamp with time zone:YES:`.
  - "48 stage 12 rows backfilled" becomes: minutes = hours × 60 from the JS `s12Orgs` values, anchor null, no hours
    comparison.
  - New "48 stage 14 NULL-minute rows got 240; a set value kept": (a) gives 240, (b) gives 240, (c) gives 90.
  - New "48 draw_interval_hours column is gone": none in `information_schema.columns`.
  - New "48 lottery_settings_interval_check is gone": none in `pg_constraint`.
  - New "48 NULL minutes refused (23502)": in a `tx`, `insert into lottery_settings (org_id, draw_interval_minutes)
    values ($1, null)` is refused with 23502.
  - Keep "48 lottery_settings_interval_minutes_check is validated".
  - Delete "48 previous-image upsert still works on a backfilled row" (L7451-7469).
- Stage 12 seeding (L559-581) stays unchanged. It runs before `20261217170000`, when hours exists.

*DB tests (`src/server/lottery/schema.db.test.ts`):*
| Test | Change |
|---|---|
| L157-175 "insert (org_id) gives enabled false, interval 4, …" | Select `draw_interval_minutes` instead of hours and expect `240`. Retitle "interval 240 min". |
| L186-197 "interval 1,2,3,4,6,8,12,24 accepted …" | Delete |
| L1390-1401 helpers | Delete `hoursIns` |
| L1403-1413 "insert (org_id) gives draw_interval_minutes null …" | Becomes "insert (org_id) gives draw_interval_minutes 240 and schedule_anchor_at null" |
| L1415-1435 "columns: …" | Minutes `is_nullable: "NO"`, `column_default: "240"`. Retitle. |
| L1437-1443 "minutes 1 and 1440 accepted; … null accepted" | Null is now refused with 23502 (not-null violation). Retitle. |
| L1464-1488 SIM-243 backfill-statement test | Delete: it seeds hours, which is gone. Stage 12 in schema-check still covers that backfill. |
| L1490-1519 "previous-image upsert …" | Delete |
| New "SIM-247.1 contract: draw_interval_hours and lottery_settings_interval_check are gone; minutes_check kept" | `information_schema.columns` and `pg_constraint` queries |
| New "SIM-247.1 contract backfill statement sets NULL minutes to 240 and leaves a set value alone" | Read the new file's `update` line (pattern of L1465-1466). In one transaction that is rolled back: `alter column draw_interval_minutes drop not null`, insert a NULL row and a 90 row, run the update, then assert 240 and 90. |

*SIM-247.1 ACs:*
1. After `pnpm migrate`, `draw_interval_minutes` is `integer not null default 240`, and `draw_interval_hours` and
   `lottery_settings_interval_check` are gone (schema-check 48 and the `schema.db.test.ts` tests above).
2. `pnpm migrate:smoke`, `pnpm schema:check` and `pnpm test:db` for lottery pass. A second `pnpm migrate` prints
   "up to date".
3. `rg -n 'draw_interval_hours' src scripts` matches only the "column is gone" assertions in `schema.db.test.ts` and
   `schema-check.mjs`, plus the stage-12/14 seed inserts.

*Size:* S, about 150 changed lines. Merge only after Ming confirms that SIM-247 is live.
