# SIM-247.1: Drop lottery_settings.draw_interval_hours: contract migration (GAM-02, D222)

| Field | Value |
|---|---|
| State | DONE |
| Priority | P3 |
| Size | S |
| Areas | db |
| Gate | plan-approval |
| Depends on | SIM-247 |
| Needs Ming | SIM-247 image deployed and live (met: Ming "Step 1 live", 2026-12-17) |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | claude@2026-12-17T00:00Z |
| PR | https://github.com/mmlabs-online/simap/pull/541 |

## Goal
Contract step of GAM-02 *Migration* (D222, OQ-322, R2): `draw_interval_minutes` becomes not null with default 240;
`draw_interval_hours` and `lottery_settings_interval_check` are dropped.

## Scope reference
Spec GAM-02 *Migration*; OQ-322; D222; R2. Split from SIM-247 (`work/tickets/SIM-247/plan.md` › `## Split proposal`,
approved with the SIM-247 plan: two releases, column default 240).

## Scope
- Forward-only contract migration: backfill NULL minutes to 240, default 240, not null, drop `lottery_settings_interval_check`, drop `draw_interval_hours`.
- App reads select `draw_interval_minutes` directly (no `coalesce(…, 240)` on the column; no-row defaults stay).
- `db/migrations/README.md` entry; `scripts/schema-check.mjs` stage 14 and sections 45/48; `schema.db.test.ts` and lottery DB tests updated.

## Out of scope
- Any behaviour change. Renaming the Admin form's `intervalHours` field.

## Acceptance criteria
- [ ] After `pnpm migrate`, `draw_interval_minutes` is `integer not null default 240`; `draw_interval_hours` and `lottery_settings_interval_check` are gone.
- [ ] `pnpm migrate:smoke`, `pnpm schema:check` and `pnpm test:db` for lottery pass; a second `pnpm migrate` is up to date.
- [ ] `rg -n 'draw_interval_hours' src scripts` matches only the "column is gone" assertions and the stage-12/14 seeds.

## Test plan
- DB: schema tests for the dropped column/check, not-null minutes, and the backfill statement.

## Notes / answers from Ming
- 2026-12-17 Ming: "Duyệt plan SIM-247" (defaults: two releases; column default 240).
- 2026-12-17 Ming: "Step 1 live" — SIM-247 (#539) is deployed; no image that reads `draw_interval_hours` still runs.

- 2026-12-17 Ming: "Duyet plan SIM-247.1" — plan approved as written (incl. README marked High).

## Handoff

### 2026-12-17 — claude — BLOCKED
- Agent calls: 1 (planner×1 opus 104k; consults reused from SIM-247)
- Done: plan.md READY (migration 20261217200000_lottery_interval_contract.sql; schema-check stage 14 + sections 45/48; DB tests; drop coalesce in 3 reads).
- In progress / next: Ming approves the plan (M-249); then implement.
- Gotchas: never roll the app back below the SIM-247 image after this migration (42703). The missed schema-check 45 constraint-name line is in the plan.

### 2026-12-17 — claude — DONE
- Agent calls: 3 (implementer×1 55k; reviewer×1; security-ai-generated-code-auditor×1 43k)
- Done: migration + reads + schema-check + DB tests (3124dfeb); review PASS attempt 1 (review.md; also ran the live SIM-247 image's DB tests against the new schema: every app path passes); security review no blocking issues.
- In progress / next: PR https://github.com/mmlabs-online/simap/pull/541; Ming merges, deploys (migration runs), checks the interval in Admin/kiosk/My Portal.
- Gotchas: never roll the app back below the SIM-247 image (#539). Follow-up: README entry for the SIM-243 expand migration.
