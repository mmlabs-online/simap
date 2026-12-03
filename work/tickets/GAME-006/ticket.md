# GAME-006: Draw sit and type frames

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | GAME-005, GAME-002 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/265 |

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

### 2026-12-03 — claude — DONE
- Agent calls: 7 (frontend-developer×1 ~45k, ux-architect×1 ~28k, planner×1 ~151k, implementer×2 ~185k/~42k, reviewer×2 ~85k/~50k)
- Done: sit/type frames for body + shirt in 4 directions via derive `paint`; SIT_LIFT anchors align with the Standard chair/desk; review REWORK on attempt 1 (alignment), PASS on attempt 2; PR #265 into feature/change-game-ui.
- In progress / next: Ming approves the contact sheet and seated composite; GAME-011 (sit↔stand) and GAME-007 build on this.
- Gotchas: Imersa chair is ~56 px tall vs ~30 px figure, so seated frames carry a per-direction lift anchor; pack only with `--keep-atlas`.
