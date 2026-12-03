## Attempt 1 — 2026-12-03
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1265 files, no violations"
- `pnpm test` — exit 0, "Test Files 492 passed | 1 skipped (493); Tests 4862 passed | 7 skipped (4869)" (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI-only; no DB or server change in this ticket)
- Ticket tests alone (`pnpm vitest run src/ui/push src/lib/push src/ui/checkin/RoomChat.test.tsx`): 11 files, 124 tests passed.

### Acceptance criteria
- [x] AC1 No notification when a visible tab shows that room's chat; hidden tab, other room, other side-panel tab, or no reply still shows — evidence: `public/sw.js:65` `shouldSuppress` requires client `visibilityState === "visible"`, reply type, exact room id, `chatOpen === true`, `visible === true`; `public/sw.js:113` `handlePush`; page side `src/ui/checkin/CheckinPage.tsx:268` (`chatOnScreen` = Chat tab, no welcome card, room view, matching `CheckinView` `state.kind === "room"`), `src/ui/push/usePushPresence.ts`. Tests: `service-worker.test.ts` › `sw.js shouldSuppress` (both cases), `sw.js push presence` › "a visible client on that room's chat: no notification", "hidden client, other room, Online tab, null roomId reply: shown"; `presence.test.ts` › `presenceReply`, `chatOnScreen` — all pass.
- [x] AC2 Worker never waits longer than the timeout; malformed/missing reply means show — evidence: `public/sw.js:79` `askPresence` (one timer, `PRESENCE_TIMEOUT_MS = 300`, closes `port1`, never rejects), `public/sw.js:100` `anyShowsRoom` (parallel asks, shared deadline). Tests: "a silent client: not shown at 250 ms, shown by 350 ms", "two clients, one confirms and one is silent: suppressed within the timeout", "malformed replies show", "postMessage throws, matchAll rejects, no clients: shown", "bad JSON is shown as the generic notification even with a confirming client" — pass.
- [x] AC3 Hint appears once per browser while push is off, can be dismissed; the Profile link also dismisses — evidence: `src/ui/push/ChatPushHint.tsx` (flag read in effect before mounting `usePushOptIn`; the link `onClick` and the "Not now" button share `onDismiss` → `writeHintDismissed` + hide), `src/ui/push/ChatPushHintView.tsx` (link `portalTabHref("/portal","profile")`), slot `src/ui/checkin/RoomChat.tsx:322`, wired at `CheckinPage.tsx:354`. Tests: `hint.test.ts` › read/write; `ChatPushHintView.test.tsx` (href `/portal?tab=profile`, `type="button"` dismiss, aside with label, no live role); `RoomChat.test.tsx` › hint slot before composer, absent in loading/error — pass.
- [x] AC4 Hint never shows when push is on, denied, unsupported or server-disabled; chat works when `localStorage` is unavailable — evidence: `src/lib/push/hint.ts` `showPushHint` true only for `off` + `dismissed === false`; storage getter inside try. Tests: `hint.test.ts` › "showPushHint is true only for off and not dismissed" (all 8 `PushStatus` values), "a throwing getter or getItem -> false", "does not throw when the getter or setItem throws" — pass.
- [x] AC5 Service worker does no caching and has no `fetch` listener — evidence: `service-worker.test.ts` › "does no caching and no network" unchanged and green (listeners exactly activate/install/notificationclick/push); new guard "presence message strings match src/lib/push/presence.ts" — pass.

Ming verification after merge (carry into the PR):
- Real devices with VAPID env, push on, a second member mentioning you: Chat tab of that room visible → no notification on Chrome, Firefox, Edge desktop, Android Chrome, iOS Home Screen app; hidden/minimised tab, another room, or the Online tab → notification shows.
- Firefox and Safari/iOS: after several suppressed pushes the subscription is still active (Profile still "On", a later hidden-tab mention still arrives).
- Hint shows once in the chat panel with push off, stays dismissed after "Not now" or "Open profile", never shows where push is on or blocked.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `src/ui/push/*` imports `@/lib/push/*` and ui only; `src/lib/push/*` imports lib only; `pnpm check:layers` clean. R3: no env or secrets. R4: every product file is in the plan's file list; impl commit `3bb7ac3` touches only planned files plus `impl-log.md`. R5: checks green, new logic tested. R6/R7/R2: no server, schema or route change. D36: copy in `src/ui/copy/push.ts`. No High path changed.

### Blockers from review agents
None.

### Nits (do not block)
- `src/ui/push/usePushPresence.ts:8` writes `latest.current` during render; a discarded concurrent render could leave a stale value for a moment. Updating it in a layout effect would be stricter; impact is a sub-second window and fails at worst towards one suppression or one shown notification.
- `src/ui/push/ChatPushHint.tsx`: the link path also runs the focus move before navigating (logged in impl-log follow-ups); harmless.
- `anyShowsRoom` leaves the other clients' timers running for up to 300 ms after an early `true`; harmless (no side effect, ports closed on settle).
- Branch also carries orchestrator board edits (`work/backlog.md`: SIM-102.2 → MERGED, SIM-102.3 row) from the planning commits, although the board is meant to change only on `main`; not the implementer's change, flagging for the orchestrator.

### Follow-ups (out of scope)
- The click path's `waitForAck` does not close its port (noted in plan and impl-log).
- On phone width a visible tab on the Chat tab suppresses even if the panel is scrolled out of view (plan assumption); an on-screen check (IntersectionObserver) if Ming wants it.
- iOS Safari tab (`ios_home_screen` status) gets no hint; an iOS-specific hint if Ming wants one.
