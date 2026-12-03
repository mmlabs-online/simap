## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| src/lib/realtime/client.ts | AC2: `StreamUnavailableError`; `ended()` stops on it |
| src/lib/realtime/client.test.ts | AC2: 404-stop and 503 backoff tests |
| src/lib/realtime/open-stream.ts (new) | Shared opener (Option A), `finally` reader cancel |
| src/lib/realtime/open-stream.test.ts (new) | AC1, AC2, R5 |
| src/lib/realtime/signal.ts | `memberKindOf` |
| src/lib/realtime/signal.test.ts | `memberKindOf` cases |
| src/ui/checkin/useRoomEvents.ts | Uses `openEventStream`, no `stopOn404` |
| src/ui/notifications/useMemberEvents.ts (new) | Member stream hook |
| src/ui/notifications/notifications-state.ts | `POLL_LIVE_MS`, `pollDelayMs({visible, live})`, `mergeFirstPage` keepRead, `arrivalDelta`, `createRefreshGate` |
| src/ui/notifications/notifications-state.test.ts | Updated pollDelayMs test; new helper and copy tests |
| src/ui/notifications/NotificationsProvider.tsx | Stream wiring, gate-aware refresh, live-aware poll, localReads, count rollback, announcement |
| src/ui/notifications/NotificationBellView.tsx | `announcement` prop and `role="status"` region |
| src/ui/notifications/NotificationBellView.test.tsx | Status region test; `announcement={null}` default |
| src/ui/notifications/NotificationBell.tsx | Passes `announcement` |
| src/ui/copy/notifications.ts | `announce` copy (D36) |

### Tests added / changed
- client.test.ts › StreamUnavailableError stops for good: no timer, visibility ignored; 503 (plain error) backs off
- open-stream.test.ts › all six plan cases
- signal.test.ts › memberKindOf accepts notification only
- notifications-state.test.ts › pollDelayMs (replaced), mergeFirstPage keepRead, arrivalDelta, createRefreshGate, announce copy
- NotificationBellView.test.tsx › always renders a polite status region

### Checks (actual output summary)
- typecheck: `pnpm typecheck && pnpm check:layers` exit 0; "check-layers: 1340 files, no violations"
- format:check: exit 0, "All matched files use the correct format."
- test: exit 0; Test Files 521 passed | 1 skipped (522); Tests 5176 passed | 7 skipped (5183)
- build: exit 0; "Compiled successfully" (run before a test-only fix to open-stream.test.ts)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Per-member stream cap and desiredSize backpressure (SIM-093.4 security review).
- Should room streams also stop on 404.
- Retry-After handling for 429.

### Scope self-check
- Could the diff be smaller? No; hooks carry no tests by plan, pure helpers hold the logic.
- Diff size:  12 files changed, 252 insertions(+), 47 deletions(-) (tracked files; new files extra)

## Attempt 2 (REWORK)

### Files touched
- `src/ui/notifications/NotificationsProvider.tsx` — required because Issue 1 (route/mount effect now `if (gate.current.request()) void refreshCount()`) and Issue 2 (`refresh` and both flush paths use `countThenFirst`).
- `src/ui/notifications/notifications-state.ts` — new pure `countThenFirst(refreshCount, loadFirst, isOpen)`: awaits the count, then loads page 1 only when open.
- `src/ui/notifications/notifications-state.test.ts` — test "countThenFirst: page 1 loads only after the count settles, and only when open".

### Checks
- format:check, typecheck, check:layers, test, build: all exit 0 (build run after the last change).

### Out-of-plan files
None.

### Scope self-check
Only the two review issues were fixed.
