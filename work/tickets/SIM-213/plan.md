Status: READY

# Plan — SIM-213: Cookie limits per week (pair limit, Manager budget) and no min/max on the limit settings

Gate: **plan-approval** (DB migration = High path). Ming approves this plan, including the recommended defaults in
`## Assumptions` → *Open decisions for Ming*, before IMPLEMENT starts.

## Scope summary
- `work/decisions.md` D208 (2026-12-16): "the kudos pair limit and the Manager grant budget count per UTC+7 ISO week
  (Monday–Sunday) instead of per month; the limit settings (weekly sends, pair limit, Manager and Admin per-grant caps,
  Manager budget) lose their fixed maximums and keep only whole numbers, their lower bound, the integer ceiling and the
  cross-field rules. Amends PTS-02, PTS-03, PTS-07, OQ-136, OQ-137."
- Ticket scope: "**Pair limit per week:** ... per UTC+7 ISO week (Monday–Sunday), the same week as the per-member
  weekly budget (Kudos `week`). ... 422 `kudos_pair_limit` unchanged." / "**Manager budget per week:** a Manager's
  grants plus mission approvals count per UTC+7 ISO week, not per earn month. Rename the setting 'Manager monthly
  budget' → 'Manager weekly budget' (label, hints, grant dialog summary 'Remaining this week', error copy 'Over your
  weekly budget'). Admin keeps no budget." / "**No min/max ranges** on ... Sends per member per week (was 0–50), Send
  limit per pair (was 1–10), Manager limit per grant (was 1–1000), Manager weekly budget (was 0–100000), Admin limit per
  grant (was 1–1000). Keep only: whole numbers, the existing lower bound (0 where 0 has a meaning, else 1), the Postgres
  `integer` ceiling, and the cross-field rules (Manager limit ≤ Admin limit, Manager limit ≤ Manager budget)."
- Spec being amended (`docs/spec-v1.md`): PTS-02 lines 2445-2450 ("Points values are whole numbers 1–1000"), PTS-03
  lines 2459-2461 ("monthly budget ... counted per UTC+7 calendar month"), PTS-07 lines 2535-2536 ("in the pair window
  (OQ-137)"), OQ-136 lines 3412-3415, OQ-137 lines 3416-3418 ("2 kudos per UTC+7 calendar month ... (1–10)").
- Out of scope (ticket): points per rule and music prices keep 1–1000 / 0–1000; the monthly earned ranking and
  "Cookies earned this month" stay monthly; no stored value of existing orgs is changed.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Pair limit counted per UTC+7 ISO week (both directions); a send in a new week is allowed again; boundary test at Sunday 23:59 / Monday 00:00 UTC+7 | `src/lib/points/week.test.ts` and `src/lib/points/kudos.test.ts` (window boundaries); `pnpm test:db src/server/points/kudos.db.test.ts -t "pair limit"`: A→B, B→A at NOW (Wed 2026-12-09), third send refused 422 `kudos_pair_limit` cap 2, still refused at `2026-12-13T16:59:00Z` (Sun 23:59 UTC+7), allowed at `2026-12-13T17:00:00Z` (Mon 00:00 UTC+7) |
| 2 | Manager budget counted per UTC+7 ISO week (grants + mission approvals; reversals do not refund); grant dialog and errors say "this week"; Admin unaffected | `pnpm test:db src/server/points/grants.db.test.ts` (rewritten budget test + new month-straddling test) and `src/server/points/missions-api.db.test.ts -t budget`; unit `src/ui/points/grant-form.test.ts`, `points-errors.test.ts`, `GrantPointsDialog.test.tsx` assert "Remaining this week" / "Over your weekly budget"; Admin case asserts `weeklyBudget: null` |
| 3 | Settings accept values above the old maximums (pair 50, weekly sends 200, Admin cap 5000) via API and UI; negative, fractional and above-`integer` values still 422; cross-field rules hold | `src/lib/validate/points.test.ts` (new cases incl. 2147483647 ok, 2147483648 → `points`, -1, 1.5), `src/ui/points/points-state.test.ts` (same in the form), `src/server/points/settings-write.db.test.ts` (save pair 50 / sends 200 / Admin cap 5000 / Manager budget 100001 round-trips), `pnpm schema:check` (DB accepts the large values, refuses below the lower bound) |
| 4 | Migration is forward-only, keeps the previous image working, `pnpm schema:check` passes | Reviewer reads the migration header (expand-only: only checks loosened, no column renamed or dropped, every column the previous image names still exists); `pnpm migrate:smoke`, `pnpm schema:check`, `pnpm test:db` green |
| 5 | Spec §4, PTS-02/03/07, §8 and OQ-136/137 amended (D208); all checks pass; unit + DB tests for each limit | Diff of `docs/spec-v1.md` (lines listed in Files); `pnpm format:check && pnpm typecheck && pnpm check:layers && pnpm test && pnpm test:db && pnpm schema:check` all green |
| 6 | (contract) Old clients keep working during rollout: PUT with the legacy `managerMonthlyBudget` key → 200; both keys or neither → 400; admin GET returns the deprecated alias; limits GET returns `monthlyBudget` alias | `src/lib/validate/points.test.ts` key-set cases; `src/app/api/points/points-routes.test.ts` (alias fields present, `limit: "weekly"`); `src/lib/points/settings.test.ts › withLegacyBudgetKey` |

## Ming verification after merge
- After the release is deployed: open Configurations → Cookies in production, confirm the page loads with the
  "Manager weekly budget" label and that saving an existing org's settings succeeds (proves the migration ran on the
  hosted DB).
- Tell org Admins (release note): existing stored values now mean **per week** — e.g. a Manager budget of 300 was
  300/month and is now 300/week; a pair limit of 2 is now 2/week (see Assumptions, decision 2).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261216100000_points_limits_weekly.sql` (new) | Drop/re-add the three `points_settings` checks with lower bounds only; split the caps out of `points_settings_points_check`; column comment | Relax DB ranges (AC3, AC4) | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | One bullet for the new migration (what, expand-only reasoning, rollback note) | R2 documentation convention (see lines 331-346) | **Yes** (`db/migrations/**`) |
| `scripts/schema-check.mjs` | Constraint-name list (3585-3591, + `points_settings_caps_check`); refusal table 3875-3900 (drop "pair limit 11", "weekly budget 51", "monthly budget 100001"; add lower-bound rows, see Approach 2); add accepted cases (pair 50, sends 200, Admin cap 5000, budget 2147483647) and a refused `2147483648` (22003) | `pnpm schema:check` must follow the schema (AC4) | No |
| `src/lib/points/week.ts` (new) | `weekWindowUtc7(now): { weekStart: string; from: string; to: string }` (Monday 00:00 UTC+7 inclusive, next Monday exclusive, as ISO instants; `weekStart` = `YYYY-MM-DD`) plus `weekEarnMonthsUtc7(now): string[]` (the 1-2 earn months the week touches) | Shared UTC+7 week for kudos pair and Manager budget (consult DB #3) | No |
| `src/lib/points/week.test.ts` (new) | Boundary and month/year-straddling tests | AC1, AC2 | No |
| `src/lib/points/kudos.ts` | `kudosWindowsUtc7` builds on `weekWindowUtc7`; `pairFrom = from`, `pairTo = to`; comments lines 11, 16 lose the month wording | Pair window weekly (AC1) | No |
| `src/lib/points/kudos.test.ts` | Lines 26-34: pair window = the week, not the month | AC1 | No |
| `src/lib/points/settings.ts` | Rename key `managerMonthlyBudget` → `managerWeeklyBudget` (type line 19, defaults line 43, column map line 66 still `"manager_monthly_budget"`); add `SETTINGS_INT_MAX = 2147483647`, `LIMIT_KEYS` + `LIMIT_MIN` (`kudosWeeklyBudget 0, kudosPairLimit 1, managerGrantCap 1, managerWeeklyBudget 0, adminGrantCap 1`); add `LEGACY_BUDGET_KEY = "managerMonthlyBudget"` and `withLegacyBudgetKey(view)`; remove `KUDOS_PAIR_LIMIT_MAX`, `KUDOS_WEEKLY_BUDGET_MAX`, `MANAGER_MONTHLY_BUDGET_MAX` | One source of truth for the bounds (AC3); TS/JSON rename (decision 3) | No |
| `src/lib/points/settings.test.ts` | Lines 4-7, 34, 75-77: drop removed MAX constants; defaults within `LIMIT_MIN..SETTINGS_INT_MAX`; `withLegacyBudgetKey` test | AC3, AC6 | No |
| `src/lib/validate/points.ts` | Legacy-key normalisation before the key-set check; caps out of `POINTS_VALUE_KEYS` (50-58); lines 108-112 use `LIMIT_MIN`/`SETTINGS_INT_MAX`; cross-field rules on `managerWeeklyBudget`; doc comment line 68 | AC3, AC6 | No |
| `src/lib/validate/points.test.ts` | Lines 111-128 and new cases (see Tests) | AC3, AC6 | No |
| `src/lib/points/limits.ts` | `usedThisMonth` → `usedThisWeek`; `limit: "per_grant" \| "weekly"`; settings pick `managerWeeklyBudget`; comments | AC2, wire code (decision 4) | No |
| `src/lib/points/limits.test.ts` | Lines 5-26 renamed; `limit: "weekly"` | AC2 | No |
| `src/lib/points/history.ts` | Lines 67-75: strip `managerWeeklyBudget` (never the legacy alias, which is not in `PointsSettings`) | Members must not see Manager limits (PTS-02, OQ-207) | No |
| `src/lib/points/history.test.ts` | Lines 64, 92, 100: new key; assert neither key in the public projection | Leak guard | No |
| `src/lib/api/error.ts` | Line 183: `limit?: "per_grant" \| "weekly" \| "monthly"` (`monthly` = legacy, read only) | Typed error body (decision 4) | No |
| `src/server/points/grants.ts` | `usedInMonth` → `usedInWeek` (week range + earn-month prefilter, clamped sum); `GrantLimits` → `{ perGrantCap, weeklyBudget, monthlyBudget /* deprecated alias */, used, remaining }`; `GrantResult.limit` "weekly"; comments lines 26, 57 | AC2, AC6 | No |
| `src/server/points/missions.ts` | Line 22 import and line 580: `usedInWeek`, `settings.managerWeeklyBudget` | Mission approvals share the weekly budget (AC2) | No |
| `src/server/points/kudos.ts` | No code change expected (`countPair` already takes `w.pairFrom/w.pairTo`, line 238); touch only if a comment mentions the month | AC1 | No |
| `src/app/api/admin/points/settings/route.ts` | GET (line 16) and PUT (line 34) respond with `withLegacyBudgetKey(view)` | Old admin tabs keep reading settings (AC6) | No |
| `src/app/api/points/points-routes.test.ts` | Lines 107, 206-213: new key, `limit: "weekly"`, `weeklyBudget` + `monthlyBudget` alias in the limits body | AC6 | No |
| `src/ui/points/points-state.ts` | Imports 1-13 and `BOUNDS` 50-64 from `LIMIT_MIN`/`SETTINGS_INT_MAX`; key rename line 125; unbounded fields use the new `wholeAtLeast` message | Form = API rules (consult API risk 5) | No |
| `src/ui/points/points-state.test.ts` | Lines 4-6, 49, 94, 136, 164-182 | AC3 | No |
| `src/ui/points/points-api.ts` | `readSettings` (27-37): if `managerWeeklyBudget` is missing, take `managerMonthlyBudget` (new UI against a previous server during rollout) | AC6 | No |
| `src/ui/points/points-member-api.ts` | Imports 9-17; `readPublicSettings` 95-96: `kudosWeeklyBudget` ≥ 0, `kudosPairLimit` ≥ 1, ≤ `SETTINGS_INT_MAX` (else the member Cookie rules page breaks on pair 50); `readLimits` 112-119 normalises `weeklyBudget ?? monthlyBudget`; line 31 and 189: accept `"weekly"` and `"monthly"`, store `"weekly"` | AC3 (members see large values), AC6 | No |
| `src/ui/points/points-member-api.test.ts` | Lines 61, 112-118 + legacy-body cases | AC6 | No |
| `src/ui/points/grant-form.ts` | `GrantLimits.monthlyBudget` → `weeklyBudget` (line 10, 77, 82); comment line 74 | AC2 | No |
| `src/ui/points/grant-form.test.ts` | Lines 11-12, 66 | AC2 | No |
| `src/ui/points/points-errors.ts` | Line 12 type; line 33 `limit === "weekly" \|\| limit === "monthly"` → `pointsCopy.refusals.weekly` | AC2 | No |
| `src/ui/points/points-errors.test.ts` | Line 18 + a `"weekly"` case | AC2 | No |
| `src/ui/points/GrantPointsDialog.test.tsx` | Fixtures lines 8, 35, 47 → `weeklyBudget`; assert "Remaining this week" | AC2 | No |
| `src/ui/points/PointsSettingsView.tsx` | Line 215: `number("managerWeeklyBudget", pointsCopy.limits.managerWeeklyBudget)` | Label (AC2) | No |
| `src/ui/points/cookie-rules-rows.test.ts` | Line 173 key rename | Typecheck | No |
| `src/ui/missions/MissionClaimsPanel.tsx` | Lines 258-263: `limits.weeklyBudget` | Mission approve dialog budget line | No |
| `src/ui/missions/missions-api.ts` | Line 182: accept `"weekly"` and `"monthly"`, store `"weekly"` (and its result type) | AC6 | No |
| `src/ui/missions/MissionFormDialog.test.tsx`, `src/ui/missions/mission-form.test.ts` | Fixtures line 13 / 14 → `weeklyBudget` | Typecheck | No |
| `src/ui/copy/points.ts` | Lines 55-62, 72-88, 154-161, 191-194 (see Approach 7); add `errors.wholeAtLeast(min)` | AC2, AC3 | No |
| `src/ui/copy/missions.ts` | Lines 113-114, 135-136: "this week" / "Over your weekly budget" | AC2 | No |
| `src/ui/copy/api.ts` | Line 155: "You two have reached this week's send limit." | AC1 copy | No |
| `src/ui/copy/cookie-rules.ts` | Line 51: "per week" | Cookie rules page (PTS-13) | No |
| `src/server/points/kudos.db.test.ts` | Rewrite test at 213-233 (week boundary); add "pair 50 accepted" | AC1 | No |
| `src/server/points/grants.db.test.ts` | Test at 173 (week instead of month, `limit: "weekly"`), 211/222/262/269 shapes; new month-straddling week test | AC2 | No |
| `src/server/points/missions-api.db.test.ts` | Test at 416 ("last week is not counted"), shapes | AC2 | No |
| `src/server/points/settings-write.db.test.ts` | New test: large values round-trip; legacy-key PUT body via the validator saves the weekly field | AC3, AC6 | No |
| `src/server/points/points.db.test.ts` | Only if a fixture names `managerMonthlyBudget` (typecheck will tell) | Typecheck | No |
| `docs/spec-v1.md` | Line 166 (§4 PointsSettings row), 2445-2450 (PTS-02), 2459-2461 + 2504 + 2523 (PTS-03/05/06 "monthly budget"), 2535-2536 (PTS-07), 2575 (unit tests list), 2701-2702 (PTS-13 rule text), 3412-3418 (OQ-136/137, append "Amended 2026-12-16 (D208)"); check 1517, 2393, 3663, 3753, 3965, 3981 and amend only where they state the live rule (not history). §8 has no points rule (it is Non-functional, line 2878); the "Configurations → Cookies" text lives in PTS-02, so amend it there and note this in impl-log | AC5 | No |

## Data model / migration
File `db/migrations/20261216100000_points_limits_weekly.sql` (forward-only, one transaction, expand-only):

```sql
-- SIM-213 (D208; amends PTS-02/03/07, OQ-136, OQ-137): the cookie limit settings lose their fixed maximums.
-- Expand-only: checks are only loosened; no column is added, renamed or dropped. manager_monthly_budget keeps its
-- name and now stores the Manager's WEEKLY budget (the app maps it to managerWeeklyBudget). The previous image names
-- the same columns and its validator is stricter than these checks, so it keeps working.
-- Rollback: none (forward-only). Re-tightening needs a later migration that first clamps stored values.
set local lock_timeout = '5s';

alter table points_settings drop constraint points_settings_points_check;
alter table points_settings add constraint points_settings_points_check check (
  checkin_early_points between 1 and 1000 and device_return_on_time_points between 1 and 1000
  and profile_complete_points between 1 and 1000 and kudos_points between 1 and 1000);
alter table points_settings add constraint points_settings_caps_check check (
  manager_grant_cap >= 1 and admin_grant_cap >= 1);

alter table points_settings drop constraint points_settings_kudos_check;
alter table points_settings add constraint points_settings_kudos_check check (
  kudos_weekly_budget >= 0 and kudos_pair_limit >= 1);

alter table points_settings drop constraint points_settings_manager_budget_check;
alter table points_settings add constraint points_settings_manager_budget_check check (manager_monthly_budget >= 0);

comment on column points_settings.manager_monthly_budget is
  'Manager grant budget per UTC+7 ISO week since SIM-213 (D208); name kept for the previous image';
```
- Constraint names kept where they exist (`points_settings_points_check`, `_kudos_check`, `_manager_budget_check`), one
  new (`points_settings_caps_check`). Re-adding validates existing rows; every stored row already satisfies the looser
  checks, and `points_settings` has one row per org, so the scan is trivial.
- Upper bound = the `integer` column type (2147483647); the app refuses above it with 422 before Postgres sees it.
- Defaults unchanged (`kudos_pair_limit 2`, `manager_monthly_budget 300`, decision 2). `checkin_points_check`,
  `music_prices_check`, `cutoff_check` untouched.
- No index change: `points_ledger_org_actor_month_idx (org_id, actor, earn_month) include (amount) where source in
  ('grant','mission')` (migration `20261209130000`) serves the weekly sum with an earn-month prefilter; the pair count
  uses `kudos_org_pair_created_idx`. Both stay asserted in `schema:check` (~line 3972).
- No ledger or kudos schema change (no `week` column on the ledger; consult DB #3).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/admin/points/settings` | — | `{ settings: {…, managerWeeklyBudget, managerMonthlyBudget /* deprecated alias, same value */}, updatedAt, updatedBy }` | 200, 503; auth codes from the wrapper only (R7) | Admin |
| PUT | `/api/admin/points/settings` | Today's key sets (14/16/17/19 keys) with **exactly one** of `managerWeeklyBudget` or legacy `managerMonthlyBudget` in the budget slot | Same as GET (both keys) | 200; 400 `invalid_request` (wrong shape, both or neither budget key); 422 `invalid_points` (below lower bound, fraction, > 2147483647, rule points/prices out of 1–1000 / 0–1000, cross-field) | Admin |
| GET | `/api/points/limits` | — | `{ perGrantCap, weeklyBudget, monthlyBudget /* deprecated alias */, used, remaining }`; `used`/`remaining` are this UTC+7 week's; Admin: budget fields `null` | 200, 409 `points_off`, 503 | Manager+ |
| POST | `/api/points/grants` | unchanged | unchanged | 422 `grant_limit` with `limit: "per_grant" \| "weekly"` (was `"monthly"`), `cap`, `remaining` | Manager+ |
| POST | mission claim decide (existing route) | unchanged | unchanged; skip code `over_budget` unchanged, counted per week | unchanged | Manager+ |
| POST | kudos send (existing route) | unchanged | unchanged | 422 `kudos_pair_limit` with `cap`, counted per week | User |
| GET | `/api/points/settings` (public) | — | unchanged shape; never contains either budget key | 200 | User |

The aliases (`managerMonthlyBudget` in the admin settings body, `monthlyBudget` in limits) and the legacy PUT key are
removed in a follow-up contract ticket (see Assumptions).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/points/week.test.ts › weekWindowUtc7: Sunday 23:59 UTC+7 (2026-12-13T16:59:59.999Z) is in the week of 2026-12-07; Monday 00:00 UTC+7 (2026-12-13T17:00:00Z) starts 2026-12-14` | AC1/AC2 boundary |
| `… › from/to are Monday 00:00 UTC+7 instants (2026-12-06T17:00:00.000Z / 2026-12-13T17:00:00.000Z)` | Window instants |
| `… › week of Thu 2026-12-31 spans 2026-12-28..2027-01-04 and weekEarnMonthsUtc7 = ["2026-12-01","2027-01-01"]; a mid-month week gives one month` | Month/year straddle |
| `… › throws RangeError on an invalid Date` | Edge |
| `src/lib/points/kudos.test.ts › pair window equals the UTC+7 week (pairFrom = Monday 00:00, pairTo = resetsAt)` (replaces lines 26-34) | AC1 |
| `src/lib/validate/points.test.ts › limits accept values above the old maximums (pair 50, sends 200, Admin cap 5000, Manager cap 2000 with Admin 5000 and budget 100001, 2147483647)` | AC3 |
| `… › limits refuse -1 sends, pair 0, caps 0, budget -1, 1.5, 2147483648 → points` | AC3 |
| `… › rule points and kudosPoints still refuse 1001; music prices still refuse 1001` | Out of scope kept |
| `… › cross-field: Manager cap > Admin cap → points; cap > weekly budget → points; budget 0 skips the budget rule` | AC3 |
| `… › legacy key: body with managerMonthlyBudget → ok, value.managerWeeklyBudget set, no legacy key in value; both keys → body; neither → body` (for each of the 4 shapes at least once) | AC6 |
| `src/lib/points/settings.test.ts › withLegacyBudgetKey adds managerMonthlyBudget equal to managerWeeklyBudget and keeps other fields` | AC6 |
| `src/lib/points/limits.test.ts › Manager over the weekly budget → limit "weekly"` (updated) | AC2 |
| `src/lib/points/history.test.ts › public settings contain neither managerWeeklyBudget nor managerMonthlyBudget` | Leak guard |
| `src/ui/points/points-state.test.ts › accepts pair 50, sends 200, Admin cap 5000; refuses -1, 2147483648 with the wholeAtLeast message` | AC3 (UI) |
| `src/ui/points/points-member-api.test.ts › readPublicSettings accepts pair 50 / sends 200; readLimits maps legacy monthlyBudget to weeklyBudget; grant_limit "monthly" and "weekly" both read as "weekly"` | AC3, AC6 |
| `src/ui/points/points-errors.test.ts › grant_limit weekly → "Over your weekly budget. … left this week."` | AC2 |
| `src/ui/points/grant-form.test.ts › limitsSummary says "Remaining this week"` | AC2 |
| `src/app/api/points/points-routes.test.ts › limits body has weeklyBudget and monthlyBudget alias; grant refusal limit "weekly"; admin settings GET has both budget keys` | AC6 |
| `src/server/points/kudos.db.test.ts › pair limit counts both directions per UTC+7 week; Sun 23:59 still refused, Mon 00:00 allowed; other pairs independent` (replaces 213-233, budget 10) | AC1 |
| `… › pair limit 50 is enforced at 50` (settings row `kudos_pair_limit 50`, 50 sends spread over two senders → 51st refused; or seed 50 kudos rows by `created_at` then send) | AC3 at runtime |
| `src/server/points/grants.db.test.ts › Manager budget per week: 250 then 60 → weekly remaining 50; last week's grant and other actors not counted; mission counts; reversed grant still counts; Admin 500 ok / 501 per_grant` (rewrites 173) | AC2 |
| `… › month-straddling week: grants on Thu 2026-12-31 and Fri 2027-01-01 (UTC+7) both count in the week of 2026-12-28; a grant on Sun 2026-12-27 23:59 UTC+7 does not; Mon 2027-01-04 00:00 UTC+7 resets` (seed ledger rows by `created_at`; trigger derives `earn_month`) | AC2, prefilter correctness |
| `… › readGrantLimits: Manager weeklyBudget/monthlyBudget alias/used/remaining; Admin nulls` (211, 269) | AC2, AC6 |
| `src/server/points/missions-api.db.test.ts › budget: over-budget claims skipped; Admin has no budget; last week is not counted` (416) | AC2 |
| `src/server/points/settings-write.db.test.ts › saves values above the old maximums (pair 50, sends 200, Admin cap 5000, budget 100001) and reads them back; audit row records managerWeeklyBudget` | AC3, AC4 |
| `scripts/schema-check.mjs` section 33: new accepted/refused rows and the constraint list | AC4 |

## Approach
1. **Week helper (lib, pure).** Create `src/lib/points/week.ts` reusing the arithmetic of `kudosWindowsUtc7`
   (`src/lib/points/kudos.ts:17-31`, fixed +7h, no DST, D35): `from = monday - OFFSET_MS`, `to = from + 7d`,
   `weekStart = monday` as date. `weekEarnMonthsUtc7(now)` = distinct `earnMonthUtc7(new Date(from))` and
   `earnMonthUtc7(new Date(to - 1))` (`src/lib/points/month.ts`). Rewire `kudosWindowsUtc7` to it so `pairFrom/pairTo`
   are the week (field names kept to keep the diff small; comment says "the UTC+7 ISO week, OQ-137 amended D208").
   `kudos.week` and the pair window are now the same week by construction.
2. **Migration + schema-check.** Write the migration above, the README bullet (style of lines 331-346: what changed,
   why expand-only, rollback note), and update `scripts/schema-check.mjs`: add `points_settings_caps_check` to the name
   list; in the refusal table replace the three old-max rows with lower-bound rows (`kudos_weekly_budget -1`,
   `kudos_pair_limit 0` → `points_settings_kudos_check`; `manager_monthly_budget -1` → `_manager_budget_check`;
   `manager_grant_cap 0`, `admin_grant_cap 0` → `points_settings_caps_check`); keep "points 1001" on
   `points_settings_points_check`; add an accepted loop for `kudos_pair_limit 50`, `kudos_weekly_budget 200`,
   `admin_grant_cap 5000`, `manager_monthly_budget 2147483647`; add `kudos_pair_limit 2147483648` refused with SQLSTATE
   `22003` (check how `refused()` matches; if it requires a constraint name, assert the code only). Defaults block
   (3854-3872) unchanged under decision 2.
3. **Settings constants (lib).** In `src/lib/points/settings.ts` rename the key to `managerWeeklyBudget` (column map
   still `manager_monthly_budget`), add `SETTINGS_INT_MAX`, `LIMIT_MIN`, `LEGACY_BUDGET_KEY`, `withLegacyBudgetKey`,
   remove the three `*_MAX` limit constants. `POINTS_VALUE_MIN/MAX` stay for rule points (1–1000). TypeScript then
   lists every reference to fix (the grep in this plan's Files table is the expected set).
4. **Validator.** In `validatePointsSettingsPut`: after `isRecord`, if `Object.hasOwn(body, "managerMonthlyBudget")
   && !Object.hasOwn(body, "managerWeeklyBudget")`, work on a copy with the key renamed; otherwise unchanged (both keys
   → the extra key fails `hasExactKeys` → 400; neither → 400). Remove `managerGrantCap`/`adminGrantCap` from
   `POINTS_VALUE_KEYS`; check every `LIMIT_MIN` key with `inRange(v, LIMIT_MIN[k], SETTINGS_INT_MAX)`; keep the
   cross-field rules on the new key. Output never contains the legacy key.
5. **Server counting.** In `src/server/points/grants.ts` replace `usedInMonth` with `usedInWeek`:
   ```sql
   select least(coalesce(sum(amount), 0), 2147483647)::int as used from points_ledger
   where org_id = $1 and actor = $2 and source in ('grant', 'mission')
     and earn_month = any($3::date[]) and created_at >= $4::timestamptz and created_at < $5::timestamptz
   ```
   with `[sub, weekEarnMonthsUtc7(now), w.from, w.to]` (the clamp avoids a 22003 if an Admin raised the budget near the
   ceiling; `remainingBudget` is unaffected because budget ≤ the ceiling). Reversals (`source = 'reversal'`) stay
   excluded → no refund. `missions.ts:580` calls the same helper; `lockGrantor` serialisation unchanged. Update
   `readGrantLimits` to return `weeklyBudget` plus the `monthlyBudget` alias, `checkGrantLimit` to `usedThisWeek` and
   `limit: "weekly"`. Kudos: no server SQL change (`countPair` already ranges on `created_at`). Run `EXPLAIN (ANALYZE,
   BUFFERS)` once for both queries against the test DB and paste the plan lines into `impl-log.md` (expect
   `points_ledger_org_actor_month_idx` and `kudos_org_pair_created_idx`).
6. **Routes.** Admin settings GET/PUT wrap the view with `withLegacyBudgetKey`. Limits route needs no change (the
   alias comes from `readGrantLimits`). Grants route passes `r.limit` through unchanged. No new status codes; auth codes
   stay in `withAuth` (R7); every query still goes through `orgQuery` with the token's org (R6).
7. **UI + copy (D36, `src/ui/copy/*`).**
   - `points.ts`: `kudos.weeklyBudget.hint` "How many times a member can send a cookie each week (Monday to Sunday,
     UTC+7). 0 or more."; `kudos.pairLimit.hint` "Most sends two members can exchange per week (Monday to Sunday,
     UTC+7), both directions together. 1 or more."; `limits.managerGrantCap.hint` "… Not above the Admin limit or the
     weekly budget."; key `limits.managerWeeklyBudget` = { label "Manager weekly budget", hint "Most cookies a Manager
     can grant per week (Monday to Sunday, UTC+7), grants and mission approvals together. 0 means Managers cannot
     grant." }; `adminGrantCap.hint` unchanged; `errors.wholeAtLeast(min)` "Enter a whole number, {min} or more (at
     most 2,147,483,647)."; `errors.managerOverBudget` "… Manager weekly budget."; `grant.managerSummary` "Remaining
     this week: …"; `adminSummary` "… No weekly limit."; `noBudget` "No weekly budget left."; `overRemaining` "… left
     this week."; `refusals.monthly` → `refusals.weekly` "Over your weekly budget." / "Over your weekly budget. {n} left
     this week."
   - `missions.ts` 114 "left this week", 135-136 "Over your weekly budget"; `api.ts` 155 "this week's send limit";
     `cookie-rules.ts` 51 "per week".
   - `points-state.ts` BOUNDS from `LIMIT_MIN`/`SETTINGS_INT_MAX`; the five limit fields show `wholeAtLeast`, the rest
     keep `whole(min,max)`. `PointsSettingsView.tsx` line 215 key rename. Readers in `points-api.ts`,
     `points-member-api.ts`, `missions-api.ts` accept the legacy key / `"monthly"` and normalise to the weekly name.
8. **Spec.** Amend the lines listed in Files; each amended rule cites "(D208)". Keep the "Cookies earned this month"
   and ranking text monthly.
9. **Checks.** `pnpm format`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test`, `pnpm test:db`, `pnpm migrate:smoke`,
   `pnpm schema:check`.

Rules: R1 — new code is in `src/lib/**` (pure) or existing server/api/ui files, imports unchanged in direction;
`pnpm check:layers`. R2 — expand-only migration, no rename, header + README note. R3 — no config. R4 — only the files
above. R5 — tests listed. R6 — no new cross-org query. R7 — no new auth code.

## Specialist input used
- database-optimizer #1 (split `points_settings_points_check`, relax kudos and budget checks, `lock_timeout`,
  schema-check updates): **adopted**.
- database-optimizer #2 / api-platform-engineer Risk 1 option 3 (keep the physical column, comment it, rename only TS/
  JSON): **adopted** — a column rename needs dual-write or a trigger for a label change.
- api-platform-engineer #1/#2 (add `manager_weekly_budget` + backfill + sync): **rejected** for this ticket (same
  reason; can be a later ticket if Ming wants the physical rename).
- database-optimizer #3 Option A (earn-month prefilter + `created_at` range, no new index): **adopted**; Option B
  (new index, non-concurrent build): **rejected**, follow-up only if EXPLAIN shows heap fetches dominating.
- database-optimizer #3 (shared week helper in `src/lib/points/week.ts`, boundary + straddle tests): **adopted**.
- database-optimizer #4 (pair window = week via `created_at`, keep `kudos_org_pair_created_idx`, not `kudos.week`):
  **adopted**.
- api-platform-engineer #1 (tolerant PUT: exactly one of new/legacy key), #5 (limits `weeklyBudget` + `monthlyBudget`
  alias; client accepts both), GET alias in admin settings: **adopted**.
- api-platform-engineer #3 (`SETTINGS_INT_MAX`, remove the three MAX constants, same constant in the form): **adopted**.
- api-platform-engineer #6 (`grant_limit.limit: "weekly"`, clients accept both): **adopted**.
- api-platform-engineer #7 ripple list and `history.ts` strip: **adopted**; plus one item neither consult listed:
  `readPublicSettings` in `points-member-api.ts:95-96` caps sends at 50 and pair at 10, so the member Cookie rules page
  would fail on the new large values; it is relaxed here.
- Both: `sum()` overflow → handled with `least(…, 2147483647)::int` (node-pg returns `bigint` as a string, so not
  `::bigint`).

## Assumptions
**Open decisions for Ming (confirm at plan approval; the plan is written for the recommended default):**
1. *Physical column:* **keep `manager_monthly_budget`**, add a column comment, rename only in TS/JSON
   (`managerWeeklyBudget`). Alternative: expand (new column + backfill + sync trigger) now and drop in a contract
   ticket — adds a trigger migration, a second schema-check block and dual-column tests (~+150 lines).
2. *Defaults:* **keep the same numbers, now per week** (pair 2/week, Manager budget 300/week; sends 3/week unchanged),
   so no default change in the DB, `POINTS_DEFAULTS` or schema-check. Effect: existing and new orgs get looser limits
   (300/week ≈ 1,200/month; pair 2/week ≈ 8/month). Alternative: 75/week for the budget — adds `alter column
   manager_monthly_budget set default 75`, `POINTS_DEFAULTS` 75, schema-check default 75; stored rows still unchanged
   (ticket out of scope).
3. *Wire names:* **rename** to `managerWeeklyBudget` / `weeklyBudget` with a **tolerant PUT** (legacy
   `managerMonthlyBudget` accepted, exactly one key) and **deprecated aliases** in the admin settings GET/PUT body and
   the limits GET, removed by a follow-up contract ticket. Alternative: keep the old JSON names and document them as
   legacy (smaller diff, but names that lie).
4. *Refusal code:* **`grant_limit.limit = "weekly"`**, clients read `"weekly"` and `"monthly"` alike. An old browser
   tab that gets `"weekly"` shows the generic `grant_limit` message (cosmetic). Alternative: keep `"monthly"`.
5. *Lower bounds:* **kept** — sends ≥ 0, pair ≥ 1, both caps ≥ 1, budget ≥ 0 (0 = Managers cannot grant).
6. *Out of scope ranges:* rule points and `kudosPoints` stay 1–1000, music prices 0–1000.

**Non-blocking assumptions:**
- Release week: the week of the release counts grants and approvals already made that week (no reset); a Manager who
  spent the whole monthly budget earlier in the month is not blocked by older weeks.
- During a rolling deploy an old instance still counts per month for a few seconds; accepted.
- Rolling back to the previous image after an Admin saved values above the old maximums: DB writes keep working; the
  previous image's member Cookie rules reader (`readPublicSettings`, max 50/10) would fail to show the page until the
  values are lowered — read-only, noted in the PR.
- Audit rows written after release use the key `managerWeeklyBudget` in `meta.changed`; older rows keep
  `managerMonthlyBudget`. No UI maps these keys (grep found none).
- The ticket's "§8 Configurations → Points" refers to the Configurations → Cookies text of PTS-02 (spec §8 is
  Non-functional and has no points rule); the implementer records this in impl-log.
- Follow-ups (not in this ticket): contract ticket removing the legacy PUT key and the two aliases (and, if chosen,
  renaming the column); optional `points_ledger (org_id, actor, created_at)` index if EXPLAIN shows it is needed.
- Hotspots: open tickets BUG-032 (music lounge modal) and BUG-034 (layout editor palette) are IN_PROGRESS; neither is
  expected to touch the files above (music copy lives outside `src/ui/copy/points.ts`). No open ticket adds a migration
  after `20261213150000`, so the timestamp `20261216100000` is free; if another migration lands first, keep ours later
  than it.

## Blocking questions
None (the open decisions above have recommended defaults and are confirmed at the plan-approval gate).

## Split proposal
Estimated diff ≈ 550–650 changed lines, of which roughly half is test fixtures, mechanical key renames and spec text;
production logic is ≈ 250 lines. Above the ~400 guide, but splitting would leave the code half-renamed (TypeScript
forces every `managerMonthlyBudget` reference to change together), so this plan covers the whole ticket as **one
slice**. If Ming prefers smaller PRs, the clean cut is:
- Slice A (this ticket): week windows, relaxed ranges (validator, form, readers, migration, schema-check), copy and
  spec — keeping the JSON names `managerMonthlyBudget` / `monthlyBudget` and `limit: "monthly"` (decisions 3 and 4 =
  alternative). ≈ 350 lines.
- Slice B (follow-up ticket): wire rename with tolerant PUT, aliases and `"weekly"` code.
