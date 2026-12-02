## Attempt 1 — 2026-12-02

### Files touched
| File | Required because |
|---|---|
| src/lib/tab-title.ts, .test.ts | Pure prefix formatting, strip, live-count rule |
| src/lib/shown-room.ts, .test.ts | Stored room beats PRE-01 first room |
| src/ui/shell/ShownRoomProvider.tsx | Shared shown room (sessionStorage, try/catch) |
| src/ui/shell/useTabTitle.ts | Title prefix, 60 s poll off-view / hidden |
| src/ui/shell/FirstRoomResolver.tsx | PRE-01 fallback before the check-in view was opened |
| src/ui/AppShell.tsx | Provider, hook and resolver wired into the shell |
| src/ui/checkin/CheckinPage.tsx | Publishes room, unread and mounted state |
| src/ui/checkin/chat-api.ts, chat-api.test.ts | `limit` query param |

### Tests added / changed
- tab-title.test.ts (formatUnread, withUnreadPrefix, stripUnreadPrefix, isLiveCount), shown-room.test.ts (parseStoredRoom, pickShownRoomId), chat-api.test.ts › list passes limit.
- Deviation: `useTabTitle.test.tsx` NOT written. The repo has no DOM/jsdom or @testing-library (vitest env is node, stack change not allowed), so hooks cannot be rendered. The poll/live decision is extracted to the pure `isLiveCount` and tested. The hook scenarios (polling cadence, 404 fallback, observer) need manual verification.
- `isLiveCount` is in src/lib/tab-title.ts instead of a hook-named function.

### Checks (actual output summary)
- typecheck + check:layers: pass (no violations)
- format:check: all matched files use the correct format
- test: pass (exit 0)
- build: pass (exit 0)
- test:db: not run (no DB change)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Hook tests need a DOM test environment (jsdom + testing-library) if wanted.
- Polled count starts at 0 until the first fetch (brief no-prefix).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: ~+300 lines incl. tests

## Attempt 2 — 2026-12-02 (REWORK, review attempt 1)

### Files touched
| File | Required because |
|---|---|
| src/lib/chat/unread-title-poll.ts, .test.ts | Issue 1+2: injectable controller (60 s cadence, no load while live, count choice, room-change reset) |
| src/lib/shown-room.ts, .test.ts | Issue 1: `resolveFirstRoomId` (PRE-01 first room to id) |
| src/ui/shell/useTabTitle.ts | Thin adapter over the controller |
| src/ui/shell/FirstRoomResolver.tsx | Uses `resolveFirstRoomId` |

### Tests added / changed
- unread-title-poll.test.ts (10): load at once and every 60 s, no duplicate load, no load while live and follows published count, live stops timer, live-to-poll keeps last count, failed/throwing load keeps count, not_found calls onGone and stops, null room, room change resets count (Issue 2), late answer after room change/dispose dropped.
- shown-room.test.ts › resolveFirstRoomId (seat room, noSeat, not offered, not ready).
- The plan's hook-test rows are replaced by these node-environment tests (no DOM environment, no stack change). `isLiveCount` remains.

### Checks
- format:check, typecheck, check:layers (1217 files, no violations), test, build: all exit 0
- test:db: not run (no DB change)

### Out-of-plan files
None beyond the new lib files above (same feature).

### Follow-ups
- Review nits not done (setRoom persistence, one-cycle publish, visibility refetch).

### Scope self-check
- Smaller diff possible? No; the logic only moved out of the hooks.
