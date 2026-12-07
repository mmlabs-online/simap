# SIM-116b: Export a room's layout as a PNG from the check-in map

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | SIM-116 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/336 |

> Split from SIM-116 AC5 (batch 2026-12-03-1, question 3, Ming: "các câu theo mặc định"). No layout export exists in the code yet.

## Goal
Any member can save the room map they are looking at on the check-in view as a PNG image.

## Scope reference
`docs/spec-v1.md` DSH-02 "If feasible in v1, any user exports a room's layout as an image (PNG) from the room map"; D108 (4) (the read-only map lives on the check-in view).

## Scope
- An "Export PNG" action on the check-in room map that downloads the current room's rendered layout as a PNG.

## Out of scope
- Export from the layout editor; PDF or other formats; exporting several rooms at once.

## Acceptance criteria
- [ ] The check-in room map offers "Export PNG" for every tier, and it downloads a PNG of the shown room named after the room code.
- [ ] The image shows the layout as drawn (items, seats, labels), with no UI chrome or panels.
- [ ] The action is keyboard reachable and labelled, and works at 390 px.
- [ ] A room whose map has not loaded does not offer the action.

## Technical notes
- Files: the check-in map components (`src/ui/rooms/RoomMap*.tsx` or the canvas host), copy in `src/ui/copy/`.
- Risks / open questions: canvas taint if any image is cross-origin; very large rooms.

## Test plan
- Unit: file name and export gating.
- Manual: Chrome, Firefox, Safari desktop; Android Chrome.

## Notes / answers from Ming
- 2026-12-03 Ming: batch 2026-12-03-1 question 3 default — split from SIM-116.

## Handoff
- 2026-12-03 — claude — BACKLOG; split from SIM-116 AC5.

### 2026-12-07 — claude — DONE
- Agent calls: 5 (planner×1 sonnet 51k; implementer×2 default 61k + 22k; reviewer×2 default 41k + 25k; ~200k total, in/out split not reported)
- Done: Export PNG on the check-in map (offscreen paint + seat labels, `<code>.png` download, gating, copy, tests). Attempt 1 REWORK (no test for `downloadRoomPng`); attempt 2 PASS. PR https://github.com/mmlabs-online/simap/pull/336.
- In progress / next: Ming verifies download in Chrome/Firefox/Safari/Android Chrome and a very large room on iOS Safari, then merges.
- Gotchas: session branch reset by force-push was refused, so the ticket runs on `claude/sim-116b-17966477384784`. Label width is a fixed 7 px/char estimate.
