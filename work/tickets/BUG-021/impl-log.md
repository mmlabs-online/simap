# Implementation log — BUG-021

## Attempt 1 — 2026-12-08

### Regression test (written first)
`pnpm vitest run src/ui/roomlayout/RoomMap.test.tsx` on the unfixed code: 3 failed | 17 passed (map actions render next to Capture in the export row; map actions absent test; labelled Capture button), because `mapActions` did not exist and the button read "Export PNG". After the fix: all pass.

### Files touched
| File | Required because |
|---|---|
| src/ui/roomlayout/RoomMap.tsx | `mapActions` slot in the export row; button text `capture`; row gets `sm:flex-wrap` |
| src/ui/roomlayout/RoomMapSection.tsx | passes `mapActions` through |
| src/ui/checkin/CheckinPage.tsx | builds the Back button under the unchanged condition as `mapActions`; removed `onBackToSeat` from CheckinButton |
| src/ui/checkin/CheckinButton.tsx | removed Back control, prop and import |
| src/ui/copy/roomlayout.ts | `exportPng` renamed `capture: "Capture"` |
| src/ui/roomlayout/RoomMap.test.tsx, RoomMapSection.test.tsx, src/ui/checkin/CheckinButton.test.tsx | tests |
| docs/spec-v1.md | PRE-09 and OQ-122 placement amended |
| work/decisions.md | D169 appended |

### Tests added / changed
- RoomMap.test.tsx › "map actions render next to Capture in the export row", "without mapActions the row holds only Capture", "map actions are absent without exportName and while the atlas loads"; export button tests use `roomlayoutCopy.capture`
- RoomMapSection.test.tsx › "passes mapActions to RoomMap"; export gating uses `capture`
- CheckinButton.test.tsx › "Check out slot never renders Back to my seat"

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck + check:layers: clean; "check-layers: 1687 files, no violations"
- test: Test Files 671 passed | 1 skipped; Tests 6953 passed | 7 skipped
- build: exit 0

### Out-of-plan files
None. (The spec had no other "Export PNG" mention.)

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
