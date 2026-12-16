# Consult — database-optimizer — SIM-213 (2026-12-16)

**Findings**

1. **The check constraints, all in `db/migrations/20261209120000_points_ledger.sql`:**
   - `points_settings_points_check` (lines 101-104) bundles the four points-per-rule columns (1–1000, which stay) with `manager_grant_cap` and `admin_grant_cap` (1–1000, which must be relaxed). It can't be loosened in place. Drop it and re-add it as two constraints: one for the four points columns, one for the two caps.
   - `points_settings_kudos_check` (107-108) covers `kudos_weekly_budget` (0–50) and `kudos_pair_limit` (1–10). Both need relaxing.
   - `points_settings_manager_budget_check` (109) is 0–100000.
   - `points_settings_checkin_points_check` and `points_settings_music_prices_check` are separate and untouched, which matches the ticket's out-of-scope list.
   - `points_settings` has one row per org, so drop and add under `set local lock_timeout = '5s'` is cheap. Plain drop and add has precedent in the `notifications_kind_check` migrations.
   - The Postgres `integer` ceiling comes from the column type. A check like `>= 0` is enough. The validator should cap values at 2147483647 so it returns 422 rather than a pg 22003 error.
   - `scripts/schema-check.mjs` has to change with the migration:
     - The constraint-name list is at about lines 3585-3591. It names `points_settings_points_check`, `_kudos_check` and `_manager_budget_check`.
     - The refusal table at about 3876-3899 still expects "pair limit 11", "weekly budget 51" and the old budget maximum to be refused. Flip those cases to "accepted", and add 2147483648 as refused.
     - If you split the caps out, add the new constraint name.
     - Line 3861 asserts the default `manager_monthly_budget = 300`. It must follow the column decision below.

2. **Rename of `manager_monthly_budget`: I recommend not renaming the column in this ticket.**
   - A `RENAME COLUMN` breaks the previous image, because its SQL selects and writes that name. That violates R2's "previous image keeps working".
   - A real expand-contract rename needs all of these:
     - Add `manager_weekly_budget integer not null default 300`.
     - Backfill it.
     - A trigger, or dual-write, to keep both columns in sync while old and new images overlap.
     - A later contract ticket that drops the old column and the trigger.
   - That is a lot of machinery for a label change. The user-visible rename is copy only: the label, hints and "Over your weekly budget".
   - Cheapest correct option: keep the column and add `comment on column points_settings.manager_monthly_budget is 'weekly since SIM-213 (D209)'`.
   - Optionally rename only the TS and JSON names (`managerWeeklyBudget`), with `settings.ts` still mapping to the old column. The app and API ship in one image, so the JSON key change is safe.
   - The wire value `"monthly"` is used in `src/lib/api/error.ts`, `src/ui/points/points-errors.ts`, `src/ui/points/points-member-api.ts` and `src/ui/missions/missions-api.ts`. `points-member-api.ts` line 115 also checks `monthlyBudget`. Rename these together with their tests, or leave them and note it.
   - If Ming wants a physical rename, follow the expand-contract steps above and open a separate contract ticket.

3. **Manager weekly count (`usedInMonth` in `src/server/points/grants.ts`, lines 27-41).**
   - It currently runs `sum(amount) ... actor = $2 and source in ('grant','mission') and earn_month = $3::date`.
   - The existing partial index `points_ledger_org_actor_month_idx (org_id, actor, earn_month) include (amount) where source in ('grant','mission')` (migration `20261209130000`) serves it as an index-only scan.
   - Reversals are `source = 'reversal'`, so they are already excluded and do not refund. Keep that.
   - A week needs `created_at`, which that index lacks.
   - **Option A (recommended, no DDL):**
     - Use `earn_month in (month(weekStart), month(weekEnd - 1ms))` as an index prefilter. That is at most two values, because a Monday–Sunday week spans at most two months. It is a safe superset: for grant and mission rows the trigger sets `earn_month` from `created_at` in the same `Asia/Ho_Chi_Minh` zone.
     - Add `and created_at >= $weekFrom and created_at < $weekTo`.
     - `created_at` is read from the heap. That is at most one actor's grant and mission rows for about a month, so tens to hundreds of rows. The cost is negligible. The advisory lock in `lockGrantor` already serialises per grantor.
   - **Option B (index):**
     - `create index points_ledger_org_actor_created_idx on points_ledger (org_id, actor, created_at) include (amount) where source in ('grant','mission')`.
     - It must be a plain `CREATE INDEX`, because the migrator wraps each file in a transaction and `CONCURRENTLY` is impossible. That takes a SHARE lock on an append-only table and blocks inserts during the build.
     - It also needs a `schema:check` entry. Not worth it at this volume. Treat it as a follow-up only if EXPLAIN shows heap fetches dominating.
   - Don't add a `week` column to the ledger. That would change the trigger on a High-path table and the "reversal copies the row's month" rule (OQ-149) for no gain.
   - Check `src/server/points/missions.ts` (approvals against the budget, around line 528). It should reuse the grants helper, not duplicate the SQL.
   - `src/lib/points/month.ts` `earnMonthUtc7` is not enough. Reuse `kudosWindowsUtc7` for `weekStart` and `resetsAt`. The week start instant is `resetsAt - 7d`, which equals Monday 00:00 UTC+7.
   - Move the week window helper to a shared place such as `src/lib/points/week.ts`, so grants and kudos share it. It needs unit tests for the Sunday 23:59 / Monday 00:00 UTC+7 boundary and for a month-straddling week.

4. **Kudos pair limit (`countPair` in `src/server/points/kudos.ts`, lines 103-122).**
   - It already filters on `least/greatest(from,to)` plus `created_at >= $4 and < $5`.
   - That matches `kudos_org_pair_created_idx (org_id, least(...), greatest(...), created_at)`, so a range scan on `created_at` works.
   - The only change is the window. In `kudosWindowsUtc7` (`src/lib/points/kudos.ts`, lines 28-29), set `pairFrom` to Monday 00:00 UTC+7 (`new Date(monday - OFFSET_MS)`) and `pairTo` to `resetsAt`.
   - Do not switch to `kudos.week = weekStart` for the pair count. Index `kudos_org_from_week_idx` is `(org_id, from_member_id, week)`, which cannot serve both directions, and the expression index already covers the pair count.
   - `kudos.week` stays the sender-budget key. It is check-constrained to `date_trunc('week', created_at at time zone 'Asia/Ho_Chi_Minh')`, so pair and budget use the same week by construction.
   - No kudos migration is needed. Update the comment on `pairFrom` / `pairTo` and drop the monthly wording (OQ-137).
   - Check the other users of `pairFrom` and `pairTo`: the `src/lib/points/kudos.ts` unit tests and `kudos.db.test.ts`.

5. **Other code touched** (grep results):
   - Copy to reword:
     - `src/ui/copy/points.ts`, lines 74-88, 156-157 and 191-194.
     - `src/ui/copy/missions.ts`, lines 135-136.
   - Server and lib naming:
     - `src/lib/points/limits.ts`, with `usedThisMonth` and the `"monthly"` result.
     - `src/lib/points/settings.ts`, line 66 and its range constants.
     - `src/lib/validate/points.ts`.
     - `src/ui/points/grant-form.ts` and the grant dialog.
   - The ranking and `balance.ts` earned-month figure stay monthly, per the ticket.

**Recommendations**

- **Migration.** One file, `set local lock_timeout = '5s'`:
  1. Drop `points_settings_points_check`. Re-add it with the four points columns only, 1–1000.
  2. Add a caps check: `manager_grant_cap >= 1 and admin_grant_cap >= 1`.
  3. Drop `points_settings_kudos_check`. Re-add it as `kudos_weekly_budget >= 0 and kudos_pair_limit >= 1`.
  4. Drop `points_settings_manager_budget_check`. Re-add it as `manager_monthly_budget >= 0`.
  5. Optionally add the column comment.
  6. Write the header with an R2 rollback note: forward-only; the previous image still works because its validator is stricter and the schema is looser. Add a bullet to `db/migrations/README.md`.
  7. Update `scripts/schema-check.mjs`: names, accepted and refused cases, and the new bounds.
- **Weekly count.** Use Option A, with no new index.
  - Run `EXPLAIN (ANALYZE, BUFFERS)` in the DB test or the PR notes. Expect an index scan on `points_ledger_org_actor_month_idx` with a heap filter on `created_at`.
  - Do the same for the pair query on `kudos_org_pair_created_idx`.
- **Tests (`pnpm test:db`).**
  - Pair: two sends on Sunday 23:59 UTC+7, then a send allowed at Monday 00:00. Both directions are counted together.
  - Manager: grants plus a mission approval in one week; a reversal does not refund; a month-straddling week, for example a grant on Friday the 30th or 31st plus one on the following Monday.
  - Seed rows by `created_at`; the trigger derives `earn_month`.
- **Validator.** Lower bounds are 0 for sends and budget, 1 for pair and caps. Cap each value at 2147483647. Keep the cross-field rules.

**Risks**

- Existing orgs keep `manager_monthly_budget = 300`, which at release now means 300 per week (about 4 times looser than before). Say so in the PR. Ming decides whether to scale it. Per the ticket, don't change stored values here.
- Release week: the current week's grants already count, so no Manager is reset. A Manager who used their whole monthly budget earlier in the month is not blocked, because only this week's rows are summed.
- Rolling back to the old image after someone saves values above the old ranges: the old image would read out-of-range settings. Check whether `readPointsSettings` in `src/server/points/settings.ts` validates on read, and whether the old UI breaks on a value like pair limit 50. The risk is read and display only, because the DB checks only get looser.
- `usedInMonth` casts `sum(amount)::int`. A very large budget is fine, but the sum itself is bounded by actual grants, so overflow is theoretical. Consider `::bigint`.
- `schema:check` asserts that index `points_ledger_org_actor_month_idx` exists (about line 3972). Don't drop or replace it.

**Open questions**

1. Should the physical column be renamed (trigger-synced expand-contract, with a contract ticket), or only relabelled? I recommend relabelling only.
2. Defaults: keep 300 per week, or scale to about 75 per week? Existing orgs' rows are not rewritten either way.
3. Keep the `limit: "monthly"` wire code and the `monthlyBudget` JSON field, or rename them with the UI in the same ticket? Renaming is safe because the app ships as one image, but cached old browser bundles may briefly send or read the old keys.
