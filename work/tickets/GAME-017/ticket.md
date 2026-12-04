# GAME-017: Wardrobe items model and API

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P3 |
| Size | M |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | GAME-013, GAME-016 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-04T10:55:56Z |
| PR | — |

Track: GAME (D136). Branch `ticket/GAME-017` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Store each org's wardrobe items and let Admins rename, reorder, hide and show them.

## Scope reference
Spec VIS-06 items (D131, D137 OQ-97), R2, R6, R7.

## Scope
- Expand-only migration: org items table (slot top/outfit/headwear/face, builtin key or uploaded art, hair mode, recolourable flag, hidden, sort); seed of the starter set, visible.
- Read endpoint for members; Admin write endpoints; audit.
- Top/outfit recolour with the member's shirt/pants colours; headwear and face not recolourable.

## Out of scope
- Uploads (GAME-022).
- Member picker (GAME-018).

## Acceptance criteria
- [ ] Migration is forward-only; every org is seeded.
- [ ] Non-Admin writes refused by the auth wrapper; domain refusals 409/422.
- [ ] Another org's items are never visible.
- [ ] `pnpm test:db` covers seed, hide and scope.

## Technical notes
- Files: `db/migrations/`, `src/app/api/wardrobe-items/**`, `src/server/wardrobe/`.
- Risks / open questions: High path (migration).

## Test plan
- Unit: validators.
- Manual: API as Admin and User.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).
