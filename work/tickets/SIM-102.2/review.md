# Review — SIM-102.2

## Attempt 1 — 2026-12-03
Verdict: PASS

Scope: slice 1 of the approved plan (AC1, AC2, AC5, AC6). AC3 (suppression) and AC4 (chat hint) are deferred to a new
ticket by Ming's approved split (M-126, ticket Notes 2026-12-03); not reviewed here.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "Finished in 77ms on 1313 files".
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1257 files, no violations".
- `pnpm test` — exit 0, "Test Files 489 passed | 1 skipped (490); Tests 4839 passed | 7 skipped (4846)". Matches impl-log.
- `pnpm build` — exit 0; route list has `○ /manifest.webmanifest` (static).
- `pnpm test:db` — CI-only; no DB, schema or server change in this diff.

### Acceptance criteria
- [x] AC1 Profile on/off, denied/unsupported states, app keeps working — evidence: `src/lib/push/opt-in.test.ts` › pushStatus table;
  `src/ui/push/push-client.test.ts` › "asks permission before any other call", "denied or dismissed makes no subscription and no request",
  "PUTs endpoint, keys and a capped user agent; registers with scope and no cache", InvalidStateError retry (x2), "a failed PUT drops the
  local subscription and returns the API code", "DELETEs first and only then unsubscribes", "keeps the local subscription when the DELETE
  fails", resync; `src/ui/push/PushCardView.test.tsx` (status texts, toggle only for off/on, `type="button"`, busy, error);
  `src/ui/portal/ProfileTabView.test.tsx` › "renders the push slot under the membership card and hides it when null". Card rendered only
  with a member id (`src/ui/portal/ProfileTab.tsx:215`, `hasLook = memberId !== null` at :120). Browser access only in effects/handlers
  (`src/ui/push/usePushOptIn.ts`). All green. (See Issue 1 for one error path.)
- [x] AC2 Notification shows room, sender, message start; click opens/focuses that room's Chat — evidence:
  `src/ui/push/service-worker.test.ts` (loads real `public/sw.js` in `node:vm`) › maps a valid payload, keeps Vietnamese diacritics,
  caps long text, malformed fallback (title == `shellCopy.brand`), "never builds a URL from payload text", isRoomId agrees with
  roomIdFromQuery, push inside waitUntil (also non-JSON), click: openWindow / focus+ack only / no ack → navigate → openWindow.
  `src/lib/push/open-room.test.ts` (query, wait/go/drop, message validation). Page resolver `src/ui/checkin/CheckinPage.tsx:147-155`
  resolves only against the signed-in org's offered rooms (R6 kept server-side); shell ack in `src/ui/push/usePushOpenRoom.ts`.
- [x] AC5 CSP allows the worker; header tests updated; no caching — evidence: `src/lib/security/headers.ts:40-41` + `headers.test.ts`
  (exact policy, "worker-src and manifest-src are 'self' only"); `scripts/check-headers.mjs:71-72,115-120` + test (missing / `blob:`
  worker-src flagged, CSP on `/sw.js` flagged); `src/proxy.test.ts` (matcher skips `/sw.js`, `/manifest.webmanifest`, `/icons/…`,
  still matches `/checkin`, `/portal`); `service-worker.test.ts` › "does no caching and no network" (no `fetch` listener, no `caches`,
  no `fetch(`). `script-src` unchanged. Static security headers still cover `/:path*` (`next.config.ts:10`, unchanged).
- [x] AC6 Manifest with icons; iOS explanation — evidence: `src/app/manifest.test.ts` (fields; 192/512/maskable files exist with IHDR
  sizes matching `sizes`); build lists `/manifest.webmanifest`; `src/app/layout.tsx:28-31` `appleWebApp`; `opt-in.test.ts` ›
  iosNeedsHomeScreen cases; `PushCardView.test.tsx` › "explains the Home Screen on iOS".
- [ ] AC3, AC4 — deferred to slice 2 (approved split), not in scope of this attempt.

Ming verification after merge (carry into the PR, from plan.md):
- Needs VAPID keys in the environment (M-123); without them the card shows "not available on this server".
- Real delivery and click on Chrome, Firefox, Edge desktop and Android Chrome: turn on in Profile, get @mentioned, see room name and
  "sender: message start", click lands on that room's Chat (also with simap closed and while signed out).
- iOS/iPadOS 16.4+: Safari tab shows the Add to Home Screen text; from the Home Screen app turning on and receiving works; icon looks right.
- Turn off: no more notifications on that browser.

### Scope
- Every product file is in the plan's file list. High paths changed: `src/proxy.ts`, `src/proxy.test.ts` (named in the plan and
  approved under M-126); `src/lib/security/headers.ts` is treated as High by the plan. `next.config.ts` not touched.
- Out-of-plan: `scripts/check-tokens.mjs` (ALLOWLIST entry for `src/app/manifest.ts` literal colours) — justified in impl-log; the
  manifest cannot read CSS tokens. Accepted.
- `work/` bookkeeping files (board, ming-todo M-126, SIM-102.1 ticket state) are orchestrator changes, not product scope.
- No review-trigger path changed (no `src/server/`, auth, migration, `.env.example`, workflow), so no security-review agent run is due.

### Issues
#### Issue 1 — 🟡 should-fix — error path leaves a local subscription after a network failure
- **Where**: `src/ui/push/push-client.ts:107-109` (`enablePush`, PUT step) and test `src/ui/push/push-client.test.ts:98-102`.
- **Expected**: plan.md Tests row "enable: PUT fails → local unsubscribe, returns the API code | e.g. 409 …, 422 …, network error"
  and Approach 4 ("If the PUT fails, `sub.unsubscribe()`"): a rejected `apiFetch` also drops the new browser subscription.
- **Actual**: when `apiFetch` rejects, `putSubscription` throws, the outer `catch` returns `push_failed` and `sub.unsubscribe()` is never
  called. The browser keeps a subscription the server does not know; the card shows "Off", and the next Profile mount's `resyncPush`
  silently PUTs it and the card flips to "On". The test only asserts the return code.
- **Fix instruction**: in `enablePush`, wrap the `putSubscription(deps, sub)` call in try/catch; on a throw call
  `await sub.unsubscribe().catch(() => false)` and return `fail("push_failed")`. In the "a network error is an error, not a throw" test,
  also assert `sub.unsubscribe` was called. Not a blocker (a later resync makes the state consistent and the user had asked for "on");
  fix in this PR if a rework happens for another reason, otherwise as a follow-up.

### Rules (CLAUDE.md)
No violations found. R1: `src/lib/push/*` pure; `src/ui/push/*` imports lib and ui only; `src/app/manifest.ts` imports `@/ui/copy/shell`
(pages → ui allowed); `check:layers` green. R3: no new env, no secrets (public key from the key route). R4: no SIM-102.1 file changed.
R5: new logic has tests. R6/R7: no server or route change. D36: copy in `src/ui/copy/push.ts`.

### Blockers from review agents
None (no review agent triggered).

### Nits (do not block)
- `src/proxy.ts:26`: `sw.js` and `manifest.webmanifest` in the lookahead have unescaped dots and no end anchor, so any path starting with
  e.g. `/swXjs` would also skip the proxy. Same style as the existing `favicon.ico`; harmless today.
- `src/ui/checkin/CheckinPage.tsx:147-155`: if the rooms load ends in an error, `?roomId=` stays in the URL (target stays `wait`).
  Harmless; the room shown is the normal default.
- `public/sw.js` `openRoom`: a fallback notification (no valid room id) navigates an open tab to `/checkin`, and an acked click
  `router.push`es away from the current page (e.g. unsaved Profile edits). Inherent to "focus and open the room"; worth noting for UX.
- `work/backlog.md` changed on the ticket branch (board rule says main only); orchestrator bookkeeping, mention to Ming if it conflicts.

### Follow-ups (out of scope)
- Slice 2 ticket: AC3 suppression + AC4 one-time chat hint (approved split).
- `pushsubscriptionchange` handling; monochrome Android `badge` icon; message on an other-org click (all listed in impl-log).
