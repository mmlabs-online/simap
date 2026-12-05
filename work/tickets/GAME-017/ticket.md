# GAME-017: Wardrobe items model and API

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | GAME-013, GAME-016 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/286 |

Track: GAME (D142). Branch `ticket/GAME-017` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Store each org's wardrobe items and let Admins rename, reorder, hide and show them.

## Scope reference
Spec VIS-06 items (D137, D143 OQ-98), R2, R6, R7.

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
Waiting for Ming: plan approval (High tier)

Plan approved 2026-12-04 by Ming ("duyệt plan GAME-017"), assumptions A1–A11 as written.

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D134–D143).

### 2026-12-04 — claude — BLOCKED
- Agent calls: 3 (database-optimizer×1 ~40k, api-platform-engineer×1 ~54k, planner×1; default models)
- Done: consults saved, plan READY (migration `20261204200000_wardrobe_items.sql`, marker column `wardrobe_seeded_at` on `character_option_catalogs`, 3 routes, assumptions A1–A11).
- In progress / next: Ming approves the plan (M-G3); then implement.
- Gotchas: the wardrobe seed must call `character_options_seed` first and never insert the marker itself; re-check the migration timestamp against main and the track branch.

### 2026-12-04 — claude — DONE
- Agent calls: 6 (database-optimizer×1 ~40k, api-platform-engineer×1 ~54k, planner×1 ~118k, implementer×1 ~90k, reviewer×1 ~72k, security-ai-generated-code-auditor×1 ~55k; default models)
- Done: PR https://github.com/mmlabs-online/simap/pull/286 into `feature/change-game-ui`. Plan approved by Ming; attempt 1 PASS; security PASS (notes only).
- In progress / next: Ming reviews and merges; GAME-018 can start after merge.
- Gotchas: `contact-sheet.test.ts` CLI test times out at 5 s on this container (pre-existing, also on base); migration timestamp must stay after main's newest at the track merge.
