# SIM-104: Seat set model and default "Standard" set per org

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | architecture, db, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/229 |

## Goal
Store seat sets as org data and point every existing seat at a seeded "Standard" set, with no visible change, so later tickets can add desk-only and chair-only seats.

## Scope reference
`docs/spec-v1.md` LAY-07 phase 2 *Several sets per org*, *A set*; §4 SeatSet row; D107 (1), (2); R2, R6.

## Scope
- Expand-only migration: `seat_sets` table (org_id, id, name, mode, desk_key, chair_key, hidden, is_default, timestamps) with composite FKs `(org_id, desk_key)` / `(org_id, chair_key)` to `map_items`, and a mode/keys check.
- Nullable `seats.seat_set_id` (FK `(org_id, seat_set_id)`); seed "Standard" per existing org and set it on every seat; new orgs get Standard where map items are seeded.
- Server read helper for an org's sets (org-scoped).

## Out of scope
- Seat sets API or UI (SIM-106, SIM-107).
- Any change to layout drawing or the editor (SIM-105, SIM-108).

## Acceptance criteria
- [ ] Migration applies forward-only on a DB with existing orgs and seats; `pnpm schema:check` passes.
- [ ] Every org has exactly one default set named "Standard" with mode desk + chair, `desk.single`, `chair.office`.
- [ ] Every existing seat references its org's Standard set; a seat can never reference another org's set (FK).
- [ ] A set row with mode desk only and no desk, or chair only and no chair, is refused by the DB check.
- [ ] A new org seeded after the migration gets its Standard set.
- [ ] The previous image keeps working against the migrated schema (expand only).

## Technical notes
- Files: `db/migrations/<ts>_seat_sets.sql`, `src/server/map-items/**` (seeding), new `src/server/seat-sets/**`. High path (migration).
- Risks / open questions: none open (OQ-79 to OQ-88 answered, D107).

## Test plan
- DB: `pnpm test:db` cases for seed, FK scoping and the check constraint.
- Manual: check a Standard room is unchanged.

## Notes / answers from Ming
- 2026-12-02: Ming accepted every default of OQ-79 to OQ-88 ("đồng ý tất cả"), D107.
- 2026-12-03 Ming: "Duyệt plan SIM-104, chạy tiếp" — Plan approved (plan.md: separate `seat_sets_seed` + members trigger, before-insert trigger on `seats`, modes `desk_chair`/`desk`/`chair`, follow-ups to SIM-106 and a later NOT NULL migration).

## Handoff

### 2026-12-03 — claude — BLOCKED
- Agent calls: 3, ~191k tokens (software-architect×1 consult default 52k, database-optimizer×1 consult default 44k, planner×1 default 95k)
- Done: board sync (SIM-102.3 MERGED via #227); consult notes; plan.md READY (migration `20261203120000_seat_sets.sql`, read helper, tests, schema-check).
- In progress / next: Ming approves the plan (M-129), then implement.
- Gotchas: the consults disagreed on seeding and on seats inserted later. The plan picks a separate `seat_sets_seed` with a `members` trigger (`map_items_seed` is not redefined) and a before-insert trigger on `seats` that fills a null `seat_set_id`. No Docker here: the local Postgres 16 is started with `service postgresql start`, `DATABASE_URL=postgres://simap:simap@127.0.0.1:5432/simap` (inline only).

### 2026-12-03 — claude — DONE
- Agent calls: 3 this run, ~153k tokens (implementer×1 default 53k, reviewer×1 default 54k, security-ai-generated-code-auditor×1 default 47k; planning run: 3 calls, ~191k)
- Done: plan approved (M-129); migration, seed and default triggers, read helper, unit, DB and schema-check tests. Review PASS on attempt 1; security review has no 🔴. PR https://github.com/mmlabs-online/simap/pull/229.
- In progress / next: before deploy, Ming runs the read-only check for orgs missing `desk.single`/`chair.office` (in the PR); after deploy, the null `seat_set_id` count and a room-map look. SIM-105 and SIM-106 become runnable once this is MERGED.
- Gotchas: the before-insert trigger on `seats` fills a null `seat_set_id`; SIM-106 must lock down default-set deletion and un-defaulting, see security 🟡2.
