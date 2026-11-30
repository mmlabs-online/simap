
## Attempt 1

### Files touched
- `src/lib/sprites/walk.ts` (357 ms / 4300 ms) and `walk.test.ts`: walk speed (AC5).
- `src/lib/sprites/zoom.ts` + test: `stepZoom`. Required because the stepper needs pure next/previous logic.
- `src/lib/room-switcher.ts` + test: `filterRooms`, `pickerKey`.
- `src/ui/RoomSwitcher.tsx` + test: searchable ARIA combobox (`RoomSwitcherView({ rooms, current, onPick })`, `RoomPickerOptions`).
- `src/ui/copy/shell.ts` (nav "Home", picker copy, `go` removed), `copy/checkin.ts` (title "Home"), `copy/roomlayout.ts` (stepper copy).
- `src/ui/AppShellView.test.tsx`: Home label for all tiers.
- `src/ui/roomlayout/ZoomControl.tsx` (`ZoomStepper`), `RoomMap.tsx` (`zoomControl` prop), `RoomMapSection.tsx` (`defaultZoom`, `zoomControl`, `bare`) and tests.
- `src/ui/checkin/CheckinView.tsx` (grid layout, sr-only h1, `CHECKIN_MAP`, in-flow button from lg, `roomHeading` dropped from state) + test, `CheckinPage.tsx` (picker wiring, `CHECKIN_MAP`), `CheckinButton.tsx` (`lg:items-stretch`).
- `src/ui/screen-tokens.test.ts`: `ui/RoomSwitcher.tsx` added to MIGRATED.

### Tests added
All tests listed in plan.md (walk constants, stepZoom, filterRooms, pickerKey, RoomSwitcher combobox and options, ZoomStepper, RoomMapSection props via a pass-through `vi.mock`, CheckinView layout, AppShellView Home).

### Checks
- `pnpm format:check`: All matched files use the correct format.
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: 1032 files, no violations.
- `pnpm test`: Test Files 398 passed | 1 skipped; Tests 3998 passed | 7 skipped.
- `pnpm build`: exit 0.

### Out-of-plan files
None.

### Follow-ups
- Spec PRE-01 wording "floating button" should be amended by Ming (floating below lg, bottom of the sidebar from lg).
- `visibleSelection` in `room-switcher.ts` is now unused by the page; remove with its tests later.
- Not done: the local browser run at 1440 px / 390 px (no browser here); Ming's post-merge visual check covers it.

### Scope self-check
Only plan files touched; no refactors; room page and editor call sites unchanged (defaults 2x / buttons).

## Attempt 3 (REWORK 2)

### Fix (review Issue 1, picker click/tap)
`src/ui/RoomSwitcher.tsx`: when `query === null`, `onFocus` and `onClick` call `e.currentTarget.select()`, and `onMouseUp`
calls `preventDefault()` so the select-all is not collapsed to a caret. Escape and blur still restore the label.
Nits not done (optional): U+2212 minus.

### Browser check (Playwright Chromium, reviewer's Vite harness rebuilt)
Real click (desktop 1440) and tap (mobile 390), then typing "lab":
- first click/tap: input "lab", options ["B2 - Lab"]
- click on an already-focused input: input "lab", options ["B2 - Lab"]
Before the fix the same run gave "C302 - Phòng họp lớlabn" and 0 options.

### Checks
- `pnpm format:check`: All matched files use the correct format.
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: 1032 files, no violations.
- `pnpm test`: exit 0.

### Scope self-check
Only `src/ui/RoomSwitcher.tsx` changed (plan file); no new files.
