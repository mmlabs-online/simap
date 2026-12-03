# SIM-096: Floor-plan background image under a room map

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | L |
| Areas | architecture, db, api, ui, ux |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | M-115 |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | — |

> **Idea, parked.** Recorded from the 2026-12-02 brainstorm session; not to be built yet. Ming decides scope (M-115),
> then the ticket is refined (scope, acceptance criteria, possibly a split) before `/run`.

## Goal
An Admin uploads a floor-plan image as the background of a room map, so the pixel layout can follow the real office.

## Scope reference
§10 Later candidates: floor-plan background image (D20). D43 replaced D20's free-form editor with a tile editor; the conflict with the pixel style needs Ming's decision.

## Scope
- Upload one image per room, shown under the tile layer with adjustable opacity in the layout editor (and optionally on the room views).

## Out of scope
- Auto-tracing the image into tiles, multiple images per room.

## Acceptance criteria
_Draft; refine after Ming's scope decision._
- [ ] Admin can upload, replace and remove a room's background image (size and type limits).
- [ ] The image is stored org-scoped and served only to members of that org.
- [ ] The layout editor shows it under the tiles with an opacity control.

## Technical notes
- Reuse the profile photo storage (POR) if suitable. Size L: split before /run.

## Test plan
- Unit: to define at refinement.
- Manual: to define at refinement.

## Notes / answers from Ming
- 2026-12-03 Ming (M-115): merge into SIM-119.6 (LAY-08 image phase): the uploaded floor plan is both the editor background and the AI input. D121. Removed from the board.
—

## Handoff
- 2026-12-03 — claude — merged into SIM-119.6 (D121); row removed from the board.
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-115.
