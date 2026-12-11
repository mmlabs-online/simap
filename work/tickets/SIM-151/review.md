# Review — SIM-151

## Attempt 1 — 2026-12-08
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0.
- `pnpm typecheck && pnpm check:layers` — exit 0.
- `pnpm test` — exit 0; Test Files 685 passed | 1 skipped (686); Tests 7033 passed | 7 skipped (7040). Matches impl-log.
- `pnpm build` — exit 0 ("Compiled successfully").
- `pnpm test:db` — CI-only; no DB or SQL change in this ticket.
- Scratch browser (reviewer, Playwright, real `PresenceStatusPicker`/`EmotePalette` with live state, 390 px, outside the repo in `/tmp/claude-0/s/530852725506/scratchpad/rev151/`):
  - Clicking "Thumbs up" sent `thumbs_up`, closed the menu (`aria-expanded` false) and moved focus back to the Emote trigger.
  - On the status trigger, Enter opened the menu with focus on Busy; ArrowDown x2 went to At lunch; Space set `lunch` and closed the menu with focus on the trigger, which then read "At lunch".
  - ArrowDown on the closed trigger opened it at the first item; End went to Clear status; Enter cleared the status (trigger back to "Set status"); ArrowUp opened it at the last item; Escape closed it and returned focus to the trigger; Tab inside an open menu closed it.
  - Opening one menu and then clicking the other trigger left only the other menu open; clicking an open trigger again closed it. Both triggers are 44 px tall.

### Acceptance criteria
- [ ] One row: Capture, Back to my seat, Status, Emote; wraps at 390 px; no "Send an emote" row; no picker in Who's here. The code is right: `src/ui/checkin/CheckinPage.tsx:579-613` (fragment in `mapActions`), `:615-623` (notice keeps only the mover error), `:670-682` (`whosHere` is `<WhosHere>` alone); `src/ui/roomlayout/RoomMap.tsx:622` (`flex flex-row flex-wrap`); the implementer's screenshots `desktop-closed.png` and `mobile-closed.png`. But on the real desktop page the opened menus go off the bottom of the screen. See Issue 1.
- [x] The Status dropdown shows the current status or "Set status"; picking sets it, Clear clears it; visibility follows `showStatusPicker`. Evidence: `PresenceStatusPicker.test.tsx` ("trigger shows Set status when none, icon and label when set", "four items ... Clear only when set"), `CheckinPage.tsx:597` (same `showStatusPicker` call as before), and the reviewer's browser run above.
- [x] The Emote dropdown shows only while steering; picking sends and closes; busy and error states are shown. Evidence: `CheckinPage.tsx:605` (`steer`), `EmotePalette.test.tsx` (items/onSend, busy disables the trigger, `too_many_emotes` alert text), and the reviewer's browser run (close-on-select).
- [x] Menu-button pattern: `aria-haspopup` and `aria-expanded` (`ActionMenu.test.tsx`), arrow keys, Enter/Space, Escape with focus return, outside click (implementer's run plus the reviewer's run), 44 px (`min-h-control` on the trigger and items; measured 44 px).
- [x] Copy lives in `src/ui/copy/`. Evidence: `emotes.ts` (`trigger`, `menuLabel`) and `presence.ts` (`trigger`, `menuLabel`); no literals in the components; tests updated.

### Issues
#### Issue 1 — 🔴 blocker — UX / layout (desktop menus open below the screen)
- **Where**: `src/ui/checkin/ActionMenu.tsx:128` (`absolute left-0 top-full z-20 mt-1 ...`).
- **Expected**: On the real check-in page at desktop width, an opened Status or Emote menu shows all of its items without scrolling.
- **Actual**: At `lg` and wider:
  - The shell is `h-dvh` and `<main>` is `overflow-auto` (`src/ui/AppShellView.tsx:62`, `:192-195`).
  - The check-in grid is `lg:h-full` (`src/ui/checkin/CheckinView.tsx:91`), and the map card fills the column, so the action row sits at the bottom edge of the screen.
  - The menu opens downward. I rebuilt that layout with the real components (`/tmp/claude-0/s/530852725506/scratchpad/rev151/layout.tsx`, 1280x800). The Emote menu came out at y=751 with height 230, so it ends at 981, past the 800 px viewport. `<main>` became scrollable (scrollHeight 1001 vs 800), and 4 of the 5 items are off screen until the user scrolls.
  - The implementer's screenshots used a stand-in with free space below the row, so they do not show this.
- **Fix instruction**:
  - In `ActionMenu.tsx`, open the menu upward: replace `top-full mt-1` with `bottom-full mb-1`. The row is always under the map, and this is the pattern `EmojiPicker.tsx:43` and `MentionList.tsx:37` already use. z-20 stays above the map's z-10 zoom stepper.
  - Retake the screenshots in a full-height stand-in like the one above (shell `h-dvh`, `main` `overflow-auto`, card `lg:h-full`), at 1280x800 and 390 px, with each menu open.
  - In the browser run, check that the open menu's bounding box stays inside the viewport at both widths.

### Rules (CLAUDE.md)
No violations found:
- R1: all changes are under `src/ui`, imports use `@/` or relative paths within ui, and `check:layers` is green.
- R4: every changed file is in the plan's list.
- R5: checks are green, and the new `ActionMenu` logic has tests.
- No API, R6 or R7 surface is touched.

### Blockers from review agents
None

### Nits (do not block)
- `ActionMenu.tsx:10`: the doc comment says the current item is "marked with `aria-checked` (menuitemradio)", but the code uses `role="menuitem"` with `aria-current`. Make the comment match the code, or switch the status items to `menuitemradio` + `aria-checked`.
- The accessible name of the status trigger is just the status ("At lunch" / "Set status"). The old "Your status" legend gave context. Consider `aria-label={\`${presenceCopy.status.menuLabel}: ${label}\`}` on the trigger via an optional `ActionMenu` prop.
- Error `<p>` elements are `w-full` siblings in the row. With a status error showing, the Emote button wraps below the error line. This is cosmetic.
- The status and emote controls now render only inside the map's action row (`RoomMap.tsx:621`, `exportName !== undefined && !fitting`). While the map is loading or failed, the status picker is no longer reachable (before, it sat in Who's here). This follows from Ming's placement request (D171) and is acceptable; mentioned so the PR can note it.
- The plan's "CheckinPage/WhosHere markup assertion" test was not added. The move is covered by code evidence and the component tests (`no <fieldset`).

### Follow-ups (out of scope)
- None.

## Attempt 2 — 2026-12-08
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0 ("All matched files use the correct format").
- `pnpm typecheck && pnpm check:layers` — exit 0 ("check-layers: 1720 files, no violations").
- `pnpm test` — exit 0; Test Files 685 passed | 1 skipped (686); Tests 7033 passed | 7 skipped (7040).
- `pnpm build` — exit 0 ("Compiled successfully").
- `pnpm test:db` — CI-only; no DB or SQL change in this ticket.
- Scratch browser (reviewer, Playwright, real `Button`/`PresenceStatusPicker`/`EmotePalette` and repo Tailwind CSS, in `/tmp/claude-0/s/530852725506/scratchpad/rev151/layout3.tsx` + `drive3.js`). The stand-in has the full-height layout (shell `h-dvh`, `main` `overflow-auto`, check-in grid `lg:h-full`, map wrapper `lg:flex-1` with the z-10 zoom stepper) and the row Capture, **Back to my seat**, Status, Emote:
  - 1280x800: status menu y=489..719, emote menu y=489..719 (triggers at y=723); `main` scrollHeight 800 = clientHeight 800, so no scroll.
  - 1024x700: both menus y=389..619, inside the viewport; no scroll.
  - 390x800, map 384 px: Back to my seat wraps Status/Emote onto a second line (Back y=481, triggers y=533). Both menus y=299..529, x inside 0..390. The menu overlays the Back button and the map, as expected for a popover.
  - 390x800, map 96 px (short room), and 360x640, map 160 px: menus y=11..241 and y=75..305, still inside the viewport.
  - In every case all 5 items are the topmost element at their centre (`elementFromPoint`), so neither the zoom stepper nor the map covers them.

### Attempt-1 blocker
- Issue 1 (menus open below the screen): fixed. `src/ui/checkin/ActionMenu.tsx:128` now uses `bottom-full ... mb-1`, which matches the instruction and the `EmojiPicker`/`MentionList` pattern. The reviewer's own measurements above match the implementer's numbers in impl-log Attempt 2 (desktop y=489..719, main 800 = 800).
- The doc-comment nit (`aria-current`) is also fixed (`ActionMenu.tsx:9`).

### Acceptance criteria
- [x] One row: Capture, Back to my seat, Status, Emote; wraps at 390 px; no "Send an emote" row; no picker in Who's here. Evidence: `CheckinPage.tsx:579-613`, `RoomMap.tsx:622`, and the reviewer's run above (row wraps at 390 px with Back to my seat; open menus stay on screen at desktop and mobile).
- [x] Status dropdown: unchanged since Attempt 1 (evidence there); the full test suite is green.
- [x] Emote dropdown: unchanged since Attempt 1 (evidence there).
- [x] Menu-button pattern: unchanged since Attempt 1 (evidence there). Only the menu's position class changed.
- [x] Copy in `src/ui/copy/`: unchanged since Attempt 1.

### Scope
Since Attempt 1, the only changes are `src/ui/checkin/ActionMenu.tsx` (2 lines), `impl-log.md` and `ticket.md`. All of them are in the plan or are work files.

### Rules (CLAUDE.md)
No violations (R1, R4, R5 as in Attempt 1; no API, R6 or R7 surface).

### Blockers from review agents
None

### Nits (do not block)
- On mobile, if the user has scrolled `main` so that the action row is near the top of the screen, a mouse/touch-opened menu starts above the viewport (measured y=-137..93 with the row at y≈60). The user can scroll up to reach the rest, and opening it with the keyboard focuses an item, which scrolls it into view. This is the same behaviour as `EmojiPicker`. A flip-to-below-when-no-room is optional later.
- These Attempt-1 nits remain open, and none blocks: the status trigger's accessible name has no context, error `<p>` elements wrap the row, and the picker cannot be reached while the map is loading or failed (D171; note this in the PR).

### Follow-ups (out of scope)
- None.
