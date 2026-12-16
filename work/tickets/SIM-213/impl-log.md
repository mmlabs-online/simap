## Attempt 1 — 2026-12-16

### Files touched
Every file in plan.md's table, as planned: migration + README, `scripts/schema-check.mjs`, `src/lib/points/{week,kudos,settings,limits,history}.ts` (+ tests), `src/lib/validate/points.ts` (+ test), `src/lib/api/error.ts`, `src/server/points/{grants,missions}.ts`, admin settings route, `src/ui/points/*`, `src/ui/missions/*`, `src/ui/copy/{points,missions,api,cookie-rules}.ts`, DB tests (kudos, grants, missions-api, settings-write), `docs/spec-v1.md`. `src/server/points/kudos.ts` and `points.db.test.ts` needed no change.
Spec note: the "Configurations -> Cookies" text lives in PTS-02 (spec section 8 is Non-functional and has no points rule), so PTS-02 was amended there. Amended: section 4 PointsSettings row, PTS-02, PTS-03, PTS-05 (grant dialog), PTS-06, PTS-07, unit-test list, PTS-13 rule text, OQ-136, OQ-137 (appended "Amended 2026-12-16 (D209)"). Historic lines (D-log, OQ answers about the old rule) left as history.

### Tests added / changed
- `src/lib/points/week.test.ts` (new): Sun 23:59 / Mon 00:00 UTC+7 boundary, from/to instants, Dec 31 straddle (two earn months), mid-month week, invalid Date.
- `src/lib/points/kudos.test.ts`: pair window = the week. `settings.test.ts`: defaults within `LIMIT_MIN..SETTINGS_INT_MAX`, `withLegacyBudgetKey`. `limits.test.ts`, `history.test.ts` (neither budget key public).
- `src/lib/validate/points.test.ts`: values above old maximums, lower bounds / fraction / 2147483648 -> points, rule points and prices keep 1001 refused, legacy key (one ok; both or neither -> body; all key-set shapes).
- `src/ui/points/points-state.test.ts`, `points-member-api.test.ts` (pair 50 / sends 200, legacy `monthlyBudget` and `"monthly"` read as weekly), `points-errors.test.ts`, `grant-form.test.ts`, `GrantPointsDialog.test.tsx`, `cookie-copy.test.ts`, `src/app/api/points/points-routes.test.ts` (limits body with alias, `limit: "weekly"`), `src/app/api/admin/points/admin-points-routes.test.ts` (alias on PUT response, legacy-key PUT saves weekly field, both keys -> 400).
- DB: `kudos.db.test.ts` (pair limit per week, Sun 23:59 refused / Mon 00:00 allowed, pair 50 enforced at 50), `grants.db.test.ts` (weekly budget, month-straddling week, aliases), `missions-api.db.test.ts` (last week not counted), `settings-write.db.test.ts` (large values round trip, audit key, legacy-key body).
- `scripts/schema-check.mjs` section 33: caps constraint in the name list, lower-bound refusals, accepted large values, 2147483648 refused (22003).

### Checks (actual output summary)
- format:check: exit 0, "All matched files use the correct format."
- typecheck: exit 0
- check:layers: "check-layers: 2293 files, no violations"
- test: "Test Files 902 passed | 1 skipped (903); Tests 9407 passed | 7 skipped (9414)"
- Local Postgres 16 (throwaway local role/db only): `pnpm migrate:smoke` "migrate smoke ok"; `pnpm migrate` applied 20261216100000_points_limits_weekly; `pnpm schema:check` "schema check ok"; `pnpm test:db` "Test Files 79 passed (79); Tests 1227 passed (1227)".
- EXPLAIN (local, near-empty tables, so plan shape only): the weekly sum uses `Index Scan using points_ledger_org_actor_month_idx` (earn-month/created_at as filter); the pair count uses `Bitmap Index Scan on kudos_org_from_created_idx` (on the empty table the planner picked the from-index, not `kudos_org_pair_created_idx`; unchanged query). Re-check on production-size data is optional.
- build: not run.

### Out-of-plan files
- `src/ui/copy/cookie-copy.test.ts`: asserted `refusals.monthly` and "Remaining this month" (copy renamed).
- `src/ui/copy/cookie-rules.test.ts`: asserted "send per month" (copy now "per week").
- `src/app/api/admin/points/admin-points-routes.test.ts`: existing test of the admin settings PUT; the response now carries the alias, so it was updated (and used for the legacy-key route tests).
- `src/ui/missions/missions-state.test.ts`, `src/ui/missions/DecideResult.test.tsx`: fixture strings "Over your monthly budget" -> weekly.
- `src/ui/points/cookie-rules-rows.test.ts`: also "send per month" assertions (plan listed only the key rename).

### Follow-ups (noticed, not done)
- Contract ticket: remove the legacy PUT key, the `managerMonthlyBudget` / `monthlyBudget` aliases and the client "monthly" readers; optionally rename the column.
- Release note for Admins: stored values now mean per week (Manager budget 300/month is now 300/week; pair limit 2 is now 2/week).
- Optional `points_ledger (org_id, actor, created_at)` index only if production EXPLAIN shows need.

### Scope self-check
- Could the diff be smaller? No: TypeScript forces every `managerMonthlyBudget` reference to change together; about half the diff is tests, fixtures and spec text.
- Diff size: see `git diff --shortstat` (about +600 / -270 tracked lines plus 3 new files). Not committed, as instructed.

## Attempt 2 (REWORK: security-review finding 1, overflow of points sums)

### Choice
Clamp in SQL (same approach as `usedInWeek`), not bigint + JS parse: the DTOs, `MemberBalance` and the ranking sort stay `number`, with no string parsing and no client change. `sum(integer)` is already `bigint` in Postgres, so it cannot overflow itself; only the `::int` cast raised 22003. D209 (no max on caps) is kept.

### Files touched
- `src/server/points/balance.ts`: the three sums use `greatest(least(coalesce(sum, 0), 2147483647), -2147483648)::int` (helper `clampInt`). Required because spend/earned reads raised 22003. Lower clamp covers a hugely negative spend.
- `src/server/points/ranking.ts`: `least(sum(amount), 2147483647)::int as earned` (the `having sum(amount) > 0` stays bigint, so only positives are ranked). Required because the ranking read raised 22003 for the whole org.
- `src/server/points/ranking.db.test.ts`: new test (below).
- Grep of `src/` for other `sum(` over `points_ledger`: only `grants.ts` (already clamped); the other `sum(` hits are `size_bytes` (bigint/text).

### Tests added
- `ranking.db.test.ts > a 2147483647 grant plus another earned row: balance and ranking reads still succeed (clamped)`. Written first and run before the fix: FAILED with `error: integer out of range` in `readMemberBalance`. After the fix it passes (balance 2147483647, ranking lists A with 2147483647 then B).

### Check results (local Postgres 16, throwaway database, dropped and cluster stopped afterwards)
- `pnpm test:db src/server/points/*.db.test.ts`: Test Files 12 passed (12), Tests 194 passed (194)
- `pnpm format:check`: All matched files use the correct format.
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: 2293 files, no violations
- `pnpm test`: Test Files 902 passed | 1 skipped (903); Tests 9407 passed | 7 skipped (9414)

### Out-of-plan files
None beyond the three above (all under the ticket's points area).

### Follow-ups
- A displayed clamped value (2147483647) is not the true sum; acceptable as an edge case, noted only.

### Scope self-check
Only finding 1 fixed; about 6 lines of source plus one test. Not committed.
