## Attempt 1 — 2026-12-03
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0, "Types generated successfully", tsc clean.
- `pnpm check:layers` — exit 0, "check-layers: 1340 files, no violations".
- `pnpm test` — exit 0, Test Files 521 passed | 1 skipped (522); Tests 5176 passed | 7 skipped (5183). Matches impl-log.
- `pnpm build` — exit 0, "Compiled successfully" (re-run on HEAD after the test-only change).
- `pnpm test:db` / `pnpm schema:check` — not applicable: the diff touches no `src/server/**`, `src/app/api/**`, SQL or `db/**` file.

### Acceptance criteria
- [x] AC1: a notification updates the bell within about a second while visible. Evidence: `open-stream.test.ts` › "dispatches ready and notification signals, also split across chunks". Wiring: `NotificationsProvider.tsx:187` `useMemberEvents(apiFetch, signedIn, { onSignal: refresh, onReady: refresh })` → `refresh` → `refreshCount` (+ `loadFirst` when open). The end-to-end timing is for Ming after merge.
- [x] AC2: a 404 leaves the bell polling with no reconnect; 503 and drops back off. Evidence: `client.test.ts` › "StreamUnavailableError stops for good…" and "503 (plain error) backs off"; `open-stream.test.ts` › "404 throws StreamUnavailableError only when stopOn404…" and "503 and a 200 without body…"; `notifications-state.test.ts` › "pollDelayMs: hidden null, live 180 s, down 60 s". Wiring: `useMemberEvents.ts:34` `stopOn404: true`. The poll effect deps are `[signedIn, refresh, live]` (`NotificationsProvider.tsx:221`). When `live` flips, the cleanup clears the old timer and listeners and `arm()` starts one new chain with the new delay. A stopped stream keeps `live` false, so the 60 s poll stays on.
- [x] AC3: every `ready` refetches the count. Evidence: existing `client.test.ts` › "is live only after ready; ready triggers a refetch every time", plus `onReady: refresh`.
- [x] AC4: hidden tabs hold no member stream. Evidence: existing `client.test.ts` member-kind hide/show tests. `useMemberEvents.ts:45` registers `visibilitychange` → `client.visibilityChanged`, the same as `useRoomEvents`.
- [x] AC5 (scope): polite live region. Evidence: `NotificationBellView.test.tsx` › "always renders a polite status region…"; `arrivalDelta` and `announce` copy tests. The region renders outside the panel conditional (`NotificationBellView.tsx:218`). No announcement on first load: `baseline` is false until the first applied count (`NotificationsProvider.tsx:145-146`), and it is reset on a `signedIn` change. Rollbacks restore the shown count before the closing `refreshCount` (`:253`, `:299`), so they are not announced. One exception is Issue 1.
- [ ] AC6 (race fix): a refetch never flips a row just marked read back to unread, and the count does not flicker. The `keepRead` merge is correct (`notifications-state.ts:83-92`: it keeps the local `readAt` only when the prev row was read locally and the id is still in the set; failed ids leave the set before the rollback, `:249`, `:297`). Tests: `mergeFirstPage keepRead…` and `createRefreshGate…`. Gate begin/end are balanced: `end()` runs before the `mounted` check, and `api.*` never throws (`notifications-api.ts:42`), so the gate cannot stay stuck. FAILED, though, because the route trigger skips the gate (Issue 1).
- [x] AC7: room stream behaviour unchanged. `useRoomEvents.ts:39-43` calls `openEventStream({apiFetch, url, parseKind: kindOf})` with `stopOn404` off. The moved body matches the old one line for line: same headers and signal, same non-200 cancel and `Error(\`events_${status}\`)`, same dispatch. The only addition is the `finally` reader cancel, which does nothing after `done` or abort. Deps and handlers are untouched, and the existing check-in/client tests pass.

Ming verification after merge (carry into the PR):
1. Approve a seat request as Manager; the requester's bell rises within about a second, with no reload.
2. DevTools Network: exactly one pending `/api/me/events` per visible tab. Hiding the tab cancels it; showing the tab reopens it.
3. A screen reader or the accessibility pane announces "1 new notification".
4. `X-Accel-Buffering: no` holds through the real proxy (signal not buffered).

### Issues
#### Issue 1 — 🔴 blocker — correctness / plan deviation (refresh gate)
- **Where**: `src/ui/notifications/NotificationsProvider.tsx:189-191` (route/mount effect); the comment at `:180` claims otherwise.
- **Expected**: plan Approach step 7 says "Every external trigger goes through it: the route/mount effect (l. 146-148), the poll tick, `onFocus`, `onVisibility` …". Any refresh that runs while a mark-read or mark-all batch is in flight must be deferred by the gate.
- **Actual**: the route effect still calls `void refreshCount()` directly. This path is a likely one: the user opens the panel, which starts the mark-read batch (up to 4 concurrent requests per chunk), then clicks a notification row. `pathname` changes, `NotificationBell.tsx:21` closes the panel, and the provider's route effect fires `refreshCount` while the batch is still running. It takes a newer `seq` than the batch's `setUnread`, so it is applied. When the server has not yet processed every mark, it returns a count above the shown one. That causes the count flicker the gate exists to stop. Worse, `arrivalDelta` turns it into a false "N new notifications" announcement. impl-log says "Out-of-plan files: None" and records no deviation, and the `refresh` doc comment says the route goes through the gate, which is not true.
- **Fix instruction**: make the route/mount effect go through the gate. The minimal form is `useEffect(() => { if (gate.current.request()) void refreshCount(); }, [refreshCount, pathname]);`. A deferred request then makes `end()` return true, and the batch's closing `refreshCount` (+ `loadFirst` when open) covers it. Calling `refresh()` there also works, but it adds a `loadFirst` on route changes while the panel is still marked open. Leave the comment at `:180` accurate.

#### Issue 2 — 🟡 should-fix — announcement lost while the panel is open
- **Where**: `src/ui/notifications/NotificationsProvider.tsx:181-185` (`refresh`).
- **Expected**: plan "Specialist input used", Rec. 6: the provider "announces on any server count increase after the first baseline, whether the panel is open or closed".
- **Actual**: when the panel is open, a signal fires `refreshCount` and `loadFirst` at the same time. If `loadFirst` resolves first, the new unread row is auto-marked: the mark-on-open effect calls `setUnread`, which bumps `seq`. The in-flight count response is then dropped (`seq.current !== mine`). The batch's closing `refreshCount` then sees no rise, because the row is already marked. The arrival is never announced, so whether an announcement happens with the panel open depends on which response arrives first.
- **Fix instruction**: in `refresh`, load page 1 after the count has settled, e.g. `void refreshCount().then(() => { if (latest.current.open) void loadFirst(); });`. Make the same change at the deferred flush paths (`:255-256`, `:301-302`) so the order is the same everywhere.

### Rules (CLAUDE.md)
No violations found.
- R1: `open-stream.ts` imports only lib; the ui files import lib through `@/`; `check:layers` is clean.
- R3: no config.
- R4: every changed file is in the plan's file list.
- R5: the new pure logic has tests.
- R6/R7: not applicable (client only).
- D36: copy is in `src/ui/copy/notifications.ts`.

### Blockers from review agents
None. No review trigger path changed.

### Nits (do not block)
- `useMemberEvents.ts` copies the `useRoomEvents` client wiring (timers, visibility listener) line for line. A shared `useEventsClient` could come later; not needed now.

### Follow-ups (out of scope)
- Per-member stream cap and `desiredSize` backpressure (SIM-093.4 security review).
- Should room streams also stop on 404.
- `Retry-After` handling for 429.
- If an org switch keeps the same `apiFetch` and session, a 404-stopped member stream stays stopped until reload (plan Assumptions).
