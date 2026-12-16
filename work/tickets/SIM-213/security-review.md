# Security review — SIM-213

## Attempt 1
(security-ai-generated-code-auditor, 2026-12-16, commit 62c73d40; the agent reviewed the working-tree versions of the plan's files, identical to the commit at that time)

**Verdict: no blockers, one should-fix.** The org scoping, auth, the public settings reader and the migration are correct. One thing this change introduced: a single large Admin grant can now overflow the points-balance and ranking queries and turn those reads into 500s.

### Findings

🟡 **1. Lifting the caps lets one grant overflow the balance and ranking queries (CWE-190, a regression from this change)**
- Where: `src/server/points/balance.ts:27-29` (`coalesce(sum(amount), 0)::int` for spend, earned all time and earned this month); `src/server/points/ranking.ts:23` (`sum(amount)::int as earned`).
- Cause: `adminGrantCap` can now be up to 2147483647 (`src/lib/validate/points.ts:111`, `src/lib/points/limits.ts:25`). A Manager can do the same if an Admin raises the Manager cap and budget.
- Risk: one grant of 2147483647 plus any other earned row for that member pushes the sum past `integer`; Postgres fails with 22003. That member's balance read returns 500 (cannot buy or pay); `RANKING_SQL` sums across the whole org, so the ranking returns 500 for every member of the org for that month. Not self-healing; only an Admin reversal clears it. Plausible trigger: an Admin typing a huge number to mean "unlimited".
- No data leak: `withAuth` returns a generic 500 and logs only the SQLSTATE (`src/server/http/with-auth.ts:115-118`). DoS / integrity, not a leak.
- Fix, pick one: (a) overflow-safe sums (`::bigint` + safe-integer parse in JS, or clamp like `usedInWeek` at `src/server/points/grants.ts:37`) with a DB test (grant 2147483647 + 1 check-in, balance and ranking still work); (b) a sane upper bound on the per-grant caps (e.g. 1,000,000) — cuts against D208, Ming decides. (a) is in scope as a fix to the regression and keeps D208.

🟢 **2. Org scoping (R6) is fine.** `usedInWeek` (`grants.ts:32-43`) goes through `orgQuery` with `org_id` from the token and `actor = ctx.sub`; mission approval budget (`missions.ts:578-581`) uses the same helper under `lockGrantor` (541); kudos `countPair` unchanged except the window; no cross-org query; tier from the verified token; admin settings GET/PUT keep `{ tier: "admin" }` (`src/app/api/admin/points/settings/route.ts:23,44`); no 401/403 after a side effect (R7).

🟢 **3. Manager/Admin limits don't reach members.** `toPublicSettings` (`src/lib/points/history.ts:67-76`) strips `managerGrantCap`, `managerWeeklyBudget`, `adminGrantCap`; `/api/points/settings` uses only it; `withLegacyBudgetKey` only in the Admin route; the alias is never a `PointsSettings` field; `/api/points/limits` stays Manager+.

🟢 **4. Validating the unbounded settings works.** `inRange` (`validate/points.ts:58-59,111`) requires `Number.isInteger` and checks `LIMIT_MIN`..2147483647; 1e308, fractions, negatives, 2147483648 → 422 before the DB; cross-field rules kept (112-113); legacy-key handling safe (both/neither → 400; `__proto__` fails `hasExactKeys`; output rebuilt from the `POINTS_SETTINGS_COLUMNS` whitelist); weekly sum clamped (`grants.ts:37`).

🟢 **5. The migration is sound** (`db/migrations/20261216100000_points_limits_weekly.sql`): only loosens checks, no column added/renamed/dropped; rule-point terms kept minus the caps, caps move to `points_settings_caps_check >= 1`; kudos and budget checks keep lower bounds; `set local lock_timeout = '5s'`; previous image keeps working.

### Notes (no change needed)
- Clock skew at the week boundary (app clock vs DB `created_at`): already true of the monthly window.
- Very large kudos settings: kudos still pays at most 1000 per send; volume/rate only.
- Rollback after values above the old maximums breaks the old member Cookie rules reader (already in the plan for the PR text).

### Follow-ups (out of scope)
- If (b) is chosen, Ming records the cap bound as an amendment to D208.
- Harden the sums in `balance.ts` and `ranking.ts` anyway.
