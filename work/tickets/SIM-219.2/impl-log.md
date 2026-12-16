
## Attempt 1 — 2026-12-16

### Files touched
| File | Required because |
|---|---|
| src/ui/gaming/SiLoteriCard.tsx (new) | Card view and container (slice 2 core) |
| src/ui/gaming/SiLoteriCard.test.tsx (new) | AC1-3 tests |
| src/lib/lottery/panel.ts, panel.test.ts | `siLoteriCardVisible`, `splitMyResults` and tests |
| src/ui/copy/lottery.ts | `card` copy (D36) |
| src/ui/points/PointsTabView.tsx, .test.tsx | `lottery` slot after shortcut cards and test |
| src/ui/points/PointsTab.tsx | `useLotteryState` polling (active, not live), window focus refresh, slot wiring |

### Tests added / changed
- panel.test.ts › siLoteriCardVisible, splitMyResults
- SiLoteriCard.test.tsx › content, hidden, pending, no Buy (incl. source import grep), kiosk link, my results, labelled section/aria-hidden countdown
- PointsTabView.test.tsx › renders the lottery slot when given

### Checks (actual output summary)
- typecheck: pass (next typegen + tsc, exit 0); check:layers: 2465 files, no violations
- format:check: all matched files use the correct format
- test: 972 files passed | 1 skipped; 10016 tests passed | 7 skipped
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +480 / -2 lines (about half tests).
