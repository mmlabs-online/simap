# GAME-014: Character options API

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | GAME-013 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/283 |

Track: GAME (D142). Branch `ticket/GAME-014` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Members read their org's options; Admins add, rename, reorder, hide and show them.

## Scope reference
Spec VIS-06 (D136, D143 OQ-97), R6, R7.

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
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D134–D143).

### 2026-12-04 — claude — DONE
- Agent calls: 5 (api-platform-engineer×1 ~71k, planner×1 ~120k, implementer×1 ~78k, reviewer×1 ~81k, security-ai-generated-code-auditor×1 ~47k).
- Done: 6 routes (GET user, 5 admin writes), org-scoped server module with marker-row lock, colourTones (rampFor), validators, 5 error codes; GAME-018 note; PASS on attempt 1, security no blockers; PR #283 into feature/change-game-ui.
- In progress / next: GAME-015 (Characters page) uses these endpoints and must import colourTones; consider seeding on GET.
- Gotchas: test:db role must be superuser; local container still has a simap_ci role owning a throwaway DB (container only).
