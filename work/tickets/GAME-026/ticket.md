# GAME-026: Sittable `chair.public` catalog item and sofa sit spots

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | db, ui, architecture |
| Gate | plan-approval |
| Depends on | GAME-025 |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-07 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/333 |

Track: GAME (runs on `main`, D144). Branch `ticket/GAME-026` from `origin/main`; PR into `main`.

## Goal
Admins can place a public chair anywhere in a room, and members can sit on it and on sofas; the chair is never a seat and never owned.

## Scope reference
Spec LAY-03 seed list, LAY-07 *Sittable items*, §4 MapItem note; OQ-124 (D152). R2 expand-only migration. Decision D152.

## Scope
- New library key `chair.public` (n/e/s/w), fixture group "seating" added to the fixture groups, 1×1, directional, fixed size, one sit spot on its tile; art falls back to `chair.office` frames until it has its own.
- Sofa gets sit spots (GAME-025 metadata).
- Expand-only migration: new `map_items_seed` body plus a backfill insert of the `chair.public` catalog row for existing orgs (template: `20261206120000_map_items_more_floors.sql`).
- Layout editor palette shows it like any fixture; validator accepts it; it is never offered as a seat-set chair.

## Out of scope
- Server occupancy (GAME-033).
- Dedicated chair art beyond the fallback.

## Acceptance criteria
- [ ] A new org and every existing org have a `chair.public` catalog row after migrate; the previous image keeps working with the row present.
- [ ] The editor can place, rotate and remove `chair.public`; the saved layout validates and it blocks walking except as a sit spot.
- [ ] `chair.public` never appears in seat-set chair choices and never becomes a seat.
- [ ] The map draws it (fallback art) in all 4 rotations.
- [ ] `pnpm migrate:smoke` and `pnpm schema:check` pass.

## Technical notes
- Files: `db/migrations/<ts>_map_items_chair_public.sql`, `src/lib/map-items/library.ts`, `src/lib/sprites/registry.ts`, `keys.json`, validator tests, `pnpm sprites:pack` output if art changes.
- Risks: High path (migration) → plan approval; the key is permanent once released.

## Test plan
- Unit: library/validator tests for the new key.
- DB: `pnpm test:db` seed/backfill test.
- Manual: place a chair in the editor, view it on /checkin.

## Notes / answers from Ming
- Plan approved (2026-12-07, batch 2026-12-07-2). Ming: "duyệt hết; cho merge GAME-025, 027, 028; câu hỏi theo mặc định" (batch questions 1–14 at their defaults).
- High tier (migration): Ming merges.
—

## Handoff

### 2026-12-07 — claude — DONE (High: Ming merges)
- Agent calls: 6 (PLAN: database-optimizer×1 29k, frontend-developer×1 38k, planner×1 156k; build: implementer×1 92k, reviewer×1 ~80k, security-ai-generated-code-auditor×1 51k).
- Done: implemented attempt 1 (5b528309); reviewer PASS (incl. migrate, schema:check, migrate:smoke, test:db on a throwaway DB); security PASS; PR https://github.com/mmlabs-online/simap/pull/333 (High: Ming merges).
- Next: Ming merges; after merge check an existing org lists "chair public" (group "seating") and a placed chair shows the office-chair art on /checkin in all 4 rotations.
- Notes: SIM-140.3 (another session) also adds a map_items migration and touches map-items tests/schema-check — whichever merges second rebases. Follow-ups: dedicated chair art (then drop `artOf`); a test pinning that catalog `group_name` is never read for kind or seat eligibility.

### 2026-12-07 — claude — DONE (attempt 2, High: Ming merges)
- Agent calls: +2 (implementer×1 23k, reviewer×1 resumed ~40k).
- Why: SIM-140.3 (#334) merged first with `20261207120000_map_items_custom.sql`, the same version as this ticket's migration; `db/migrator.js:49` rejects duplicate versions. Merged main (no conflicts) and renamed ours to `20261207150000_map_items_chair_public.sql` (body unchanged).
- Reviewer attempt 2 PASS: migrate applies custom then chair_public; schema:check, migrate:smoke, test:db (708) and the Checks green; SIM-140.3's new columns and checks accept our library rows.
- Next: Ming merges https://github.com/mmlabs-online/simap/pull/333.

### 2026-12-07 — claude — MERGED
- #333 merged by Ming (98d90e84, 12:32 UTC). Checks on main green (format, typecheck + check:layers 1620 files, 6636 tests, build).
- Next (Ming, after deploy): the post-merge checks listed in the PR (migration in the deploy log, "chair public" in an existing org's "seating" group, chair art in 4 rotations on /checkin).
