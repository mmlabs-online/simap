# BUG-021: "Back to my seat" sits under the chat beside Check out, far from the map; "Export PNG" label should be "Capture"

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Found in | unknown (main after GAME-035, 2026-12-08; Ming's screenshot) |
| Introduced in | "Back to my seat" placement: GAME-027 (4880a03a, #331); "Export PNG" label: SIM-116b (9258c888, #336) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-08 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/355 |

## Report
Ming, 2026-12-08: "Nút back to my seat đặt kế bên nút export PNG. Nút export PNG đổi thành "Capture"."

Screenshot (desktop, check-in view, checked in and away from the seat):
- Left column: the chat panel, then "Back to my seat" and "Check out" as two full-width green pixel buttons, one above the other.
- Right column: the room map with the character's name tag, the zoom control (− x1.1 +) and an "Export PNG" button below the map.

## Environment
- Check-in view, desktop width (lg and up: the sidebar holds the Check in / Check out slot). Checked in, the character away from its own seat (PRE-09 free movement).

## Steps to reproduce
1. Check in to a seat and open the check-in view of that room.
2. Walk the character off its seat (arrow keys or a click on a floor tile).
3. Look at the buttons: "Back to my seat" appears above "Check out" in the left column, and the map's export button reads "Export PNG".

## Expected
- "Back to my seat" sits next to the map's export button under the room map (right column), shown under the same condition as today (checked in to the shown room, away from the own seat, steering allowed).
- The export button reads "Capture" and still downloads the room PNG.
- "Check out" stays where it is.

## Actual
- "Back to my seat" renders inside the Check out slot (`src/ui/checkin/CheckinButton.tsx:39-48`), passed in from `src/ui/checkin/CheckinPage.tsx:528-541`.
- The export button label is `roomlayoutCopy.exportPng` = "Export PNG" (`src/ui/copy/roomlayout.ts:15`), rendered by `RoomMap` (`src/ui/roomlayout/RoomMap.tsx:602-616`).

## Root cause
**Confirmed** by reading the code: the placement and the label are exactly what spec PRE-09 and SIM-116b asked for.
- `CheckinButton` renders the "Back to my seat" control beside Check out (`CheckinButton.tsx:12`, `:39-48`), following the spec PRE-09 wording "a 'Back to my seat' control beside Check out" (`docs/spec-v1.md:1576`, `:2479`, OQ-122).
- The export button label comes from `roomlayoutCopy.exportPng` (`src/ui/copy/roomlayout.ts:15`).
- This is a layout and copy change requested by Ming, not broken code. **Spec conflict:** PRE-09 (`docs/spec-v1.md:1576`) must be amended to "beside the map's Capture button". The fix ticket records it as a decision (Ming's request, 2026-12-08).

## Scope
- Move the "Back to my seat" control from `CheckinButton` to the row of the map's export button (RoomMap or RoomMapSection, check-in only), keeping its show condition (`showBackToSeat`) and its `aria-label`.
- Relabel the export button "Capture" (copy in `src/ui/copy/roomlayout.ts`, D36). The download file name and behaviour stay the same.
- Amend spec PRE-09's placement sentence and add a decision row.

## Out of scope
- Moving "Check out", changing "Sit here" in the seat detail, the export image itself, the zoom control.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after. For example, a `CheckinPage` / `RoomMapSection` test asserting that "Back to my seat" renders in the map's control row next to the "Capture" button and not in the Check out slot, plus a copy assertion that the export button reads "Capture".
- [ ] While checked in to the shown room and away from the seat, "Back to my seat" shows next to "Capture" under the map, and pressing it walks the character back (same handler as today). It is hidden in every case where it is hidden today.
- [ ] The export button reads "Capture" and still downloads `<room code>.png`; the export-failed alert still shows on failure.
- [ ] "Check out" stays in its slot (sidebar from lg, floating below lg). Mobile (390 px) layout has no overlap or wrap problem in the map control row.
- [ ] Spec PRE-09 wording and `work/decisions.md` updated for the new placement.
- [ ] All checks pass.

## Technical notes
- Files:
  - `src/ui/checkin/CheckinButton.tsx`, `src/ui/checkin/CheckinPage.tsx`;
  - `src/ui/roomlayout/RoomMap.tsx` (`exportControl`, l.602-623) and/or `src/ui/roomlayout/RoomMapSection.tsx`;
  - `src/ui/copy/roomlayout.ts`, `src/ui/copy/movement.ts` (label unchanged);
  - tests `CheckinButton.test.tsx`, `RoomMap.test.tsx`, `RoomMapSection.test.tsx`;
  - `docs/spec-v1.md`, `work/decisions.md`.
- The export row renders only when `exportName` is set and the map is not fitting. The back button needs a slot there that the check-in page fills (e.g. an `extraControls` / `mapActions` prop), so RoomMap stays generic.
- Test level: Vitest unit test (component render); the placement is visible at that level.

## Notes / answers from Ming
- 2026-12-08 Ming (screenshot): "Nút back to my seat đặt kế bên nút export PNG. Nút export PNG đổi thành "Capture"."

## Handoff
### 2026-12-08 — claude — DONE
- Agent calls: 3, about 129k tokens in total: planner×1 (sonnet) 45k, implementer×1 (default model) 41k, reviewer×1 (default model; the diff is over 100 lines) 43k.
- Done: fixed directly through `/bug` option C. The regression test failed before the fix, attempt 1 review PASS, PR #355.
- In progress / next: Ming merges and checks the layout at desktop width and at 390 px.
- Gotchas: D169 is numbered after D168. If another decision lands first, renumber it when rebasing.
