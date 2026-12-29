## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `src/lib/xidach/chairs.ts` (new) | Own chair from a round view, chair tiles, chair click, displaced check (AC1, AC3, AC4) |
| `src/lib/sprites/move.ts`, `move-input.ts` | `Rest.chair`, chair arrival label, moved set; `toChair`, `chairRefused`, `displaced` on the handle |
| `src/ui/roomlayout/ownMove.ts` | Walk to the own chair, re-send, other chairs blocked, one announcement |
| `src/ui/roomlayout/sceneMove.ts` | Stand beside a refused chair, or go home |
| `src/ui/roomlayout/RoomMap.tsx` | Chair props, click order, cue, "away" report, status line under the map |
| `src/ui/roomlayout/XidachNames.tsx` | The own name lets the click through (AC3) |
| `src/ui/xidach/round-flow.ts`, `useXidach.ts` | `onAccepted`; own chair until the reveal ends |
| `src/ui/xidach/XidachHost.tsx` | Arrival line in the dialog (AC6) |
| `src/ui/checkin/CheckinPage.tsx`, `useXidachChair.ts` (new), `BackToChairButton.tsx` (new) | Wiring, button, focus back to the map |
| `src/ui/checkin/usePositions.ts`, `position-answers.ts` | `not_your_chair` not repeated and passed on; re-read on a new layout version |
| `src/ui/copy/movement.ts` | Texts |
| `src/app/dev/xidach/map/page.tsx`, `XidachWalkDemo.tsx` (new) | `?walk=1`: real RoomMap and bet sheet; `&lost=1`, `&refused=1` |
| `docs/spec-v1.md` | The two added texts and a change log row |
| `work/tickets/SIM-304/screenshots/` | Desktop, 390 px, GIF |

### Tests added / changed
- `lib/xidach/chairs.test.ts` (new), `ui/checkin/useXidachChair.test.tsx` (new)
- `round-flow.test.ts` › onAccepted: accepted, re-sent, recovered (also with the sheet closed), once per round, refused, cancelled, withdrawn, left page
- `ownMove.test.ts` › walk, re-route, no path, re-send, reduced motion, one announcement, earlier sitter, click and arrow refusals, reload
- `sceneMove.test.ts` › refused chair; `usePositions.test.ts` › no repeat, one re-read; `move.test.ts` › moved set; `XidachNames.test.tsx` › own name
- `position-flow.test.ts`: the three new handle methods in its fake
- `no-literals.test.ts`: allow "You are at the xì dách table" (spec text) in `movement.ts`
- The new behaviour is tested through new functions or assertions that do not exist without the change. The `not_your_chair`
  repeat test was run with the `NO_REPEAT` line removed and failed. The others were not run against the old code.

### Decisions and deviations from the plan
1. Wiring sits in `useXidachChair` and `BackToChairButton`, not inline in `CheckinPage`, so the demo runs the same code.
2. The taken-chair list is built in `ownMove` (it knows which chair the character is on), not in `CheckinPage`.
3. The chair click decision is a pure function (`chairClick`): the node test setup cannot click the map.
4. The chair messages use a status line that `RoomMap` owns, not the pet battle's line in `CheckinPage`. It stays until the next move or map click.
5. A refused own chair reads "Chairs are for players. Open or join a round to sit here."
6. After a refused write, **Back to my chair** still shows while the page believes the member is in the round.
7. The demo is a second file (`XidachWalkDemo.tsx`); `XidachMapDemo.tsx` is unchanged.
8. Extra plan-external test files: `useXidachChair.test.tsx`, `XidachNames.test.tsx`, `no-literals.test.ts`.

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- check:layers: 3043 files, no violations
- typecheck: passed
- test: 1197 files passed, 1 skipped; 13294 tests passed, 7 skipped; exit 0 (`tug/runner.test.ts` passed)
- build: exit 0
- `test:db` not run (no server or SQL change).

### Screenshots
`bet-walk-sit.gif`, `before-bet`, `sheet-after-bet`, `seated-desktop`, `seated-390`, `away-desktop`, `away-390`, `other-chair`,
`lost-write`, `refused-write`, `reduced-sheet`. Taken at deviceScaleFactor 2; the GIF is scaled to 900 px wide.
The demo answers in the page: no server, no database.

### Could not verify
- A real screen reader, a real phone, two browsers in one round, and the server's `not_your_chair` or displacement end to end.
- The displaced message and a reload in the browser (unit tests only).
- The focus hand-back was seen in Chromium only.

### Out-of-plan files
None outside the list above (see decisions 1, 7 and 8).

### Follow-ups (noticed, not done)
- SIM-304.1: in the screenshots, place names and follow tags cover seated characters.
- Existing: `MoveMarker` and `MoveCue` are siblings both keyed by their counter; React logs "two children with the same key" when the counts match.
- Existing: at 390 px the zoom stepper covers part of the table's state label.
- Bug from the SIM-303 plan (kiosk reach ignores a position of an older layout version): only reduced by the re-read.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: product code +363 / -42 in tracked files plus 183 lines in three new files; the rest is tests, the demo, spec and screenshots.
