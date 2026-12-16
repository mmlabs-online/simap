## Attempt 1 — 2026-12-16
Verdict: PASS

Reviewed commit 62c73d40 only (`git show 62c73d40`); the branch also carries other tickets' commits.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 2293 files, no violations"
- `pnpm test` — exit 0, "Test Files 902 passed | 1 skipped (903); Tests 9407 passed | 7 skipped (9414)" (matches impl-log)
- `pnpm build` — exit 0 (impl-log had not run it)
- DB, throwaway local Postgres 16 database/role `sim213_review` (dropped afterwards, cluster stopped):
  - `pnpm migrate:smoke` — "migrate smoke ok"
  - `pnpm migrate` — applied all migrations incl. `20261216100000_points_limits_weekly (2 ms)`
  - `pnpm schema:check` — "schema check ok"; section 33 shows "pair limit 0 / weekly budget -1 / manager budget -1 /
    manager cap 0 / admin cap 0 refused", "kudos_pair_limit 50 accepted", "kudos_weekly_budget 200 accepted", rule
    points and music prices 1001 still refused
  - `pnpm test:db` on kudos, grants, missions-api, settings-write and points `.db.test.ts` — "Test Files 5 passed (5);
    Tests 81 passed (81)"

### Acceptance criteria
- [x] Pair limit per UTC+7 ISO week, both directions, boundary Sun 23:59 / Mon 00:00 — evidence:
  `src/lib/points/kudos.ts` `kudosWindowsUtc7` now uses `weekWindowUtc7` (pairFrom/pairTo = week);
  `src/lib/points/week.test.ts` "Sunday 23:59 UTC+7 is in the week of 2026-12-07; Monday 00:00 UTC+7 starts 2026-12-14";
  `src/server/points/kudos.db.test.ts:213` (refused at `2026-12-13T16:59:00Z`, allowed at `17:00:00Z`) and `:235`
  (pair 50 enforced) — pass.
- [x] Manager budget per UTC+7 ISO week (grants + mission approvals, reversals do not refund), "this week" copy, Admin
  unaffected — evidence: `src/server/points/grants.ts` `usedInWeek` (created_at range + earn-month prefilter; the
  ledger trigger derives `earn_month` from `created_at` for grant/mission rows, so the prefilter is exact);
  `missions.ts:580` uses it; `grants.db.test.ts:173` and `:265` (month-straddling week), `missions-api.db.test.ts`
  budget test — pass; copy in `src/ui/copy/points.ts` ("Remaining this week", "Over your weekly budget"), asserted in
  `grant-form.test.ts`, `points-errors.test.ts`, `GrantPointsDialog.test.tsx` — pass.
- [x] Settings accept values above old maximums; negative, fractional, > integer still 422; cross-field rules hold —
  evidence: `src/lib/validate/points.ts` loop over `LIMIT_KEYS` with `LIMIT_MIN`..`SETTINGS_INT_MAX`;
  `validate/points.test.ts`, `points-state.test.ts` (form), `settings-write.db.test.ts:135` (round trip), schema:check
  rows above — pass. `readPublicSettings` relaxed so the member Cookie rules page reads large values.
- [x] Migration forward-only, previous image keeps working, schema:check passes — evidence: migration only drops and
  re-adds looser checks plus a new `points_settings_caps_check` and a column comment; no column added, renamed or
  dropped; previous image's validator is stricter than the new checks; README bullet added; migrate/smoke/schema:check
  green. Timestamp `20261216100000` is later than every migration on `origin/main` (latest `20261214090100`).
- [x] Spec amended (D208); all checks pass; unit + DB tests per limit — evidence: `docs/spec-v1.md` §4 PointsSettings
  row, PTS-02, PTS-03, PTS-05, PTS-06, PTS-07, unit-test list, PTS-13 text, OQ-136/OQ-137 "Amended 2026-12-16 (D208)";
  D208 present in `work/decisions.md:212`. §8 has no points rule; impl-log records that the Configurations text lives
  in PTS-02 (as the plan said).
- [x] (AC6, contract) legacy `managerMonthlyBudget` PUT accepted, both/neither 400, aliases on GET — evidence:
  validator normalisation, `withLegacyBudgetKey` in `src/app/api/admin/points/settings/route.ts`, `monthlyBudget`
  alias in `readGrantLimits`; `validate/points.test.ts`, `settings.test.ts`, `points-routes.test.ts`,
  `admin-points-routes.test.ts` — pass.

Ming verification after merge (from plan.md, not verified here):
- After deploy, open Configurations → Cookies in production, confirm the "Manager weekly budget" label and that saving
  an existing org's settings succeeds (proves the migration ran on the hosted DB).
- Release note to org Admins: stored values now mean per week (Manager budget 300/month is now 300/week; pair limit 2
  is now 2/week).

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: new `src/lib/points/week.ts` is pure lib; route imports lib only; `check:layers` clean.
- R2: expand-only migration, header + README rollback note; no applied migration edited.
- R6: `usedInWeek` runs through `orgQuery` with `org_id = $1` and the token scope; no cross-org query added.
- R7: no new 401/403; admin settings route changes only shape the response after the existing `withAuth` wrapper.
- R4: out-of-plan files (`cookie-copy.test.ts`, `cookie-rules.test.ts`, `admin-points-routes.test.ts`,
  `missions-state.test.ts`, `DecideResult.test.tsx`, `cookie-rules-rows.test.ts`) are test/fixture updates forced by
  the planned copy and key renames, each justified in impl-log.

### Blockers from review agents
None.

### Nits (do not block)
- `src/ui/copy/points.ts` `errors.wholeAtLeast` hardcodes "2,147,483,647" instead of formatting `SETTINGS_INT_MAX`;
  fine while the ceiling cannot change.
- impl-log says "Not committed, as instructed" and "build: not run"; the work was committed as 62c73d40 and build is
  green in this review.

### Follow-ups (out of scope)
- Contract ticket: drop the legacy PUT key, the `managerMonthlyBudget` / `monthlyBudget` aliases and the client
  `"monthly"` readers; optionally rename the column (already in impl-log).
- Optional `points_ledger (org_id, actor, created_at)` index only if production EXPLAIN shows a need.
- Rollback caveat for the PR: after Admins save values above the old maximums, the previous image's member Cookie
  rules reader refuses them (read-only effect; noted in plan Assumptions).
