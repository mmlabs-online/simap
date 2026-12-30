## Attempt 1 — 2026-12-30

### Files touched
| File | Required because |
|---|---|
| src/ui/xidach/panel-rules.ts (new) | Shell choice, focus decision, busy rule, Escape (AC2, 5, 6, 7) |
| src/ui/xidach/XidachPanel.tsx (new) | The non-modal panel (AC1, 3, 7) |
| src/ui/xidach/XidachHost.tsx | One shell, focus, live regions outside, chip under lights off |
| src/ui/xidach/useXidach.ts | `panel` option, busy rule, fold, `byHand` |
| src/ui/xidach/PlayView.tsx, WaitingView.tsx, sheet-parts.tsx | Panel and folded variants; quiet ended line |
| src/ui/copy/xidach.ts | Panel copy (AC3, 4) |
| src/ui/roomlayout/RoomMap.tsx, RoomMapSection.tsx | Panel slot in the map box |
| src/ui/checkin/CheckinView.tsx, CheckinPage.tsx | Fallback slot and wiring |
| src/ui/points/CookieCelebrationProvider.tsx | No celebration modal over the panel |
| src/app/dev/xidach/map/XidachPanelDemo.tsx (new), map/page.tsx | Browser checks and screenshots |
| src/app/dev/xidach/sheets/SheetsDemo.tsx | Exports `demoApi`; `turn()` hook for the banker's turn |
| docs/spec-v1.md | D1 to D5 and the low-window limit |
| work/tickets/SIM-306/screenshots/ (9 files) | UI PR rule |

### Tests added / changed
- panel-rules.test.ts (shell, focus, busy, Escape); XidachPanel.test.tsx (region, fold, X name, one countdown, folded content)
- Added cases: XidachHost, PlayView, WaitingView, RoomMap, RoomMapSection, CheckinView, map/page tests
- Mutation check: each of these rules removed makes src/ui/xidach tests fail: self-opened takes no focus, narrowing takes
  the text, busy rule, one shell, Escape repeat, Escape propagation, folded failure

### Deviations from the plan (smallest option inside the spec)
- Header countdown only in play and when folded; the open waiting view keeps its own countdown line (one timer).
- Header wraps, and the panel's other-hands grid is auto-fill (two columns, one when very narrow): with the menu
  expanded and the chat at its maximum together the panel is 190 px and the header overlapped.
- The panel's accessible name is a function of the game name, for the copy diacritics guard.
- Sizes are written with `--spacing()` (token guard), same values at the default font size.
- The demo delays writes itself (`slow=ms`) instead of an option in SheetsDemo.

### Checks (actual output summary)
- typecheck: exit 0; check:layers: 3053 files, no violations
- format:check: all matched files use the correct format
- test: 1203 files passed, 1 skipped; 13436 tests passed, 7 skipped
- build: exit 0

### Browser checks (Playwright, Chromium, /dev/xidach/map?panel=1)
- AC1 to AC7 pass on the demo (see the hand-back report for limits).
- Map box (no buttons under the map in the demo): 826x770 at 1440x900, 752x638 at 1366x768, 752x511 at 1366x641,
  570x638 at 1024x768, 426 wide with the menu expanded, 358 with the chat at its maximum, 214 with both.
- Panel width 360 / 334 / 190. Height, play: 370, 370, 295 (247 with the queue button), 370. Result with seven:
  440, 422 (374), 295 (247), 422 (374). Folded: 107 on the turn, 83 waiting. Gaps 12 right, 72 below; zoom ends 66 px
  and the lightbulb 60 px above the box's lower edge. No overlap with chat, zoom, lightbulb, help, volume or queue.
- Not checked: real sign-in and database (one request in the network log), screen reader, the real check-in page,
  Safari and Firefox, the cookie celebration wait.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- At a 214 px map (menu expanded and chat at maximum, 1024 px) the zoom stepper and lightbulb overlap each other.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: product code +375 / -43 lines (no tests, demo, docs); demo and new test files 418 lines.
