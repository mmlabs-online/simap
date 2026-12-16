# Consult — api-platform-engineer — SIM-213 (2026-12-16)

## Findings (SIM-213, API contract; read-only)

**Current contract (all in repo):**
- Settings GET/PUT body uses the key `managerMonthlyBudget` (column `manager_monthly_budget`). It is defined in `src/lib/points/settings.ts` (type, defaults 300, `POINTS_SETTINGS_COLUMNS`). The PUT validator `validatePointsSettingsPut` in `src/lib/validate/points.ts` demands an exact key set. It allows 14, 16, 17 or 19 keys, because earlier tickets (SIM-191, SIM-197) added keys that old clients may omit. Any other key set returns 400 (`field: "body"`). Out-of-range values and cross-field failures return 422 (`field: "points"`).
- A pure rename would break every old client, and the previous image too. Old clients send `managerMonthlyBudget`, which `hasExactKeys` would reject. A new client talking to the previous server image would be rejected the same way.
- Grant limits GET (`src/app/api/points/limits/route.ts` -> `readGrantLimits` in `src/server/points/grants.ts`) returns `{perGrantCap, monthlyBudget, used, remaining}`.
- The refusal on the grant endpoint is 422 `grant_limit` with `limit: "per_grant" | "monthly"`, `cap` and `remaining`. This is typed in `src/lib/api/error.ts:183`, `src/ui/points/points-errors.ts:12`, `src/ui/points/points-member-api.ts:31,115,189` and `src/ui/points/grant-form.ts`.
- Mission approvals use the skip code `over_budget`, not `grant_limit`. The code is in `src/lib/points/missions.ts:104` and `src/ui/missions/missions-api.ts`. Its copy "Over your monthly budget." is in `src/ui/copy/missions.ts:135`.
- `kudos_pair_limit` (422, with `cap`) keeps its shape. Only the copy changes: `src/ui/copy/api.ts:155` says "this month's".
- Member-facing settings (`src/lib/points/history.ts:69-74`) strip `managerGrantCap`, `managerMonthlyBudget` and `adminGrantCap` through a destructure. A rename must update that destructure too. If it doesn't, the old key would be omitted from the strip and the new one would leak to members.
- Validation ranges today:
  - Sends per member per week: 0..50 (`KUDOS_WEEKLY_BUDGET_MAX`).
  - Pair limit: 1..10.
  - Manager budget: 0..100000.
  - Caps: 1..1000, via `POINTS_VALUE_MAX`.
- **`POINTS_VALUE_MIN/MAX` and `POINTS_VALUE_KEYS` also cover the rule points and `kudosPoints`, and those keep 1..1000.** The caps must be split out of `POINTS_VALUE_KEYS` into their own check.
- The DB constraints (`20261209120000_points_ledger.sql:101-109`) are:
  - `points_settings_points_check`: one constraint mixing rule points, `kudos_points` and both caps.
  - `points_settings_kudos_check`: weekly sends and pair limit.
  - `points_settings_manager_budget_check`.
- `20261211110000_points_checkin_rule.sql` adds `checkin_points_check`, and `20261211120000_points_music_costs.sql` adds `music_prices_check`. Those stay.
- The DB check on `points_settings_points_check` must be dropped and re-added without the two caps, so rule points and `kudos_points` stay 1..1000.
- `scripts/schema-check.mjs` (about lines 3861 and 3897) hard-codes `manager_monthly_budget`, the default 300 and the constraint names. It needs an update for the new column and constraints.

## Recommendations

1. **Wire rename with a tolerant PUT (expand phase).**
   - The API and TS type use `managerWeeklyBudget`.
   - The validator accepts exactly one of `managerWeeklyBudget` or the legacy `managerMonthlyBudget` in the budget slot. It is treated as a key-set variant, like the check-in and music shapes. If both are present or neither is, return 400.
   - The legacy value is mapped to the weekly field on write. This keeps old clients working, and the response always returns the new key.
   - GET should return only `managerWeeklyBudget`. Optionally also return `managerMonthlyBudget` as a deprecated alias with the same value until the contract ticket. That helps old browser tabs; it is additive and breaks nothing.
   - If the alias is returned, the "previous image keeps working" requirement is met in both directions. The previous image reads the old column, so write both columns, or use a trigger or generated sync. See Risk 1.
2. **Migration (R2).** Add the column `manager_weekly_budget integer not null default 300`, backfilled from `manager_monthly_budget`. Then:
   - Drop `points_settings_manager_budget_check` and `points_settings_kudos_check`, and re-add them with lower bounds only. The re-added checks are `manager_weekly_budget >= 0`, `kudos_weekly_budget >= 0`, `kudos_pair_limit >= 1`.
   - Replace `points_settings_points_check`: keep rule points and `kudos_points` at 1..1000, and make the caps `>= 1`.
   - Postgres `integer` already caps at 2147483647, and the column type enforces it, so no explicit upper check is needed.
   - Relaxing is safe for the previous image. Its validator still enforces the old maximums, and the DB is looser.
   - The old column drops in a later contract ticket.
3. **Integer ceiling.** Add a shared `SETTINGS_INT_MAX = 2147483647` in `src/lib/points/settings.ts` and use it in `inRange` for the five unbounded fields. `Number.isInteger` already rejects fractions and NaN. Non-JSON-finite values cannot arrive. Values above the ceiling return 422 `points`, not a 500 from Postgres. The UI form validator (`src/ui/points/points-state.ts:60`, `RANGES`) uses the same constant. Remove `KUDOS_PAIR_LIMIT_MAX`, `KUDOS_WEEKLY_BUDGET_MAX` and `MANAGER_MONTHLY_BUDGET_MAX` (and their tests), or keep them only if still referenced.
4. **Cross-field rules.** Keep `managerGrantCap <= adminGrantCap` and `managerGrantCap <= budget` (budget 0 = disabled, as now: `managerWeeklyBudget !== 0 && ...`). The budget check must tolerate large values without overflow; plain JS numbers under 2^31 are fine.
5. **Grant limits GET.** Return `weeklyBudget` as the canonical field and keep `monthlyBudget` with the same value as a deprecated alias for one release (additive). `used` and `remaining` keep their names, with week semantics. The client parser `points-member-api.ts:115` currently requires `monthlyBudget` to be number-or-null. Make the new parser accept either (prefer `weeklyBudget`), so a new UI works against the previous server during rollout.
6. **Refusal codes.** The error shape is unchanged.
   - `grant_limit.limit` currently has `"monthly"`. Emit `"weekly"` going forward; the client types should accept both `"weekly"` and `"monthly"` (treat `monthly` as weekly) so a new UI works against the previous server and the reverse. If the planner wants zero client risk, the alternative is to keep the literal `"monthly"` and document it as legacy. I recommend `"weekly"`, because a stable machine code that lies about its meaning is a worse debt.
   - Mission skip code `over_budget` is unchanged. Only copy changes ("Over your weekly budget.").
   - `kudos_pair_limit` and `kudos_budget` are unchanged. Only copy changes.
   - No new HTTP statuses. 401/403 stay in the wrapper (R7).
7. **Ripple list for the plan.**
   - `src/lib/points/limits.ts`: `usedThisMonth` -> `usedThisWeek`; the `limit` union.
   - `src/server/points/grants.ts`: `usedInMonth` -> week window; also `missions.ts:580`.
   - `src/lib/points/history.ts:69-74`.
   - `src/app/api/points/points-routes.test.ts:107,206-213`.
   - `src/ui/copy/points.ts`, `src/ui/copy/missions.ts`, `src/ui/copy/api.ts`, `src/ui/copy/cookie-rules.ts` and `src/ui/points/cookie-rules-rows.ts`.
   - Tests for validator, state, limits and the DB.
   - Spec and `db/migrations/README.md`.

## Risks

1. **Dual-column consistency during the expand window.** If the previous image runs against the new schema, it writes `manager_monthly_budget` only. The new image would read a stale `manager_weekly_budget`. Options:
   - A sync trigger copying either column to the other.
   - The new image writes both columns and reads the weekly one, and the planner accepts staleness for the short rollout window.
   - A simpler alternative that avoids a rename: keep the DB column name and only rename the API key. That gives no dual-column problem and a smaller migration (just constraint relaxing). The planner should weigh it; the ticket allows either. I lean to keeping the column and aliasing it in `POINTS_SETTINGS_COLUMNS` for the least risk, with a rename deferred to the contract ticket. The cost is a mismatch between the column name and its meaning, which needs a column comment.
2. **Semantic shift of stored values.** The same number now means per week. The 300/week default is 4x looser than before in practice (about 1200/month), and pair 2/week is looser than 2/month. This is the open question for Ming. Existing orgs keep their stored values, so their effective limits rise silently. Communicate that in the release notes.
3. **Old clients and a new server.** Old UI tabs sending `managerMonthlyBudget` must still get 200. A key-set allow-list test is needed for each variant: legacy, new, both (400) and neither (400).
4. **Old UI against new `limit: "weekly"`.** An old UI that does not recognize `weekly` drops the limit (`points-member-api.ts:189` ignores unknown values), so the refusal shows a generic message. Cosmetic, not breaking, but note it.
5. **Validator and form drift.** The server validator and `points-state.ts` `RANGES` are duplicated. Both must change together (tests exist for both).
6. Removing maximums lets an Admin enter 2,147,483,647 for the sums. Sums over the ledger may overflow `integer` if the budget arithmetic is done in SQL. Use `bigint` in SQL aggregates (check `sum()` casting in grants and missions, though `sum(integer)` already returns bigint).

## Open questions for the planner and Ming
1. Rename the column (expand with sync) or keep `manager_monthly_budget` and rename only the API key? I recommend the latter for this ticket.
2. Should GET return the deprecated `managerMonthlyBudget` alias for one release, or only the new key (PUT stays tolerant either way)?
3. `grant_limit.limit` literal: switch to `"weekly"` (recommended, with clients accepting both) or keep `"monthly"`?
4. Default budget: 300/week, or about 75/week (Ming's question already in the ticket)? That affects the migration default and `POINTS_DEFAULTS`, which a DB test keeps equal to the column defaults.
5. Do the ranges for points per rule and music prices stay as they are? The ticket says yes. The split of `points_settings_points_check` assumes so.

Files consulted: /home/user/simap/work/tickets/SIM-213/ticket.md, /home/user/simap/src/lib/validate/points.ts, /home/user/simap/src/lib/points/settings.ts, /home/user/simap/src/lib/points/limits.ts, /home/user/simap/src/server/points/grants.ts, /home/user/simap/db/migrations/20261209120000_points_ledger.sql.
