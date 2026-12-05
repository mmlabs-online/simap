# GAME-013: Character options model and seed

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | db, security |
| Gate | plan-approval |
| Depends on | GAME-007 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/282 |

Track: GAME (D142). Branch `ticket/GAME-013` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Store each org's colours and hair styles as options, seeded so nothing changes on any map.

## Scope reference
Spec VIS-06 (D136, D143 OQ-100), R2, R6.

## Scope
- Expand-only migration: org table(s) for colour options (skin, hair, shirt, pants and shoes) and hair styles; composite key with `org_id`; `hidden`, `sort`; seed function + trigger + backfill like `map_items_seed`.
- Seeded rows match today's ramps (skin 4, hair 6, shirt 7), built-in hair styles and a starter pants list; all visible.
- New nullable `members.pixel_look_v2` jsonb; `pixel_look` untouched.

## Out of scope
- API and UI (GAME-014, GAME-015).
- Items (GAME-017).

## Acceptance criteria
- [ ] Migration is forward-only and the previous image keeps working.
- [ ] Every existing and new org gets the seed.
- [ ] Index looks map to the seeded rows one-to-one.
- [ ] `pnpm schema:check` and `pnpm test:db` cover seed, hide and org scope.

## Technical notes
- Files: `db/migrations/`, `scripts/schema-check`, `*.db.test.ts`.
- Risks / open questions: High path (migration).

## Test plan
- Unit: mapping table from indices to seeded rows.
- Manual: migrate a dev DB with existing looks.

## Notes / answers from Ming
Plan approved 2026-12-04 (Ming: "duyệt plan GAME-013"; assumptions A1–A9 accepted as written).

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D134–D143).

### 2026-12-04 — claude — BLOCKED
- Agent calls: 2 (database-optimizer×1 ~39k, planner×1 ~99k)
- Done: db consult; plan READY (migration 20261204180000_character_options.sql, sorts after main 20261204120000 and feature 20261203150000; assumptions A1–A9).
- In progress / next: Ming approves the plan (write "Plan approved YYYY-MM-DD" under Notes), then /run GAME-013 resumes at IMPLEMENT.
- Gotchas: SIM-093.6 on main may touch schema-check.mjs / migrations README; re-check migration ordering before the track merges (A8).

### 2026-12-04 — claude — DONE
- Agent calls: 5 total (database-optimizer×1 ~39k, planner×1 ~99k, implementer×1 ~64k, reviewer×1 ~69k, security-ai-generated-code-auditor×1 ~44k).
- Done: plan approved by Ming; expand-only migration 20261204180000_character_options.sql + seed/trigger/backfill, pixel_look_v2, index-look mapping, drift/unit/db tests, schema-check stage 21; PASS on attempt 1, security no blockers; PR #282 into feature/change-game-ui.
- In progress / next: GAME-014 (API) must validate pixel_look_v2 refs per org and scope every query by org_id.
- Gotchas: host Postgres 16 (`pg_ctlcluster 16 main start`) works when docker is down; test role must be superuser for rooms/disable.db.test.ts; rename the migration at track merge if main gets a newer one (A8).
