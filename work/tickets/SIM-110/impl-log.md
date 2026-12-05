# Impl log — SIM-110

## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| src/lib/sprites/placement.ts | `SeatBox.standing?: true`, set only for desk-only seats (AC1 away cue; absent for Standard, AC5) |
| src/ui/roomlayout/SeatOverlay.tsx | `NameTag` `awayCue`: "Away" text in the tag, crescent glyph in the dot; tag width estimate includes the cue (AC1) |
| src/ui/copy/roomlayout.ts | `presence.away: "Away"` (D36) |
| src/lib/sprites/placement.test.ts | new `presence per seat shape` describe (AC1, AC2, AC5, SIM-109 follow-up) |
| src/lib/sprites/walk.test.ts | new `desk-only and chair-only seats` describe (AC1, AC4) |
| src/ui/roomlayout/SeatOverlay.test.tsx | new `presence per seat shape (D107)` describe (AC1, AC2, AC3, AC5) |
| src/ui/roomlayout/RoomMap.test.tsx | `seatShapes` reaches `buildDrawList` and `walkGrid` (SIM-109 follow-up); `useAtlas` mocked, off by default so existing tests are unchanged |

### Tests added / changed
- placement.test.ts › presence per seat shape: standing flag only on desk-only; avatar per mode equals Standard avatar; desk-only present idle+screen / away none; chair-only present no idle/screen, away keeps chair
- walk.test.ts › desk-only and chair-only seats: no-door fade at the spot (in/out), reduced motion, out/move on spots
- SeatOverlay.test.tsx › presence per seat shape (D107): desk-only cue (tag and dot), width includes cue, chair-only no cue, Standard unchanged, open tag centred on desk / chair tile
- RoomMap.test.tsx › RoomMap seat shapes › seatShapes reaches buildDrawList and walkGrid
- No existing expectation changed.

### Checks (actual output summary)
- format:check: exit 0, "All matched files use the correct format."
- typecheck: exit 0, "Types generated successfully", tsc clean
- check:layers: exit 0, "1337 files, no violations"
- test: exit 0 (all files pass; earlier runs failed only on my own new tests, fixed)
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Block desk-only standing spots for other walkers in `walkGrid` (goal excepted).
- Consider jsdom for click / memo-dependency tests.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: product code about +30 lines; the rest is tests.
