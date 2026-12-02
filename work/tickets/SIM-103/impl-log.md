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
