## Attempt 1 — 2026-11-30
Verdict: REWORK

### Checks (run by reviewer)
Run on `claude/modest-allen-yru4g8` (diff vs `origin/main`: 24 files, +632/-201; the `-s ours` merge adds no file changes).
- `pnpm format:check`: exit 0, "Finished ... on 1089 files", no diffs.
- `pnpm typecheck && pnpm check:layers`: exit 0 / exit 0, "check-layers: 1032 files, no violations".
- `pnpm test`: exit 0, "Test Files 398 passed | 1 skipped (399); Tests 3998 passed | 7 skipped (4005)".
- `pnpm build`: exit 0.
- `pnpm test:db`: CI-only, not affected (no server/DB change).
- These match impl-log.md Attempt 1.

Local visual run (reviewer). No DB or Identity was needed. I bundled the real `AppShellView` (user tier), `CheckinView`,
`RoomSwitcherView`, `CheckinButton` and `ZoomStepper` with Vite (`next/link` replaced by a plain `<a>`), using the
built CSS from `pnpm build` (`.next/static/chunks/*.css`), and drove it with Playwright Chromium at 1440x900 and
390x844. The map is a 640x480 px stand-in with the exact `RoomMap` stepper markup (the canvas atlas needs the
server). "Who's here" had 30 rows. Results:
- 1440: picker at x=248 (300 px wide) on top, "Who's here" below (y=148, h=668, scrolls inside: scrollHeight 670 > 668),
  Check in button at the bottom of the sidebar (y=832, full 300 px width), map region on the right (x=573, w=826,
  h=770), stepper at the map's bottom-left (585, 801) that stayed put after the region was scrolled.
  `main` scrollHeight 836 == clientHeight 836, document 900 == 900: the page does not scroll. h1 is `sr-only`; no room heading.
- 390: document scrollWidth 390 == clientWidth 390 (also after zooming to x4). Order is picker, map, then "Who's
  here" (y=656, below the map at y=149..631). The button floats bottom-right above the tab bar. The nav shows "Home".
- Stepper: opens at "x1" with "-" disabled. "+" goes x2 and then up to x4, where "+" is disabled.
- Picker: focus shows all 4 rooms. `fill("dao")` shows only "A1 - Đào tạo", Enter picks it (onPick "A1"), Escape
  restores the label, "zzz" shows "No rooms match", and clicking an option picks it. No page errors.
- Picker defect: see Issue 1.

### Acceptance criteria
- [x] 1 Desktop sidebar (picker top, Who's here below), map fills the rest, page does not scroll, list and map scroll
  inside. Evidence: `CheckinView.test.tsx` "lg grid: sidebar column then map column, map spans all rows" and "root fits
  the viewport; the Who's here cell scrolls inside", plus the local run at 1440 above.
- [x] 2 Button at the bottom of the sidebar on desktop, no title and no room heading. Evidence: `CheckinView.test.tsx`
  "exactly one checkin-button slot ..." and "h1 is sr-only ...", `CheckinView.tsx:22` (`lg:static lg:col-start-1
  lg:row-start-3`), and the local run (button y=832 in the sidebar).
- [ ] 3 Typing in the picker filters rooms, choosing a room shows it, works by keyboard, has an accessible label.
  FAILED for the pointer and touch flow, see Issue 1. These parts are met: `room-switcher.test.ts` `filterRooms` and
  `pickerKey` tests, `RoomSwitcher.test.tsx` (combobox ARIA, sr-only label, no select or Go), `CheckinPage.tsx:238-241`
  (`checkinGoTarget` + `router.push`, same URL behaviour).
- [x] 4 Opens at 1x, stepper `- x1 +` bottom-left, one allowed level per press, disabled at the ends. Evidence:
  `zoom.test.ts` `stepZoom` (3 tests), `RoomMap.test.tsx` "ZoomStepper ...", `RoomMapSection.test.tsx` "defaultZoom 1,
  zoomControl stepper, bare ...", `CheckinView.test.tsx` "CHECKIN_MAP is 1x stepper bare", and the local run.
- [x] 5 Walks 357 ms per tile, 4300 ms cap, skip and reduced motion unchanged. Evidence: `walk.ts:18-19`,
  `walk.test.ts` "timing constants are 357 ms per tile and a 4300 ms cap". The duration is still derived at
  `walk.ts:126`, and the existing skip and reduced-motion tests are green.
- [x] 6 "Home" for every tier, hrefs and order unchanged. Evidence: `shell.ts:54`, `AppShellView.test.tsx` "every tier
  labels the check-in entry Home; ...", and the existing href and order tests are green.
- [x] 7 At 390 px no horizontal scroll and Who's here below the map. Evidence: `CheckinView.test.tsx` "DOM order:
  switcher, map, Who's here, button; single column below lg", plus the local run (scrollWidth 390 == 390).
- [x] 8 Room detail and editor still default to 2x with 1x-4x buttons. Evidence: `RoomMapSection.test.tsx` "defaults:
  RoomMap receives zoom 2 and zoomControl buttons; heading and panHint shown". `SeatsPage.tsx` and `EditorToolbar` are
  not in the diff, and the existing `ZoomControl` tests are unchanged and green.

Ming verification after merge (carry to the PR): a visual check of the check-in page on desktop and on a real phone
(390 px) against `mockup.png`, and a check that a check-in walk looks slower but is still easy to follow.

### Issues
#### Issue 1 — 🔴 blocker — correctness / UX (AC3)
- **Where**: `src/ui/RoomSwitcher.tsx:100-110` (input `value`, `onFocus`, `onClick`, `onChange`).
- **Expected**: A member clicks or taps the picker and types part of a room code or name (for example "lab"), and the
  list narrows to the matching rooms (AC3, mockup "Room list dropdown (allow search)").
- **Actual**: When closed, the input shows the current room's label ("C302 - Phòng họp lớn"), and clicking or tapping
  it opens the list but leaves that text in place with the caret where the user clicked. Typing then adds to the label.
  In the reviewer's Playwright run, click then type "x" gave the value "A1 - Đào tạox" and 0 options. So
  the main pointer and touch flow returns "No rooms match" unless the user clears the field by hand first. Tabbing
  into the field works, because Chromium selects all the text on keyboard focus.
- **Fix instruction**: When the list opens from the closed state (`query === null`), select the whole input text
  so that the first keystroke replaces the label. For example, in `onFocus` and in `onClick` call
  `e.currentTarget.select()` when `query === null`. Then check that a click on an already-focused input does not
  leave the selection collapsed (Chromium can collapse it on mouseup; if it does, also `preventDefault` in
  `onMouseUp` while `query === null`). Keep Escape and blur restoring the label. The SSR unit tests cannot see this,
  so record a one-off browser check in impl-log: click the picker, type "lab", and expect exactly the "B2 - Lab"
  option. Playwright and Chromium are installed here (`require('playwright')` from `/opt/node22/lib/node_modules`).
  A reviewer harness that renders the page without DB or Identity is described under Checks.

### Rules (CLAUDE.md)
No violations found.
- R1: only `src/ui` and `src/lib` are touched, `check:layers` is clean, and `room-switcher.ts` imports only lib.
- D36: new strings are in `copy/shell.ts` and `copy/roomlayout.ts`.
- D87: `ui/RoomSwitcher.tsx` was added to the `screen-tokens` MIGRATED list and is green.
- R4: every changed file is in the plan's file list.
- R5: green checks, and the new pure logic is tested.
- R2, R3, R6 and R7 do not apply.
- No High path is touched.

### Blockers from review agents
None

### Nits (do not block)
- `roomlayout.ts` `zoomOutSymbol: "-"` is a hyphen-minus, which looks noticeably smaller than "+" in the screenshot.
  "−" (U+2212) would balance the stepper. The mockup uses "-", so this is optional.
- impl-log.md says the local browser run was skipped because there is "no browser here". Playwright and Chromium are
  available, so record the run next time.

### Follow-ups (out of scope)
- Spec PRE-01 still says "floating" button: amend it to "floating below lg; bottom of the sidebar from lg" (M-97, Ming).
- `visibleSelection` in `src/lib/room-switcher.ts` is now unused by the page; remove it with its tests.

## Attempt 2 — 2026-11-30
Verdict: PASS

### Checks (run by reviewer)
Run on `claude/modest-allen-yru4g8` (vs `origin/main`: 25 files, +762/-202; since attempt 1, only `src/ui/RoomSwitcher.tsx`
(+12/-2), impl-log.md and the ticket state changed).
- `pnpm format:check`: exit 0, "All matched files use the correct format. Finished ... on 1089 files".
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: exit 0, "check-layers: 1032 files, no violations".
- `pnpm test`: exit 0, "Test Files 398 passed | 1 skipped (399); Tests 3998 passed | 7 skipped (4005)".
- `pnpm build`: exit 0.
- `pnpm test:db`: CI-only, not affected (no server/DB change).
- These match impl-log.md Attempt 3 (REWORK 2).

Browser re-check (reviewer). I rebuilt the attempt-1 Vite harness from the current source (the bundle contains the new
`select()` call) and ran the implementer's `pick.cjs` with Playwright Chromium:
- desktop 1440, first click then type "lab": value "lab", options ["B2 - Lab"]; click on an already-focused input: same.
- mobile 390 (touch), first tap then type "lab": value "lab", options ["B2 - Lab"]; tap on an already-focused input: same.

Extra edge cases (reviewer script, desktop):
- A click near the left edge followed by "dao" gives only "A1 - Đào tạo".
- A click inside the text while a query is active still places the caret ("X" typed at the start gives "Xdao"), so the
  `onMouseUp` preventDefault applies only while `query === null`.
- Escape restores "C302 - Phòng họp lớn" and closes the list. Blur after typing "zz" restores the label.
- Tab focus, double-click, and clicking an option (value becomes "B2 - Lab") all work. No page errors.

### Acceptance criteria
- [x] 1 Desktop sidebar layout, no page scroll. Unchanged since attempt 1. Evidence as in attempt 1.
- [x] 2 Button at the bottom of the sidebar, no title or room heading. Unchanged. Evidence as in attempt 1.
- [x] 3 Typing in the picker filters rooms, choosing a room shows it, keyboard support, accessible label. The attempt-1
  blocker is fixed. Evidence: `src/ui/RoomSwitcher.tsx:103-114` (select-all on focus/click when `query === null`,
  mouseup kept from collapsing it), the browser re-check above (click and tap then "lab" gives exactly "B2 - Lab"),
  plus the attempt-1 unit evidence (`filterRooms`, `pickerKey`, combobox ARIA tests, `CheckinPage.tsx` navigation).
- [x] 4 Opens at 1x with a `- x1 +` stepper. Unchanged. Evidence as in attempt 1.
- [x] 5 Walk 357 ms per tile, 4300 ms cap. Unchanged. Evidence as in attempt 1.
- [x] 6 "Home" nav label for every tier. Unchanged. Evidence as in attempt 1.
- [x] 7 390 px: no horizontal scroll, Who's here below the map. Unchanged. Evidence as in attempt 1.
- [x] 8 Room detail and editor still at 2x with 1x-4x buttons. Unchanged. Evidence as in attempt 1.

Ming verification after merge (carry to the PR): a visual check of the check-in page on desktop and on a real phone
(390 px) against `mockup.png`; a check that a check-in walk looks slower but is still easy to follow; and on a real
phone (iOS Safari in particular, where `select()` on tap can behave differently from Chromium), tap the room picker,
type "lab", and confirm that the list shows only the Lab room.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. The rework touches only `src/ui/RoomSwitcher.tsx`, which is in the plan (R4). `check:layers` is
clean (R1). The change is DOM event handling that the SSR unit tests cannot see, so it has a recorded browser check
that the reviewer re-ran (R5). No High path is touched.

### Blockers from review agents
None

### Nits (do not block)
- impl-log.md labels the rework "Attempt 3 (REWORK 2)", but it is the second attempt and the first rework.
- impl-log.md's `pnpm test` line gives no pass counts. Quote the summary line next time.
- The attempt-1 nit about U+2212 for the zoom-out symbol is still open (optional).

### Follow-ups (out of scope)
- As in attempt 1: amend spec PRE-01 ("floating" button) for the lg sidebar placement (M-97, Ming), and remove the
  unused `visibleSelection` in `src/lib/room-switcher.ts` with its tests.
