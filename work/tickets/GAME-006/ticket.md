# GAME-006: Draw sit and type frames

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | GAME-005, GAME-002 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-03T14:40:48Z |
| PR | — |

Track: GAME (D136). Branch `ticket/GAME-006` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Characters can sit facing any direction and type, in MetroCity's style.

## Scope reference
Spec VIS-02, VIS-03 (D129, D132).

## Scope
- `sit` for body, pants and each outfit in 4 directions (`s`/`n` by cut-and-lower, `e`/`w` with bent legs).
- `type` second frame (arms) per direction.
- Drawn as pixel grids in code via the derive tooling; Ming reviews the sheet.

## Out of scope
- `sit↔stand` (GAME-011).
- Standing type frames (D137: none).

## Acceptance criteria
- [ ] Every outfit has `sit` in 4 directions and `type` frame 1.
- [ ] Seated characters align with Imersa chairs and desks in all directions.
- [ ] Ming approved the contact sheet.

## Technical notes
- Files: `assets/art/derive/` or `assets/art/export/`, `assets/art/sprite-map.json`.
- Risks / open questions: Style match with MetroCity; review loop with Ming.

## Test plan
- Unit: manifest completeness for sit/type keys.
- Manual: check-in map with chairs in 4 directions.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).
2026-12-03 — Claude Code — IMPLEMENT attempt 1 done on ticket/GAME-006 (sit/type frames, paint step); see impl-log.md.
