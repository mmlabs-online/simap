# GAME-019: Characters page: Items section

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | GAME-015, GAME-017 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-04T15:58:53Z |
| PR | — |

Track: GAME (D136). Branch `ticket/GAME-019` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Admins manage wardrobe items on the Characters page.

## Scope reference
Spec VIS-06 items.

## Scope
- Items section: list by slot, rename, reorder, hide/show, preview.

## Out of scope
- Upload (GAME-023).

## Acceptance criteria
- [ ] Only Admins see the section.
- [ ] Changes persist and preview correctly.
- [ ] Plain UI kit.

## Technical notes
- Files: `src/ui/characters/`, `src/ui/copy/characters.ts`.
- Risks / open questions: —

## Test plan
- Unit: view tests.
- Manual: manage items as Admin.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).
