# SIM-213: Cookie limits per week (pair limit, Manager budget) and no min/max on the limit settings

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | db, api, ui |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | M-207 |
| Attempts | 1 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/480 |

## Goal
Admins set cookie limits per week, like the existing "Sends per member per week", and can enter any value for these
limits instead of being held to fixed ranges.

## Scope reference
- Ming, 2026-12-16: "thay đổi config giới hạn Cookie thành theo tuần và remove giới hạn có thể config"; answers:
  both "Send limit per pair" and "Manager monthly budget" become weekly; "remove" = drop the min/max ranges, the
  settings stay configurable (D209).
- `docs/spec-v1.md` §4 PointsSettings (PTS-02, D162), PTS-03 (Manager grants, OQ-136, D167), PTS-07 (kudos pair
  limit, OQ-137), §8 Configurations → Points. This ticket amends them (spec update is part of the plan).
- Recorded in the UI bug batch of 2026-12-16; it is a scope change, not a bug, so it is a SIM ticket.

## Scope
- **Pair limit per week:** two members may exchange at most the pair limit of cookies, both directions together, per
  UTC+7 ISO week (Monday–Sunday), the same week as the per-member weekly budget (Kudos `week`). Was: per calendar
  month (UTC+7). 422 `kudos_pair_limit` unchanged.
- **Manager budget per week:** a Manager's grants plus mission approvals count per UTC+7 ISO week, not per earn month.
  Rename the setting "Manager monthly budget" → "Manager weekly budget" (label, hints, grant dialog summary
  "Remaining this week", error copy "Over your weekly budget"). Admin keeps no budget.
- **No min/max ranges** on the limit settings: Sends per member per week (was 0–50), Send limit per pair (was 1–10),
  Manager limit per grant (was 1–1000), Manager weekly budget (was 0–100000), Admin limit per grant (was 1–1000).
  Keep only: whole numbers, the existing lower bound (0 where 0 has a meaning, else 1), the Postgres `integer`
  ceiling, and the cross-field rules (Manager limit ≤ Admin limit, Manager limit ≤ Manager budget).
- Forward-only migrations (R2, expand then contract): relax the `points_settings` check constraints; if the column is
  renamed (`manager_monthly_budget` → `manager_weekly_budget`), expand now and drop the old column in a later
  contract ticket. Settings validator (`src/lib/validate/points.ts`), `src/lib/points/settings.ts` constants, the
  settings form and copy, the grant limits API and the "cookie rules" rows (`src/ui/points/cookie-rules-rows.ts`).

## Out of scope
- Points per rule and the music prices (keep their 1–1000 / 0–1000 ranges) unless Ming says otherwise.
- The monthly earned ranking and "Cookies earned this month" (they stay monthly).
- Changing the stored value of existing orgs' limits (see Notes for the default question).

## Acceptance criteria
- [ ] Pair limit counted per UTC+7 ISO week (both directions); a send in a new week is allowed again; boundary test at
  Sunday 23:59 / Monday 00:00 UTC+7.
- [ ] Manager budget counted per UTC+7 ISO week (grants + mission approvals; reversals do not refund); grant dialog and
  errors say "this week"; Admin unaffected.
- [ ] Settings accept values above the old maximums (e.g. pair limit 50, weekly sends 200, Admin cap 5000) via API and
  UI; negative, fractional and above-`integer` values are still 422; cross-field rules still hold.
- [ ] Migration is forward-only, keeps the previous image working, and `pnpm schema:check` passes.
- [ ] Spec §4, PTS-02/03/07, §8 and OQ-136/137 amended (D209); all checks pass, unit + DB tests for each limit.

## Technical notes
- Files: `db/migrations/*` (new), `src/lib/points/settings.ts`, `src/lib/validate/points.ts`,
  `src/server/points/grants.ts` (`earn_month` → week window), `src/server/points/missions.ts` (approvals against the
  budget), `src/server/points/kudos.ts` (`pairFrom`/`pairTo` window), `src/ui/points/PointsSettingsView.tsx`,
  `src/ui/copy/points.ts`, `src/ui/copy/cookie-rules.ts`, `src/ui/points/cookie-rules-rows.ts`, tests.
- Risks: the ledger has `earn_month` but no week column; counting a Manager's week needs a `created_at` range in UTC+7
  (check the index on `(org_id, actor, …)`; database-optimizer consult). Changing the period mid-week/month: decide
  how the current period counts at release (simplest: the week of the release counts grants already made this week).
- Gate: plan-approval (DB migration = High path).

## Test plan
- Unit: validator ranges and cross-field rules; week window helper (UTC+7 boundaries).
- DB (`pnpm test:db`): pair limit per week, Manager weekly budget with grants and mission approvals, migration.
- Manual: Configurations → Points shows the weekly labels and accepts large values; grant dialog summary.

## Notes / answers from Ming
2026-12-16 Ming (after review attempt 1 PASS): fix security-review finding 🟡1 now (overflow-safe sums in balance/ranking, keep D209 "no max") → REWORK attempt 2.
Plan approved (2026-12-16): Ming chose the defaults (column kept and relabelled, 2/pair/week and Manager 300/week, JSON rename with legacy alias, "weekly" wire code, lower bounds kept, other ranges unchanged, one PR).
Waiting for Ming: plan approval (High tier: DB migration). Open decisions with defaults in plan.md (column kept + relabel, defaults 2/300 per week, JSON rename with legacy alias, `grant_limit.limit` "weekly", lower bounds kept, other ranges unchanged; optional split into two PRs).
- 2026-12-16 (AskUserQuestion): weekly for "Send limit per pair" and "Manager monthly budget"; "remove" = drop the
  min/max ranges (settings stay configurable).
- Open (PM defaults, confirm at plan approval): (1) defaults stay the same numbers per week (pair 2/week, Manager
  budget 300/week) — or scale the Manager budget to ~75/week; (2) lower bounds kept (sends ≥ 0, pair ≥ 1, caps ≥ 1,
  budget ≥ 0); (3) points per rule and music prices keep their ranges.

## Handoff

### 2026-12-16 — claude — DONE
- Agent calls: database-optimizer×1, api-platform-engineer×1, planner×1, implementer×2, reviewer×2, security-ai-generated-code-auditor×2 (token counts per call not reported to the orchestrator).
- Done: Weekly pair limit and Manager budget, no max on limit settings, loosening migration, legacy-key tolerant API; attempt 2 clamps balance/ranking sums (Ming's call on security finding 🟡1). Plan approved by Ming (M-207). Batch PR https://github.com/mmlabs-online/simap/pull/480 (with BUG-032, BUG-033, BUG-034, SIM-213).
- In progress / next: Contract ticket for legacy key/aliases; release note that stored values now mean per week.
- Gotchas: D208 was taken on main (VIS-08 pets): renumbered to D209 when merging main. Force-push was refused, so main was merged into the branch instead of a rebase.
