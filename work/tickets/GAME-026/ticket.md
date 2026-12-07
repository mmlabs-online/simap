# GAME-026: Sittable `chair.public` catalog item and sofa sit spots

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P1 |
| Size | M |
| Areas | db, ui, architecture |
| Gate | plan-approval |
| Depends on | GAME-025 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-07 |
| Claimed by | claude@2026-12-07T08:08Z |
| PR | — |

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
