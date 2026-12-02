## Attempt 1 — 2026-12-01

### Files touched
| File | Required because |
|---|---|
| src/lib/report/route-error.ts (+test) | digest to a valid error code |
| src/ui/report/ReportProblemButton.tsx (+test) | shared button; `ReportProblemButtonView` split out so the click is testable without a DOM library |
| src/ui/report/RouteErrorView.tsx (+test) | route error screen |
| src/app/(app)/error.tsx | route-level error boundary inside the shell |
| src/ui/index.ts | barrel export of RouteErrorView |
| src/ui/roomlayout/RoomMapSection.tsx (+test), src/ui/rooms/RoomsView.tsx (+test) | button in the load errors |
| src/ui/copy/report.ts | new copy |

### Tests added / changed
- route-error.test.ts (3), ReportProblemButton.test.tsx (2), RouteErrorView.test.tsx (2), RoomMapSection.test.tsx and RoomsView.test.tsx (1 each)

### Checks (actual output summary)
- typecheck + check:layers: exit 0, "no violations"
- format:check: exit 0
- test: 454 files passed | 1 skipped; 4497 tests passed | 7 skipped
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Playwright checks left to the reviewer, as planned.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +190 production and test lines, -10.
