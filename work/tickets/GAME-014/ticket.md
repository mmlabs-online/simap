# GAME-014: Character options API

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | GAME-013 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-04T03:02:49Z |
| PR | — |

Track: GAME (D136). Branch `ticket/GAME-014` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Members read their org's options; Admins add, rename, reorder, hide and show them.

## Scope reference
Spec VIS-06 (D130, D137 OQ-96), R6, R7.

## Scope
- Read endpoint for any member; Admin write endpoints.
- Colour input free `#rrggbb`; tones derived.
- Name ≤ 40 chars, unique per list (case- and space-insensitive).
- Hiding the last visible option → 409 `last_option`.
- Every change audited; org from the token only.

## Out of scope
- UI (GAME-015).

## Acceptance criteria
- [ ] Non-Admin writes are refused by the auth wrapper (403) before any side effect.
- [ ] Validation refusals are 409/422.
- [ ] Another org's option id is never readable or writable.
- [ ] Audit rows are written for each change.

## Technical notes
- Files: `src/app/api/character-options/**`, `src/server/character-options/`, `src/lib/validate/`.
- Risks / open questions: —

## Test plan
- Unit: validators, tone derivation.
- Manual: API calls as Admin and User; DB tests for org scope.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).
