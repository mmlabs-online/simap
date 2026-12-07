# Implementation log — BUG-013

## Attempt 1
### Files touched
| File | Change | Required because |
|---|---|---|
| `src/ui/checkin/RoomChat.tsx` | `relative` added to the message scroller class (line 265) | Scroller becomes the containing block of the sr-only absolute spans (main fix) |
| `src/ui/checkin/RoomChat.test.tsx` | New test `RoomChat › message scroller is a positioned containing block (BUG-013)` | Bug rule: regression test first |
| `work/tickets/BUG-013/impl-log.md` | This log | Process |

`CheckinSidePanel.tsx` NOT changed: the audited sr-only unread span is in the tab bar, not inside the `lg:overflow-auto` Online-list panel, so the plan's "skip" condition applies. No sidepanel test added.

### Regression test
Written first; before the fix: `1 failed | 43 passed` in RoomChat.test.tsx, `AssertionError: expected [ 'min-h-48', 'max-h-[60dvh]', ... ] to include 'relative'`. After the fix it passes.

### One-off Playwright check (not committed)
Sign-in via Identity is not possible here, so a temporary harness page (deleted after) rendered the real `AppShellView` + `CheckinView` + `CheckinSidePanel` + `RoomChat` (150 messages in same-author runs, so many sr-only spans) under `next dev`; map was a placeholder `h-full` div. Measurements (`#main` scrollHeight / clientHeight):

| Viewport | Before | After |
|---|---|---|
| 1366x768 | 7051 / 704 | 704 / 704 |
| 1440x900 | 7051 / 836 | 836 / 836 |
| 1920x1080 | 7051 / 1016 | 1016 / 1016 |

After the fix, at all three sizes: window scrollHeight == innerHeight; wheel over chat -> chat scrollTop 400, `#main.scrollTop` 0; wheel over map -> `#main.scrollTop` 0 (before: 400, the page scrolled); Send bottom (687/819/999) and Check-out bottom (744/876/1056) are within innerHeight; map bottom == `#main` bottom == check-out bottom (no empty space). Map pan/zoom itself was not exercised (placeholder).
Criterion 5: `AppShellView.tsx` untouched (`git diff --stat` shows only the two RoomChat files). The spot check on `/dev/shell` gave 836/836 (gallery too short to prove scrolling); `/devices` needs sign-in/seed data, not checked. `AppShellView.test.tsx` green.

### Checks
- format:check: pass ("All matched files use the correct format")
- typecheck + check:layers: pass ("check-layers: 1554 files, no violations")
- test: `Test Files 1 failed | 611 passed | 1 skipped`, `Tests 2 failed | 6302 passed`. The 2 failures are `scripts/ci-workflows.test.ts` (D84 runner expression, `release.yml` runs-on); they fail identically on unmodified code (checked with git stash), unrelated.
- build: pass
- test:db: not run (CI-only, no DB change)

### Out-of-plan files
None.

### Follow-ups
- Audit: `NotificationBellView.tsx:70` sr-only not changed (popover, not in a height-locked scroller on /checkin); tables (`DeviceTable`, `MyDevicesTable`, `MembersView`) sit directly under `main`, the correct containing block. Not verified in a browser.
- `scripts/ci-workflows.test.ts` fails on main in this environment (runner expression); separate issue.

### Scope self-check
Diff: one class token in RoomChat.tsx plus one test. No refactors.
