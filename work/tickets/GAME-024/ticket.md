# GAME-024: Draw uploaded wardrobe items on maps and in the member picker

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, architecture |
| Gate | none |
| Depends on | GAME-023.2 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-05 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/301 |

Track: GAME (runs on `main`, D144). Branch `ticket/GAME-024` from `origin/main`; PR into `main`.

## Goal
A member who wears an uploaded item is drawn with it on room maps, in chat/presence heads and in the member look picker.

## Scope reference
Spec VIS-06/VIS-07 (D137). Gap found while planning GAME-023 (no ticket renders uploaded sheets for members; GAME-018 plan:351). Approved as a follow-up by Ming (2026-12-05, batch 2026-12-05-1).

## Scope
- Load uploaded sheets (`GET /api/wardrobe-items/[id]/sheet`, bearer, ETag) for items worn on a map / offered in the picker; build frames with the GAME-023.1 sheet-to-frames helper; draw them through the existing character renderer.
- Cache by item id and version; fall back to the base layer while loading or on error.

## Out of scope
- Upload UI (GAME-023/023.1).

## Acceptance criteria
- [ ] Room maps draw worn uploaded items.
- [ ] The member look picker shows and previews uploaded items.
- [ ] Missing or failed sheets fall back to the base look without errors.

## Technical notes
- Risks / open questions: number of sheet fetches per map load; caching; `image_version` is not in the item DTO yet.

## Test plan
- Unit: frame building, cache, fallback.
- Manual: wear an uploaded item and open a room map.

## Notes / answers from Ming
Plan approved (2026-12-06, batch 2026-12-06-1); open questions answered "theo mặc định" (all defaults).
Merge approved (2026-12-06, batch 2026-12-06-1).

## Handoff
2026-12-05 — claude — BACKLOG; created from the GAME-023 plan gap (batch 2026-12-05-1).

### 2026-12-06 — claude — DONE
- Agent calls: 5, tokens ~520k (software-architect×1 consult earlier, planner×1 opus 149k, implementer×1 opus 102k, reviewer×1 opus 71k, security-auditor×1 opus 48k)
- Done: uploaded wardrobe items drawn on maps, check-in heads and the member picker, plus the server `imageVersion` in DTOs (org-scoped); PASS on attempt 1; security review found no blockers; PR #301.
- In progress / next: auto-merge (Merge approved, batch 2026-12-06-1).
- Gotchas: `character.ts` keeps type-only imports (inlined regex) for the plain-Node contact-sheet script; `test:db` locally needs a superuser role (`disable.db.test.ts:411`).
