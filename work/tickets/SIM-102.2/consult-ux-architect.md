# Consult — ux-architect (SIM-102.2)

SIM-102.2 consult (read-only; read the ticket, D105/D106, spec PRE-08 and POR-04, and the push, CSP, Profile and check-in code).

## Findings

**Server half (SIM-102.1) is already in the tree.**
- Payload (`src/lib/push/payload.ts`): `{v:1, type:"chat_mention", org, roomId, roomName, messageId, sender, body}`. Body is already cut to 80 code points. It carries **no room code**.
- Routes, both `tier: "user"`:
  - `GET /api/me/push/key` returns `{enabled, publicKey}`, or `enabled:false` when push is off.
  - `PUT /api/me/push/subscription` takes `{endpoint, keys:{p256dh,auth}, userAgent?}`. It returns 409 `push_disabled` when the server has push off. It returns 422 `push_service_not_allowed` for a host outside the allow-list (FCM, Mozilla, Apple, WNS).
  - `DELETE /api/me/push/subscription` takes `{endpoint}`.
- The client must send `sub.toJSON()` (keys as base64url), not the raw `PushSubscription`.

**CSP and headers (High path).**
- `buildCsp` in `src/lib/security/headers.ts` has `default-src 'self'` and `script-src 'self' 'nonce-…' 'strict-dynamic' …`. It has no `worker-src` or `manifest-src`.
- With `'strict-dynamic'`, browsers ignore `'self'` in `script-src`. Because `worker-src` falls back to `script-src`, the worker would be blocked. An explicit `worker-src 'self'` is required.
- `manifest-src` falls back to `default-src 'self'`, so it is fine. An explicit `manifest-src 'self'` is optional.
- The CSP is built only in `src/proxy.ts`, so there is no `next.config` change for it. `next.config.ts` holds only the static headers.
- `scripts/check-headers.mjs` (`checkDocumentCsp`) and `scripts/check-headers.test.ts` do not assert `worker-src`. Add an assertion for it.
- The proxy matcher excludes only `api/`, `_next/static`, `_next/image` and `favicon.ico`.
  - So `/sw.js` and `/manifest.webmanifest` would go through the proxy and get a nonce CSP. This is harmless but wasteful.
  - Consider excluding them from the matcher. That is also a High-path edit.
- `public/` holds only `.gitkeep` (plus `public/sprites` per the pack script). `src/app/icon.svg` is the only icon.
- Chrome fetches the worker script with `Service-Worker-Allowed` and `Cache-Control` rules. `/sw.js` should be served `Cache-Control: no-cache` (via `next.config` `headers()`, a High path), or Next's default static caching can delay worker updates. Check this when you implement.

**Profile tab.**
- `src/ui/portal/ProfileTabView.tsx` is a pure layout. Left column: `PersonalInfoCard` and `MembershipCard`. Right column: the optional `character` card.
- Copy sits in `src/ui/copy/portal.ts` (`portalCopy.profile`).
- A "Push notifications" card fits as a new `ProfileTabView` slot (a prop such as `push: ReactNode`), like `photo` and `character`.
  - Use a stateful `PushCard` container plus a pure view, as with `ProfilePhotoSection`.
  - Do not put it inside the save/cancel footer form. It is a separate immediate action, not part of the name edit.
- `src/ui/copy/no-literals.test.ts` guards against UI literals, so all strings go in copy.

**Check-in page and chat panel.**
- `CheckinPage.tsx` holds the side-panel tab in local state: `useState<SidePanelTab>("chat")`. Chat is the default, but there is **no URL parameter for the tab**.
- Room selection is `?room=<code>`, validated by `roomCodeFromQuery` (`QUERY_ROOM_RE`). The shown room id is also kept in `sessionStorage` (`SHOWN_ROOM_KEY`, `ShownRoomProvider`).
- `useChatPanel` already tracks `visibilityState`. `useChatPoll` and `useRoomEvents` use `document.visibilityState`.
- No push code exists under `src/ui` yet.

**The suppress rule needs a client to worker channel.**
- The worker cannot read sessionStorage or React state. It can only use `clients.matchAll({type:"window"})` and each client's `visibilityState`, `focused` and `url`.
- The URL does not prove the Chat tab is open, and `?room=` is a code, not an id.
- Recommended design: each window publishes `{roomId, chatVisible}` to the worker, or answers a worker query.
  - Option A: the worker `postMessage`s every window client and awaits replies on a MessageChannel with a short timeout (about 300 ms). A reply of `chatVisible && roomId === payload.roomId && visible` means suppress.
  - Option B: the page posts state to the worker on change. This is stale-prone because the worker can be killed and restarted.
  - Option A is sturdier.
- Publishing "chat visible" means: the check-in view is mounted, the Chat tab is active, the document is visible, and the shown room id equals the payload room id.
- Chrome and Firefox allow silent pushes only when `userVisibleOnly` holds and a notification is shown. Chrome may show a generic "site updated in the background" notification if `push` returns without `showNotification`. Firefox counts such silent pushes and can revoke the subscription.
  - So suppression is a real risk. Chrome tolerates it only when a visible, focused client exists.
  - Accepted workaround: if suppressing, require a window client with `visibilityState === "visible"`, which is exactly the D106 rule. Document the risk, and test it manually on Firefox and Safari.
  - iOS is stricter, and Safari penalises silent pushes. On iOS, never suppress unless a visible client confirms.

**Click handling and routing.**
- The check-in URL needs a room code, but the payload has only `roomId` and `roomName`. This is a gap. Options:
  - (a) Add `roomCode` to the payload (SIM-102.1 follow-up; the payload is `v:1` and extra fields are harmless).
  - (b) Let the check-in page accept `?roomId=<uuid>`.
  - (c) Open `/?room=…` after the page resolves the code from the id.
  - Recommend (a) plus a `tab=chat` query. This touches SIM-102.1 and `buildMentionPayload`, so the planner decides whether it is a rework of 102.1 or part of this ticket.
- The check-in view's default tab is already Chat, so `tab=chat` may be unnecessary if a fresh page load defaults to Chat. Verify an already-open tab switches to Chat. Use `client.focus()` plus `postMessage({type:"open_chat", roomId})`, and have the page call `setRoom` and `setTab("chat")` (a new listener in `CheckinPage` or a shell hook).
- Org: the payload has `org`. A user signed in to another org will land on the wrong org. Normal sign-in applies. Decide what happens on an org mismatch (see open questions).
- Notification `tag`: use `room:<roomId>` with `renotify`, so a flood of mentions collapses per room.
- Do not put the message body or other data in the URL.

**Service worker and Next.**
- Plain `public/sw.js`, not TypeScript, and with no build step.
- R1 and the layers check do not apply to `public/`. The worker cannot import `@/lib`, so the payload to title/body/URL mapping and the suppress decision will be duplicated. The test plan lists both as unit tests.
  - Recommended: write the pure logic in `src/lib/push/` as TS (with Vitest tests), and also ship a hand-written copy in `sw.js`, with a test that loads `sw.js` into a stub global scope.
  - Alternatives: generate `sw.js` from the TS at build time, or `importScripts` a plain `.js` module tested directly.
  - Pick one in the plan and keep the logic small.
- Registration: `navigator.serviceWorker.register("/sw.js", {scope:"/", updateViaCache:"none"})`.
  - Register only after the user opts in, or on app load if already granted.
  - The worker must never call `fetch` or the cache API (no caching, per acceptance criteria and §9).
  - A test should assert `sw.js` contains no `fetch` listener and no `caches`.
- The worker keeps no token (ticket notes). `pushsubscriptionchange` can't re-subscribe without a token, so skip it. The page re-syncs on the next open (compare `getSubscription()` with the server on Profile open or app load).

**Manifest and iOS.**
- Add `src/app/manifest.ts` (Next metadata route) or `public/manifest.webmanifest`. Fields: name, short_name, `start_url: "/"`, `display: "standalone"`, theme and background colours, icons.
- Icons: PNG 192 and 512 (plus maskable) and a 180 px apple-touch-icon, via `metadata.icons` or `src/app/apple-icon.png`. The existing `icon.svg` is not enough for iOS. PNG assets must be created; check `docs/art` for a logo source.
- iOS Web Push works only for Home Screen web apps (16.4+). The control must detect iOS in a browser tab (not `display-mode: standalone`) and show the "Add to Home Screen" explanation instead of a permission request.
- `Notification.requestPermission` must be called from a user gesture (the toggle click).

**Opt-in state machine.**
- States: `unsupported` (no `serviceWorker`, `PushManager` or `Notification`), `ios_needs_homescreen`, `server_off` (key route says `enabled:false`), `denied`, `off` (permission default, or granted without a subscription), `on`, `busy` and `error`.
- A subscription belongs to the browser. "On" means a local `getSubscription()` exists, and ideally that it matches the server.
- Turning off: `DELETE` first, then `subscription.unsubscribe()`. If the DELETE fails, keep the local subscription and show an error. The reverse order risks an orphaned server row that cannot be removed without the endpoint.
- Turning on: fetch the key, then `requestPermission`, then `subscribe({userVisibleOnly:true, applicationServerKey})`, then `PUT`.
  - On PUT failure, unsubscribe locally and show the error. 409 `push_disabled` shows "not available".
  - Deactivated or changed VAPID key: `subscribe` throws `InvalidStateError` when an existing subscription has a different key. Unsubscribe and retry once.
- These transitions are a pure reducer or function in `src/ui/push/` or `src/lib/push/`, unit tested as the test plan lists.
- API calls go through the `apiFetch` already used elsewhere (R7 re-send is safe for these idempotent routes).

**One-time chat hint.**
- Store a dismissed flag in localStorage under a new key (per browser, as D106 says "once per browser").
- Show it only if the state is `off` (supported and not denied, with the server enabled), never when already on, denied or unsupported.
- Placement: in or above the `RoomChat` panel. It links to the Profile tab (`/portal?tab=profile`; D74 uses `?tab=seat`) or offers a direct "Turn on" button.
- Should enabling from the hint be possible, or link-only? The spec says "a one-time hint". A direct enable button is better UX but doubles the permission-flow surface. Recommend link plus dismiss.
- Dismissing should also be recorded when the user follows the link.

## Recommendations (each tied to an acceptance criterion)
1. AC1 (Profile control): add a `PushCard` slot to `ProfileTabView` with a pure state reducer. Cover every state with a clear text label, not colour alone. A denied or unsupported browser shows copy and the app keeps working. Wrap all browser API access in try/catch.
2. AC2 (notification content): the title is `roomName`; the body is `sender: body`. Add `tag`, `data.url`, an icon and a badge. Open the URL with `clients.openWindow`. Prefer the payload `roomCode`.
3. AC3 (suppress): use the worker-queries-windows approach (Option A) with a short timeout. The default on timeout or no reply is to show the notification. Add a `usePushPresence` hook in the check-in feature.
4. AC4 (hint): localStorage flag, with a unit test for the show conditions.
5. AC5 (CSP and no caching): add `worker-src 'self'` and `manifest-src 'self'` to `buildCsp`. Update `scripts/check-headers.mjs`, `scripts/check-headers.test.ts` and `src/lib/security/headers.test.ts`, if present. Exclude `/sw.js` and the manifest from the proxy matcher (or accept the CSP on them). Serve `/sw.js` with `Cache-Control: no-cache`. Add a test that `sw.js` has no fetch or caches use.
6. AC6 (manifest): `manifest.ts` plus PNG icons. Put the iOS explanation in the opt-in copy (`src/ui/copy/portal.ts` or a new `src/ui/copy/push.ts`).
7. Because this edits CSP, the proxy and possibly `next.config.ts`, the plan needs the High-path plan-approval gate, which the ticket already has.
8. Keep `.claude/loop.config.md` Checks and `.env.example` untouched. No new env var is needed here (the VAPID public key comes from the key route).
9. R4: leave `pushsubscriptionchange` re-subscribe, per-room mute and offline support to follow-ups.

## Risks
- **Silent push penalty.** Suppressing a notification can cause Chrome's generic "updated in the background" notice, a Firefox quota hit and subscription revocation, or Safari revocation. Mitigate by suppressing only when a visible, focused simap client confirms the room chat, and by testing Firefox and Safari manually.
- **Worker and page logic drift** (duplicated mapping and suppress code). Mitigate with shared tests that run the real `sw.js`.
- **Worker update lag** if `sw.js` is cached. Mitigate with `no-cache` and `updateViaCache:"none"`.
- **CSP regression.** Adding `worker-src` is low risk, but the check-headers script and tests must change. Any header edit is a High path.
- **Cross-org click.** A click for org A while signed in to org B opens the wrong org's room (the room id would 404 or mismatch).
- **Payload gap**: no room code, so the click URL cannot be built without a 102.1 change or a new lookup.
- **Auth redirect.** A closed browser opens `/` and goes through sign-in. The room target must survive the redirect (does the sign-in flow keep `?room=` or a return path?).
- **Permission prompt UX.** Calling `requestPermission` without a gesture is blocked, and a denied state can only be reversed in browser settings. The copy must say so.
- **iOS** needs Home Screen install, can't be tested in CI, and has quirks (permission is only available inside the installed app).
- **Stale subscription state.** A browser can hold a subscription the server deleted (410) or the reverse. Re-sync on opening Profile.

## Open questions (for the planner or Ming)
1. Payload room code: add `roomCode` to the payload (change SIM-102.1) or support `?roomId=` on the check-in view? Which way?
2. Should the notification click work across orgs? If the token's org differs from `payload.org`, show a message, switch org, or ignore?
3. Does the sign-in flow keep `?room=` after a redirect? Check the return-path handling in `src/ui/auth` (`AuthGate`) before committing to the URL design.
4. Does the one-time hint include an enable button, or only a link to Profile? Recommend link plus dismiss.
5. Which logic is shared between worker and page, and how: duplicate with tests, or a generated or imported plain-JS module?
6. Icon assets: is there a logo source for 192/512/maskable and apple-touch PNGs, or should placeholders be generated (Ming's art decision)?
7. Should a window that has the room open but a hidden tab (background tab) count as suppressing? D106 says "visible", so no. Confirm.
8. Is a super-admin without a member row able to enable push? The server may reject it (`subscribeOwn`). Check what UI state to show for that tier.

Key files: work/tickets/SIM-102.2/ticket.md, src/lib/security/headers.ts, src/proxy.ts, scripts/check-headers.mjs, src/lib/push/payload.ts, src/app/api/me/push/key/route.ts, src/app/api/me/push/subscription/route.ts, src/ui/portal/ProfileTabView.tsx, src/ui/checkin/CheckinPage.tsx, src/ui/checkin/useChatPanel.ts, src/lib/room-switcher.ts, src/ui/shell/ShownRoomProvider.tsx
