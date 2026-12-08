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
