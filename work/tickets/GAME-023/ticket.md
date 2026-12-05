# GAME-023: Admin wardrobe upload UI

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | GAME-022 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-05T13:00:00Z |
| PR | — |

Track: GAME (D142; since D144 runs on `main`). Branch `ticket/GAME-023` from `origin/main`; PR into `main`.

## Goal
Admins add or replace an item by uploading a sheet, with checks and a full preview before saving.

## Scope reference
Spec VIS-07 (preview, licence).

## Scope
- Template download, file pick, browser checks, preview in every direction and animation at 1× and 2×, licence checkbox, replace sheet.

## Out of scope
- Member picker changes.

## Acceptance criteria
- [ ] Invalid sheets are explained before upload.
- [ ] ~~Preview shows the item on a sample character in every pose.~~ Moved to GAME-023.1.
- [ ] Upload is disabled until the licence box is ticked.
- [ ] Plain UI kit.

## Technical notes
- Files: `src/ui/characters/`, `src/ui/copy/characters.ts`.
- Risks / open questions: —

## Test plan
- Unit: view and state tests.
- Manual: upload an item and wear it.

## Notes / answers from Ming
Plan approved (2026-12-05, batch 2026-12-05-1). Merge approved (2026-12-05, batch 2026-12-05-1). All defaults ("duyệt hết, theo mặc định"). Split: AC 2 (worn preview) moved to GAME-023.1.

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D134–D143).
