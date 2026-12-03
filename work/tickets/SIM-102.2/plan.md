Status: READY

# Plan — SIM-102.2: Web Push for chat mentions: service worker, opt-in and click to open the room (slice 1 of 2)

## Scope summary
- D105 (`work/decisions.md`): "Chat mention notifications (SIM-102) use real Web Push: a service worker, per-browser
  opt-in, push subscriptions stored per member (org-scoped) ... iOS needs the site on the Home Screen (manifest)."
- D106: "SIM-102.2 (client: service worker, opt-in, click to open). Defaults: no notification when a visible simap tab
  already shows that room's chat; opt-in in My Portal → Profile plus a one-time chat hint ..."
- Ticket Scope: "A service worker served from the app origin (e.g. `public/sw.js`): `push` shows the notification,
  `notificationclick` focuses an open simap tab or opens one on the check-in view with that room's Chat tab."; "Opt-in
  (D106): a 'Push notifications' control in My Portal → Profile (on/off for this browser, current permission state)
  ... turning off unsubscribes."; "CSP: `worker-src 'self'` (and anything else the worker needs) in the security
  headers."; "iOS/iPadOS: a web app manifest and icons so the site can be added to the Home Screen; the opt-in explains
  that iOS needs this."
- Ticket Technical notes: "The worker keeps no token; the org and room come from the payload; opening the room still
  goes through normal sign-in." Out of scope: "Server storage and sending (SIM-102.1). Offline mode or caching in the
  service worker (non-goal §9). Per-room mute."
- This plan covers **slice 1** (AC 1, 2, 5, 6). Suppression (AC 3) and the one-time chat hint (AC 4) are slice 2, see
  `## Split proposal`.

### The room-code gap (resolved here, client-only)
The SIM-102.1 payload (`src/lib/push/payload.ts:12-21`) is `{v, type, org, roomId, roomName, messageId, sender, body}`:
it has no room code, while the check-in view is addressed by `?room=<code>` (`src/lib/room-switcher.ts:19-35`,
`src/ui/checkin/CheckinPage.tsx:70-71`). **Decision:** do not change SIM-102.1 (server sending is out of scope for
this ticket, and R4). Instead the worker opens `/checkin?roomId=<uuid>`. The check-in page already loads the org's
offered rooms (with `id` and `code`, `CheckinPage.tsx:76-79`). When `?roomId=` is present it resolves the id against
that list, switches to the Chat tab and `router.replace`s to `checkinRoomHref(pathname, code, null)`. If the id is not
among the current org's offered rooms (another org, disabled, deleted), the param is dropped and the normal default
room shows. This also survives a room code rename and keeps org scoping in the server (R6). Ming can still choose the
alternative at plan approval (add `roomCode` to the payload in a SIM-102.1 follow-up). That would change only the
worker's URL builder and the page resolver.

Sign-in keeps the URL: `IdentityGate` shows sign-in "in place (the URL never changes)" (`src/ui/auth/AuthGate.tsx:74-77`),
so `?roomId=` survives a signed-out click.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The Profile control turns push on (asks the browser permission, subscribes via SIM-102.1) and off (unsubscribes); a denied or unsupported browser shows a clear state and the app keeps working. | `src/lib/push/opt-in.test.ts` (status table), `src/ui/push/push-client.test.ts` (enable/disable/resync order and error paths), `src/ui/push/PushCardView.test.tsx` (every status renders its text; toggle buttons are `type="button"`), `ProfileTabView.test.tsx` (slot). Local: `pnpm dev`, My Portal → Profile shows the card. Without VAPID env it shows "not available on this server" and the rest of Profile (name save) still works. Block notifications in site settings and it shows the denied text. |
| 2 | A mention push shows the room name, sender and message start; clicking it opens or focuses simap on that room's Chat tab. | `src/ui/push/service-worker.test.ts` (payload → title/body/tag/url, malformed payloads, click: no client → `openWindow`, acked client → `focus`, no ack → `navigate`, navigate throws → `openWindow`). `src/lib/push/open-room.test.ts` (id parse, resolve to code). Local: Chrome DevTools → Application → Service Workers → "Push" with a JSON payload `{"v":1,"type":"chat_mention","org":"…","roomId":"<seeded room id>","roomName":"…","messageId":"…","sender":"…","body":"…"}` shows the notification. Clicking it focuses the tab and lands on `/checkin?room=<code>` with Chat active. Also open `/checkin?roomId=<seeded room id>` directly: it replaces to `?room=<code>` on the Chat tab. |
| 5 | CSP allows the worker; existing header tests are updated; the service worker does no caching of app or API responses. | `src/lib/security/headers.test.ts` (exact policy now has `worker-src 'self'` and `manifest-src 'self'`). `scripts/check-headers.test.ts` (missing or wrong `worker-src` flagged; `/sw.js` must carry no CSP). `src/proxy.test.ts` (matcher skips `/sw.js`, `/manifest.webmanifest`, `/icons/*`). `service-worker.test.ts`: no `fetch` listener and no `caches` in the source. Local: DevTools console shows no CSP violation when registering. |
| 6 | A manifest with icons is served; on iOS the opt-in explains adding simap to the Home Screen. | `src/app/manifest.test.ts` (fields, icon entries, icon files exist with the stated PNG sizes). `opt-in.test.ts` (`iosNeedsHomeScreen` cases; `ios_home_screen` status wins over `unsupported`). `PushCardView.test.tsx` (Home Screen text for that status). Local: `curl -sI http://127.0.0.1:<port>/manifest.webmanifest` gives 200; the page `<head>` has `<link rel="manifest">` and the `apple-mobile-web-app` meta. |
| 3 | No notification when a visible simap tab already shows that room's chat. | **Slice 2** (see Split proposal). |
| 4 | The one-time chat hint appears once per browser and can be dismissed. | **Slice 2** (see Split proposal). |

## Ming verification after merge
- Needs the VAPID keys set in the environment (SIM-102.1 config). Without them the key route says `enabled:false` and
  the card shows "not available".
- Real delivery and click on Chrome, Firefox and Edge desktop, and Android Chrome: turn on in Profile, get @mentioned
  by another member, see room name, "sender: message start", click and land on that room's Chat (also with simap
  closed, and while signed out: sign in, then the room opens).
- iOS/iPadOS 16.4+: in a Safari tab the card explains Add to Home Screen. From the Home Screen app, turning on and
  receiving works. The Home Screen icon looks right.
- Turn off: no more notifications on that browser.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `public/sw.js` | New classic service worker (plain JS, no imports). Top-level pure functions `notificationFromPayload(data, origin)`, `targetUrl(roomId, origin)`, `isRoomId(s)`. Listeners `install` (`skipWaiting`), `activate` (`clients.claim`), `push`, `notificationclick`. No `fetch` listener, no `caches`. | AC2, AC5 | No (security-relevant, see Approach) |
| `src/lib/push/opt-in.ts` | New pure module: `pushStatus(...)`, `iosNeedsHomeScreen(...)`, `base64UrlToUint8Array(...)`. | AC1, AC6 | No |
| `src/lib/push/open-room.ts` | New pure module: `PUSH_ROOM_PARAM = "roomId"`, `roomIdFromQuery(values)`, `pushRoomTarget(roomId, rooms \| null)`, `openRoomRequest(data)` (validates a worker message). | AC2 | No |
| `src/ui/push/push-client.ts` | New: browser glue with injected deps (`apiFetch`, service worker container, `requestPermission`): `enablePush`, `disablePush`, `resyncPush`, `readPushEnv`. | AC1 | No |
| `src/ui/push/usePushOptIn.ts` | New hook: reads env and key on mount (effects only), resyncs, exposes status, busy, error, `turnOn`, `turnOff`, `retry`. | AC1 | No |
| `src/ui/push/PushCardView.tsx` | New pure card (status text, toggle, iOS text, privacy line, error). | AC1, AC6 | No |
| `src/ui/push/PushCard.tsx` | New container: `usePushOptIn` + `PushCardView`. | AC1 | No |
| `src/ui/push/usePushOpenRoom.ts` | New shell hook: answers the worker's `simap:open-room` message (ack on the port, then `router.push("/checkin?roomId=…")`). | AC2 (focus an open tab) | No |
| `src/ui/copy/push.ts` | New copy (D36). | AC1, AC6 | No |
| `src/ui/portal/ProfileTabView.tsx` | Add `push: ReactNode \| null` slot, rendered in the left column under `MembershipCard` (lines 41-52). | AC1 | No |
| `src/ui/portal/ProfileTab.tsx` | Pass `push={memberId !== null ? <PushCard /> : null}` (around lines 187-199; `memberId` per line 119). | AC1 | No |
| `src/ui/AppShell.tsx` | Call `usePushOpenRoom()` in `ShellWithBadge` (lines 18-27). | AC2 | No |
| `src/ui/checkin/CheckinPage.tsx` | Read `?roomId=` (near lines 70-73). Once `rooms.status === "ready"`, apply `pushRoomTarget` against `offered`: `go` → `setTab("chat")` + `router.replace(checkinRoomHref(pathname, code, null))`; `drop` → `router.replace` without the param. | AC2 | No |
| `src/app/manifest.ts` | New Next metadata route (`/manifest.webmanifest`): name/short_name `shellCopy.brand`, `start_url "/"`, `scope "/"`, `display "standalone"`, `theme_color "#A56540"`, `background_color` (the light surface token value from `src/app/globals.css`), icons 192, 512, maskable 512. | AC6 | No |
| `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/icons/icon-maskable-512.png` | New PNGs rasterised from the rects in `public/brand/simap-icon.svg` (maskable: pin scaled into the central 80 % safe zone on a full-bleed `#A56540`). | AC6 | No |
| `src/app/layout.tsx` | `metadata` (line 28) gains `appleWebApp: { capable: true, title: shellCopy.brand }`. `src/app/apple-icon.png` already gives the apple-touch-icon. | AC6 | No |
| `src/lib/security/headers.ts` | `buildCsp` (lines 32-44): add `"worker-src 'self'"` and `"manifest-src 'self'"`. `script-src` stays untouched. | AC5 | **Yes** (CSP, per ticket) |
| `src/lib/security/headers.test.ts` | Update the exact-policy test (line 10) and add a worker/manifest test. | AC5 | Yes (pairs with above) |
| `src/proxy.ts` | Matcher (line 25): also exclude `sw.js`, `manifest.webmanifest`, `icons/`, so those carry no nonce CSP and stay static. | AC5 | **Yes** (`src/proxy.*`) |
| `src/proxy.test.ts` | Extend the matcher test (lines 20-26). | AC5 | Yes |
| `scripts/check-headers.mjs` | `checkDocumentCsp` (lines 50-74): require `worker-src` to be exactly `'self'`. `runChecks` (lines 112-123): add `/sw.js` and `/manifest.webmanifest` to the no-CSP list (status 200 + static headers). | AC5 | No (security check) |
| `scripts/check-headers.test.ts` | Stub serves `/sw.js` and `/manifest.webmanifest` without CSP; cases for a missing `worker-src` and a CSP on `/sw.js`. | AC5 | No |
| Tests listed below | New test files. | R5 | No |

`next.config.ts` is **not** changed. Worker updates are kept fresh by `register("/sw.js", { updateViaCache: "none" })`.
Next serves `public/` with `max-age=0`, and browsers cap the worker script's HTTP cache at 24 h anyway. The static
security headers already apply to `/:path*`.

## Data model / migration
None.

## API contract
None (uses SIM-102.1's `GET /api/me/push/key`, `PUT` / `DELETE /api/me/push/subscription` unchanged).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/push/service-worker.test.ts` › maps a valid mention payload | Loads `public/sw.js` with `node:vm` in a stub `self` (`location.origin`, `addEventListener` recorder, `registration`, `clients`). Gets the functions via the script's completion value (`src + "\n;({notificationFromPayload, targetUrl, isRoomId})"`). Checks title = roomName, body = `sender: body`, `tag = "room:<id>"`, `renotify`, `icon "/icons/icon-192.png"`, `data.url = origin + "/checkin?roomId=<id>"`. |
| … › keeps Vietnamese diacritics | e.g. roomName "Phòng họp Đà Nẵng", sender "Nguyễn Văn Ánh" are unchanged (Domain focus). |
| … › caps long text | roomName > 100 and body > 200 code points are cut (defensive, the payload is untrusted). |
| … › malformed payloads fall back | null, non-JSON text, `v:2`, other `type`, missing or non-string fields: title = fallback, url = origin + `/checkin`. The fallback title equals `shellCopy.brand`. |
| … › never builds a URL from payload text | roomId `"../x"`, `"https://evil.example"`, `"%2F"`, uppercase or short ids: url is exactly origin + `/checkin`. `isRoomId` agrees with `roomIdFromQuery` on a shared table. |
| … › push handler shows the notification | Dispatching a stub push event calls `registration.showNotification(title, options)` inside `waitUntil`. Also when `event.data.json()` throws. |
| … › click: no window → openWindow | `clients.openWindow(url)` once, notification closed. |
| … › click: a window acks → focus only | `focus()` then `postMessage({type:"simap:open-room", roomId}, [port])`, ack received, no `navigate`/`openWindow`. |
| … › click: no ack → navigate; navigate throws → openWindow | Fake timers past the ack timeout. |
| … › no caching | Recorded listeners include `push`, `notificationclick`, `install`, `activate` and not `fetch`. The source has no `caches` and no `fetch(`. |
| `src/lib/push/opt-in.test.ts` › pushStatus table | `checking` (env null / key loading / sub unknown), `ios_home_screen`, `unsupported`, `server_off`, `key_error`, `denied` (also with a stale subscription), `off` (default; granted without a subscription), `on`. |
| … › iosNeedsHomeScreen | iPhone UA tab → true; iPad desktop UA (`MacIntel`, touch points > 1) tab → true; standalone → false; Mac with no touch → false; Android → false. |
| … › base64UrlToUint8Array | Known vector, `-`/`_` alphabet, no padding. |
| `src/lib/push/open-room.test.ts` › roomIdFromQuery | `[]`, one valid lower-case uuid, two values, invalid, uppercase → null or id as specified. |
| … › pushRoomTarget | rooms null → `wait`; id in list → `go` with code; id not in list (other org / disabled) → `drop`. |
| … › openRoomRequest | Only `{type:"simap:open-room", roomId:<uuid>}` is accepted; anything else → null. |
| `src/ui/push/push-client.test.ts` › enable asks permission before any network call | Call-order log with fakes. |
| … › enable: denied or dismissed → no subscribe, no PUT | |
| … › enable: success PUTs `{endpoint, keys, userAgent}` | `userAgent` capped at 256 chars; register called with `{scope:"/", updateViaCache:"none"}`. |
| … › enable: InvalidStateError → unsubscribe old, subscribe once more | Second failure → error. |
| … › enable: PUT fails → local unsubscribe, returns the API code | e.g. 409 `push_disabled`, 422 `push_service_not_allowed`, 422 `not_allowed`, network error. |
| … › disable: DELETE fails → keeps local subscription; success → `unsubscribe()`; no subscription → ok, no request | |
| … › resync PUTs only when granted and subscribed | |
| `src/ui/push/PushCardView.test.tsx` › one text per status; toggle only for `off`/`on`; buttons `type="button"`; busy disables; error message; privacy line; iOS Home Screen text | `renderToStaticMarkup`, like `ProfileTabView.test.tsx`. |
| `src/ui/portal/ProfileTabView.test.tsx` › renders the push slot / hides it when null | |
| `src/app/manifest.test.ts` › manifest fields and icons | Fields, maskable purpose. Each icon file exists and its IHDR width/height (bytes 16-23) matches `sizes`. |
| `src/lib/security/headers.test.ts` › exact policy (updated) + worker-src/manifest-src are `'self'` only | |
| `src/proxy.test.ts` › matcher also excludes `/sw.js`, `/manifest.webmanifest`, `/icons/icon-192.png`; still matches `/checkin`, `/portal` | |
| `scripts/check-headers.test.ts` › flags missing or non-`'self'` worker-src; flags a CSP on `/sw.js`; passes the valid set | |
| `src/ui/copy/no-literals.test.ts` | Existing, must stay green (all strings in `src/ui/copy/push.ts`). |

## Approach
1. **CSP and proxy (High).** With `'strict-dynamic'` in `script-src`, browsers ignore `'self'` there. `worker-src` falls
   back to `script-src`, so `register("/sw.js")` would be blocked: add `worker-src 'self'` and `manifest-src 'self'` to
   `buildCsp`. Do not touch `script-src`, and add no `blob:`. Exclude `sw.js`, `manifest.webmanifest` and `icons/` in the
   proxy matcher, in the existing style of `favicon.ico`. Update `headers.test.ts`, `proxy.test.ts`,
   `check-headers.mjs` and its test together.
2. **Pure lib** (`src/lib/push/opt-in.ts`, `open-room.ts`) with tests first.
   - Status order in `pushStatus`: env unknown → `checking`; `iosTab` → `ios_home_screen`; not supported (no
     `serviceWorker`, `PushManager` or `Notification`) → `unsupported`; key `disabled` → `server_off`; key `error` →
     `key_error`; key loading or subscription unknown → `checking`; permission `denied` → `denied`; granted and
     subscribed → `on`; else `off`.
   - The uuid regex is `^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`. Postgres renders uuids lower
     case.
3. **Worker** `public/sw.js` (plain JS, no build step, no stack change; R1 and the layers check do not cover `public/`,
   and the worker imports nothing).
   - `push`: `event.waitUntil(showNotification(...))`, always (slice 1 has no suppression). Parse with try/catch and
     treat the payload as untrusted. Text goes to `showNotification` as plain text.
   - `notificationclick`: close. `url = targetUrl(data.roomId, self.location.origin)`; the URL is never taken from the
     payload. `clients.matchAll({type:"window", includeUncontrolled:true})`.
     - If there is a client: prefer the focused one, else the first. `await client.focus()` first, while the click
       activation is fresh. Then post `{type:"simap:open-room", roomId}` with a `MessageChannel` and wait up to 1000 ms
       for the ack. With no ack, `client.navigate(url)` in try/catch. On failure, `clients.openWindow(url)`.
     - With no client: `clients.openWindow(url)`.
   - The fallback title literal is `"simap"`, tested equal to `shellCopy.brand`. The worker keeps no token and makes no
     network request.
4. **Client glue** (`src/ui/push/push-client.ts`). Injected deps make it testable.
   - `enablePush`: the key (fetched on mount) must be `enabled`. `requestPermission()` is the **first await**, because
     Safari needs it in the user gesture. Then `register("/sw.js", {scope:"/", updateViaCache:"none"})`, `ready`,
     `pushManager.subscribe({userVisibleOnly:true, applicationServerKey})`. On `InvalidStateError`, unsubscribe the
     old subscription and retry once. Then `PUT` `{...sub.toJSON() endpoint/keys, userAgent}`. If the PUT fails,
     `sub.unsubscribe()` and return the API error code (shown via `apiErrorMessage`).
   - `disablePush`: `DELETE {endpoint}` first. Only on success call `sub.unsubscribe()`. A failure keeps the local
     subscription and shows an error.
   - `resyncPush` on Profile mount: if permission is granted and a subscription exists, PUT again. The route is
     idempotent and this heals a server row removed after expiry.
   - All browser API access is in effects or handlers, behind feature detection, wrapped in try/catch (SSR-safe).
     User-agent sniffing is used only for the iOS Home Screen hint.
5. **Profile UI.** `PushCard` sits in the left column. It is not part of the name form's save/cancel footer: its
   buttons are `type="button"` because `ProfileTabView` sits inside a `<form>` (`ProfileTab.tsx:180`). Status is
   always shown as text, not colour alone. The card renders only when the caller has a member id; otherwise the server
   answers 422 `not_allowed`.
6. **Open the room.**
   - `usePushOpenRoom` in the shell: `navigator.serviceWorker` `message` listener plus `startMessages()`. It validates
     the message with `openRoomRequest`, acks on `event.ports[0]`, then `router.push("/checkin?roomId=<id>")`.
   - `CheckinPage` resolves `?roomId=` as described in "The room-code gap". It sets `tab` to `"chat"` (the default is
     already Chat, line 144; this matters for an already-open tab showing People).
7. **Manifest and icons.**
   - `src/app/manifest.ts` with `appleWebApp` metadata.
   - Generate the three PNGs with a **one-off script in the session scratchpad**, not committed. It rasterises the
     axis-aligned rects of `public/brand/simap-icon.svg` (viewBox 500) with `encodePng` from
     `scripts/sprites/png.mjs`, using nearest-pixel sampling. Record the script's gist in `impl-log.md`.
8. Copy in `src/ui/copy/push.ts`:
   - title and description, plus a privacy line: the notification shows the sender and the start of the message,
     also on a locked screen.
   - Status texts: on (for this browser), off, checking, unsupported, `server_off`, `key_error` (with a retry), and
     denied ("allow notifications for simap in the browser's site settings, then reload").
   - iOS text: Share → Add to Home Screen, then open simap from the Home Screen.
   - Turn on, Turn off, busy.
9. Rules:
   - R1: lib is pure, ui imports lib, and the shell and pages import ui. The worker is outside the layers.
   - R3: no new env and no secrets. The public key comes from the key route.
   - R4: no SIM-102.1 file changes.
   - R5: tests above.
   - R7: unaffected (no new route).
   - D36: copy.
10. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Specialist input used
- Adopted (both):
  - Add `worker-src 'self'`. ux-architect's reason (`'strict-dynamic'` makes the fallback block the worker) is the
    correct one.
  - Add `manifest-src 'self'` and update `check-headers` and its test.
  - Plain `public/sw.js` with no build step. No `fetch` listener and no `caches`, with a test guard.
  - `updateViaCache:"none"`.
  - Opt-in state machine as a pure function. `requestPermission` only on click. DELETE before local unsubscribe;
    unsubscribe locally if the PUT fails.
  - Retry once on `InvalidStateError`. Resync on Profile mount.
  - `tag` per room with `renotify`.
  - Never `openWindow` a payload URL.
  - The card is a separate slot, not in the form footer.
  - iOS Home Screen branch.
  - Manifest via `src/app/manifest.ts`.
  - Skip `pushsubscriptionchange`, because the worker has no token (follow-up).
- Adopted with change:
  - Room-code gap: use `?roomId=` resolved by the page, not a payload `roomCode`. This keeps SIM-102.1 untouched (out
    of scope) and is stable across code renames.
  - Click on an open tab: focus, then `postMessage`/ack, then `navigate`/`openWindow` fallbacks (frontend rec. 6).
  - The proxy matcher excludes the worker, manifest and icons (both consultants offered this). It keeps
    `check-headers`' rule that assets carry no CSP.
  - Worker logic lives in `sw.js` and is tested by loading the real file in `node:vm`. This avoids `importScripts`,
    which a nonce CSP with `'strict-dynamic'` would block, and avoids drift (ux recommendation, simplified).
- Rejected:
  - `Cache-Control: no-cache` for `/sw.js` via `next.config.ts`. It is not needed (`updateViaCache:"none"`, Next's
    `max-age=0`) and would add a High-path edit.
  - A `tab=chat` URL param. Chat is the default tab; the page sets it on `?roomId=` (both consultants agreed it is
    unnecessary).
  - The UX consultant's note that `public/` holds only `.gitkeep`. It also has `brand/` and `sprites/`, and
    `src/app/apple-icon.png` already exists.
- Deferred to slice 2: the presence handshake for suppression (Option A, worker queries windows) and the chat hint
  (localStorage flag, link to `/portal?tab=profile` plus dismiss).

## Assumptions
- **Gap resolution needs Ming's nod at the plan gate:** `?roomId=` on the check-in view rather than adding `roomCode`
  to the SIM-102.1 payload (see Scope summary).
- **Org mismatch:** a notification for org A clicked while signed in to org B lands on B's default room. The id is
  not in B's rooms, so the param is dropped silently. No org switch. Showing a message about it is a follow-up if
  Ming wants one.
- Invalid or unknown payloads still show a generic "simap" notification, because a push without a notification is
  penalised by browsers. Clicking it opens `/checkin`.
- There is no `badge` icon yet: Android needs a monochrome badge, which is a design asset and a follow-up.
- Icons are generated from the existing brand SVG (same art as `src/app/apple-icon.png`, solo-log 2026-12-01). No new
  art decision is needed.
- `next.config.ts` is not touched. The only High paths are `src/lib/security/headers.ts` (CSP, per the ticket) and
  `src/proxy.ts`.
- Hotspots: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` (board checked 2026-12-03). `CheckinPage.tsx` and
  `AppShell.tsx` are frequently edited files.
- Until slice 2 merges, a member viewing the room still gets a notification for a mention in that room (D106
  suppression comes in slice 2).

## Blocking questions
None.

## Split proposal
Estimated size of the full ticket: roughly 850 lines of product code plus about 500 lines of tests. This is well
over one cycle.
- **Slice 1, this plan (SIM-102.2):** AC 1, 2, 5, 6. It covers the worker (show and click), CSP and proxy (all High
  paths), manifest and icons, the Profile opt-in, and click-to-room via `?roomId=`. It works end to end on its own.
- **Slice 2, a proposed new ticket (e.g. SIM-102.3, "Web Push: suppress when the room's chat is visible, one-time chat
  hint"; no High paths, Gate none):**
  - AC 3: in the worker's `push` handler, ask each window client over a `MessageChannel` (timeout about 300 ms). A new
    `usePushPresence(roomId, tab === "chat")` in `CheckinPage` answers `{roomId, chatOpen, visible}`.
  - Suppress only when the client's `visibilityState === "visible"` and the reply matches `payload.roomId` with the
    chat open. No reply means show the notification.
  - Include a pure `shouldSuppress` test and a manual Firefox/Safari check for silent-push revocation.
  - AC 4: a `localStorage` flag `simap.push-hint-dismissed` (try/catch). The hint is shown only while `pushStatus` is
    `off`. It offers a link to `/portal?tab=profile` plus a dismiss button, and both set the flag. It goes in a
    `hint?: ReactNode` slot in `RoomChat`, with copy in `src/ui/copy/push.ts`.
