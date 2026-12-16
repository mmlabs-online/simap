## Attempt 1 — 2026-12-16

### Files touched
| File | Required because |
|---|---|
| src/lib/dashboard/seat-usage-chart.ts (+ .test.ts) | pure scale/path/summary helpers |
| src/ui/dashboard/seat-history-api.ts (+ .test.ts) | client for GET /api/dashboard/seat-history |
| src/ui/dashboard/dashboard-api.ts | export `errorCode` for reuse |
| src/ui/dashboard/useSeatUsage.ts (+ .test.ts) | hook, latest-request gate, state helpers |
| src/ui/dashboard/SeatUsageChart.tsx, SeatUsageView.tsx (+ SeatUsageView.test.tsx) | chart and card view |
| src/ui/dashboard/SeatUsageCard.tsx (+ .test.ts) | container and `canViewSeatUsage` gate |
| src/ui/dashboard/DashboardView.tsx (+ test), DashboardPage.tsx | `seatUsage` slot, mounted for Manager+ only |
| src/ui/copy/dashboard.ts | `usage` copy block (D36) |
| src/ui/screen-tokens.test.ts | three new files added to MIGRATED |

### Tests added / changed
- seat-usage-chart.test.ts, seat-history-api.test.ts, useSeatUsage.test.ts, SeatUsageView.test.tsx, SeatUsageCard.test.ts; two cases appended to DashboardView.test.tsx.

### Checks (actual output summary)
- typecheck: green; check:layers: 2350 files, no violations
- format:check: green
- test: 926 files passed, 1 skipped; 9639 tests passed, 7 skipped
- build: exit 0
- Browser check at 390 px (Manager/User, light/dark): not run (no DB or browser in this environment); only unit/render tests ran.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Crosshair tooltip with keyboard support (plan follow-up).
- tier-usage.test.ts (D127) greps for the text "members.tier" in src, so code comments must not use that phrase.

### Scope self-check
- Deviation: `yAt` keeps the 4-unit inset, so the top tick maps to 4 (not 0); y labels use the same value. Merged SIM-098 names matched the plan; no adaptation needed.
- Could the diff be smaller? No.

## Rework 1
- Issue 1 fixed: `src/ui/dashboard/useSeatUsage.ts` now creates the request gate inside the mount effect (fresh gate per mount, closed on cleanup), so a StrictMode remount no longer leaves a permanently closed gate.
- Test: `src/ui/dashboard/useSeatUsage.test.ts` adds a remount case (old gate closed, new gate produces state). No hook-level StrictMode test: @testing-library is not installed.
- Nits skipped (R4).
- Checks: format, format:check, typecheck, check:layers, build pass; test: 933 files passed, 9712 tests passed, 7 skipped.
