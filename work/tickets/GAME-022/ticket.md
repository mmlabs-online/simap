# GAME-022: Wardrobe upload API

| Field | Value |
|---|---|
| State | BLOCKED |
| Priority | P3 |
| Size | M |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | GAME-021 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | |
| PR | — |

Track: GAME (D142; since D144 runs on `main`). Branch `ticket/GAME-022` from `origin/main`; PR into `main`.

## Goal
Admins upload an item sheet that is checked, stored in Drive and audited.

## Scope reference
Spec VIS-07 (D45, D137), R6, R7; SIM-036.5 storage pattern.

## Scope
- PNG only (APNG refused), exact template size, ≤ 64 KB; header checked before any DB or Drive call.
- Server-side decode + shared validator; 422 `missing_frame`, `no_index_colours`, `licence_not_confirmed`.
- Migration for licence confirmation fields (who, when) if needed.
- Drive storage, ETag, `private, no-cache`; replace sheet; audit.

## Out of scope
- UI (GAME-023).

## Acceptance criteria
- [ ] Refusals are 422 and happen before any side effect.
- [ ] Only Admins upload; items stay in their org.
- [ ] Licence confirmation is stored and audited.
- [ ] Replacing a sheet bumps the version and cleans the old file.

## Technical notes
- Files: `src/app/api/wardrobe-items/[id]/sheet/**`, `src/server/wardrobe/`, `src/server/sprites/decode.ts`, `db/migrations/`.
- Risks / open questions: High path if a migration is needed; PNG decode on the server.

## Test plan
- Unit: decode + validator on fixtures.
- Manual: upload valid and invalid sheets.

## Notes / answers from Ming
Waiting for Ming: plan approval (High tier)

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D134–D143).
2026-12-04 — Claude Code — note added from GAME-017: it created `image_drive_file_id`, `image_version` and `wardrobe_items_source_check` (exactly one of `builtin_key`, `image_drive_file_id`); create under `inTx` (`src/server/character-options/edit.ts`) with the per-slot cap `WARDROBE_LIMITS.perSlot`; audit entity `wardrobe_item`.

### 2026-12-05 — claude — BLOCKED
- Agent calls: 3 (database-optimizer×1 49k; api-platform-engineer×1 50k; planner×1).
- Done: consults saved; plan.md Status READY. Default split: GAME-022 = decoder + query validator + sheet checks + `POST /api/wardrobe-items` (create, licence audit) + `GET [id]/sheet` (AC1–3); replace `PUT [id]/sheet` (AC4) → new ticket GAME-022.1 (design in plan). Licence default: audit row only, no migration (no High path); columns alternative specified.
- In progress / next: Ming approves the plan (defaults or changes). After approval: create GAME-022.1 (unless Ming wants one PR), then implement.
- Gotchas: no new dependency (zlib decoder hardened against bombs); cap code 409 `option_limit`; `ApiErrorBody` gains optional `cells`.
