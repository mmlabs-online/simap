## Attempt 1 — 2026-12-02
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1215 files, no violations"
- `pnpm test` — exit 0, "Test Files 471 passed | 1 skipped (472); Tests 4676 passed | 7 skipped (4683)"
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI-only; no DB change in this diff)

Matches the impl-log claims.

### Acceptance criteria
- [x] 1. "(n) <page title>", no prefix at 0 — evidence: `src/lib/tab-title.test.ts › formatUnread`, `› withUnreadPrefix keeps base`, `› stripUnreadPrefix` (pass); applied in `src/ui/shell/useTabTitle.ts:52-55`.
- [x] 2. Every signed-in page — evidence (code trace): `useTabTitle()` in `ShellWithBadge` (`src/ui/AppShell.tsx:27`), and `AppShell` wraps every `(app)` page (`src/app/(app)/layout.tsx`). The planned hook test is missing, but wiring is verifiable by reading; Ming checks it in the browser (below).
- [~] 3. Shown room only; no room means no prefix — `src/lib/shown-room.test.ts` covers only `parseStoredRoom` and a one-line `??` (`pickShownRoomId`). The real PRE-01 resolution (first-room code to id via `offeredRooms`, noSeat gives null, `FirstRoomResolver.tsx:32-42`) and the stale-room fallback (`useTabTitle.ts:38`) have no test. See Issue 1.
- [ ] 4. Follows chat updates on the visible check-in view; 60 s refresh elsewhere and while hidden — FAILED, see Issue 1. Only `isLiveCount` (a 3-term boolean) is tested. The 60 s cadence, the "no poll while live" rule, failure handling and the 404 fallback have no evidence.
- [x] 5. Reading the chat clears the prefix — evidence (code trace): `markRead` commits `unread: 0` (`src/ui/checkin/useRoomChat.ts:176`), so `chatPanel.unread` becomes undefined (`useChatPanel.ts:180`), `CheckinPage.tsx:149` publishes 0, and `useTabTitle.ts:50` uses it while live. Ming verifies this manually.
- [x] 6. Above 99 shows (99+) — evidence: `tab-title.test.ts › formatUnread` (99 → "(99) ", 100/5000 → "(99+) ").

### Issues
#### Issue 1 — 🔴 blocker — R5: new polling and room-resolution logic has no tests
- **Where**: `src/ui/shell/useTabTitle.ts:32-48` (poll loop, 404 → `setRoom(null)`, keep last count on failure, no request without a room); `src/ui/shell/useTabTitle.ts:50` (count source); `src/ui/shell/FirstRoomResolver.tsx:32-42` (PRE-01 code → room id).
- **Expected**: The plan's verification for criteria 3 and 4 depended on about 10 hook tests. The implementer is right that the repo has no DOM environment and that adding jsdom is a stack change. But the repo already keeps hook logic testable in the node environment: `createPoller` in `src/lib/presence/poll.ts` (timers, visibility and load injected; tested in `poll.test.ts`, driven by `useChatPoll.ts:40-57`), `acceptController.ts`, `request-badge.ts`, `requests-state.ts`. The missing DOM environment does not excuse the gap: the same logic can be extracted and tested the same way. `isLiveCount` alone does not meet R5 for this ticket.
- **Actual**: The cadence, the live/poll switch, the stale-room fallback, error tolerance and first-room resolution are inline in hooks with no test. Criterion 4 has no evidence.
- **Fix instruction**:
  1. Move the count fetch loop into a pure, injectable controller (for example `src/lib/chat/unread-title-poll.ts`, or reuse `createPoller` with a fixed `delay: () => 60_000` that ignores visibility). Inject `load(roomId)`, `setTimer`/`clearTimer`, `onCount` and `onGone`. Keep `useTabTitle` a thin adapter.
  2. Test it with injected or fake timers: it loads at once and then every 60 s while not live, including while hidden. It makes no load while live. A failed load keeps the last count. `not_found` calls `onGone` and stops. Room `null` makes no load. A dispose or room change during an in-flight load drops the late answer.
  3. Extract the count choice (`roomId === null ? 0 : live ? unread ?? 0 : polled`) into a tested pure function, or fold it into the controller.
  4. Extract the first-room resolution in `FirstRoomResolver.tsx:32-42` into a pure function in `src/lib` (inputs: my seats, my presence, rooms; output: room id or null) and test it: seat room resolves to its id; noSeat gives null; first room not in `offeredRooms` (disabled or hidden) gives null; not ready gives null.
  5. Update `impl-log.md` "Tests added" and note that the plan's hook-test rows were replaced by these tests.

#### Issue 2 — 🟡 should-fix — Stale count shown after a room change or a live-to-poll switch
- **Where**: `src/ui/shell/useTabTitle.ts:21` and `:50`
- **Expected**: The title shows no count from another room, and no count older than the last known one.
- **Actual**: `polled` is never reset. After `setRoom` / `publish` moves to a different room, or when leaving the check-in view (live → poll), the title shows the old `polled` value (another room's count, or one minutes old) until the first fetch returns.
- **Fix instruction**: Reset the polled count when the room changes: seed it from the last published `unread` when leaving live mode for the same room, otherwise reset to 0. Do this inside the controller from Issue 1 and cover it with a test.

### Rules (CLAUDE.md)
No violations found. R1: the new ui files import only ui and `@/lib`, and the lib files import nothing (check:layers green). R3: no config. R4: every changed file is in the plan. The only change from the plan is a missing test file plus `isLiveCount`, which the impl-log declares. R6/R7: no server or API change; reuses the org-scoped `GET /api/rooms/:id/chat?limit=1`, which only reads (no write in the list path).

### Blockers from review agents
None (no security trigger path in the diff).

### Nits (do not block)
- `ShownRoomProvider.setRoom` writes the PRE-01 fallback to sessionStorage (`ShownRoomProvider.tsx:76`). After a reload the first room then counts as "last shown on the check-in view" (spec wording), even if presence changed since. Consider persisting only on `publish`.
- On the room-change render, `CheckinPage.tsx:149` can publish the previous room's `unread` with the new `roomId` before `useRoomChat` resets to loading. It lasts one effect cycle; a guard on `chat.roomId === roomId` would remove it.
- Plan step 4 said to fetch at once "on becoming visible". The hook does not refetch on `visibilitychange` when `live` does not change, for example when the tab returns to a non-check-in page. The spec only requires 60 s, so this is not a blocker.
- For noSeat members, `FirstRoomResolver` stays mounted. Its three hooks fetch once and do not poll, which is acceptable.

### Ming verification after merge (no browser in this session)
1. On `/seats` (or any non-check-in page) with unread messages in your shown room: the tab title reads "(n) simap". On a room with none, it reads "simap".
2. Second account posts in the shown room while tab A is on `/devices` and in the background: within about 60 s tab A's title becomes "(1) simap".
3. On the visible check-in view, a new message updates the title at the chat's own speed (stream/poll), not after 60 s. Opening the Chat tab and reading clears the prefix at once.
4. Switch rooms on the check-in view (`?room=`), then go to another page: the title follows the last shown room, not the first room.
5. In a fresh tab that never opened the check-in view: the count is the PRE-01 first room's. With no seat and no presence: no prefix and no chat requests (DevTools Network).
6. More than 99 unread (seed data): "(99+) simap".
7. A super-admin (D86) never sees a prefix.
8. Navigating between pages never shows a double prefix such as "(1) (1) simap", and signing out restores "simap".

### Follow-ups (out of scope)
- A DOM test environment (jsdom + Testing Library) for hook tests would be a stack decision for Ming (D2), not part of this ticket.

## Attempt 2 — 2026-12-02
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1217 files, no violations"
- `pnpm test` — exit 0, "Test Files 472 passed | 1 skipped (473); Tests 4690 passed | 7 skipped (4697)"
- `pnpm build` — exit 0
- Ticket test files alone (`unread-title-poll`, `shown-room`, `tab-title`): 3 files, 20 tests passed
- `pnpm test:db` — not run (CI-only; no DB change in this diff)

Matches the impl-log attempt-2 claims.

### Attempt-1 issues
- Issue 1 (🔴 R5): resolved. The poll loop is now the injectable controller `createUnreadTitlePoll` in `src/lib/chat/unread-title-poll.ts`, and `useTabTitle.ts` is a thin adapter. `unread-title-poll.test.ts` has 10 tests covering: immediate load then a 60 s timer, no duplicate load, no load while live, live stops the timer, failed or throwing load keeps the count and retries, `not_found` leads to `onGone` and stop, room null makes no load, and a late answer after a room change or dispose is dropped. The count choice is folded into the controller. First-room resolution moved to `resolveFirstRoomId` (`src/lib/shown-room.ts:176-189`), tested for seat room, noSeat, not offered and not ready. `FirstRoomResolver.tsx` uses it. impl-log records that these tests replace the plan's hook-test rows.
- Issue 2 (🟡): resolved. A room change calls `setCount(0)` (`unread-title-poll.ts:62-66`). Live to poll on the same room keeps the last live count until the first load returns (`:68-76`). Tests: "a room change resets the count…" and "live to poll on the same room keeps the last live count".

### Acceptance criteria
- [x] 1. "(n) <page title>", no prefix at 0 — `tab-title.test.ts` (pass); applied in `useTabTitle.ts:140-153`.
- [x] 2. Every signed-in page — code trace as in attempt 1 (`AppShell` wraps every `(app)` page). Ming checks it in the browser.
- [x] 3. Shown room only; no room means no prefix — `shown-room.test.ts › pickShownRoomId`, `› resolveFirstRoomId` (4 cases); `unread-title-poll.test.ts › room null makes no load and shows 0`; stale room via `not_found` leads to `onGone` and `setRoom(null)` (`useTabTitle.ts:127`), tested.
- [x] 4. Live on the visible check-in view; 60 s elsewhere and while hidden — `unread-title-poll.test.ts` (cadence, live switch, failures); `isLiveCount` tested in `tab-title.test.ts`. Hidden leads to `live=false` leads to polling (`isLiveCount` + controller).
- [x] 5. Reading clears the prefix — code trace as in attempt 1; the controller follows the published count while live (tested). Ming verifies this manually.
- [x] 6. Above 99 shows (99+) — `tab-title.test.ts › formatUnread`.

### Scope
The changed files are in the plan, plus `src/lib/chat/unread-title-poll.ts` and its test. impl-log declares them as the attempt-1 fix, so they are justified. No High path touched.

### Rules (CLAUDE.md)
No violations. R1: the new lib files import only `@/lib` (check:layers green). R3, R6, R7: no config, server or API change. R5: the new logic has tests.

### Blockers from review agents
None (no security trigger path in the diff).

### Nits (do not block)
- `useTabTitle.ts:116-138`: if `chatApi` or `setRoom` ever changed identity, a new controller would be created, but the `update` effect (deps `[roomId, live, unread]`) would not re-run, so the new controller would stay idle. Both are stable today: `apiFetch` comes from the gate's one-time runtime and `setRoom` is a `useCallback` with no deps. Adding `chatApi` and `setRoom` to the update effect deps, or calling `update` right after creation, would remove the hazard.
- After `onGone`, `polling` stays true in the controller until the room changes. This is harmless because `onGone` sets the room to null, but `stop()` there would be clearer.
- The attempt-1 nits are still open by choice (impl-log Follow-ups): sessionStorage write in `setRoom`, the one-cycle publish on a room change, and no refetch on `visibilitychange`.

### Ming verification after merge (no browser in this session)
1. On `/seats` (or any non-check-in page) with unread messages in your shown room: the tab title reads "(n) simap". On a room with none, it reads "simap".
2. Second account posts in the shown room while tab A is on `/devices` and in the background: within about 60 s tab A's title becomes "(1) simap".
3. On the visible check-in view, a new message updates the title at the chat's own speed (stream/poll), not after 60 s. Opening the Chat tab and reading clears the prefix at once.
4. Switch rooms on the check-in view (`?room=`), then go to another page: the title follows the last shown room, not the first room, and never shows the previous room's count.
5. In a fresh tab that never opened the check-in view: the count is the PRE-01 first room's. With no seat and no presence: no prefix and no chat requests (DevTools Network).
6. More than 99 unread (seed data): "(99+) simap".
7. A super-admin (D86) never sees a prefix.
8. Navigating between pages never shows a double prefix such as "(1) (1) simap", and signing out restores "simap".

### Follow-ups (out of scope)
- A DOM test environment (jsdom + Testing Library) for hook tests would be a stack decision for Ming (D2).
