Status: READY

# Plan — SIM-102.3: Web Push for chat mentions: suppress when the room's chat is visible, one-time chat hint

**High path: none.** No file in the list below matches a High path in `.claude/loop.config.md` (no CSP, proxy,
`next.config.*`, migration, auth or config file). Gate `none` holds.

## Scope summary
- D106 (`work/decisions.md:113`): "Defaults: no notification when a visible simap tab already shows that room's chat;
  opt-in in My Portal → Profile plus a one-time chat hint".
- Spec changelog (`docs/spec-v1.md:1477`): "PRE-08 'Mentions and push' added: ... the Web Push rules (opt-in in Profile,
  suppress when the room's chat is visible, subscription retention)."
- Ticket Scope: "in the worker's `push` handler, ask each window client over a `MessageChannel` (short timeout, about
  300 ms); the check-in page answers with its shown room id, whether the Chat tab is open, and its visibility. The worker
  skips the notification only when a client is visible and shows that room's chat; no reply or a timeout means show
  it." / "One-time chat hint (D106): shown in the chat panel only while push is `off` for this browser (supported,
  server enabled, permission not denied, not subscribed); a link to My Portal → Profile and a dismiss button, both of
  which set a per-browser flag in `localStorage`." / "UI copy in `src/ui/copy/push.ts`."
- Approved design: `work/tickets/SIM-102.2/plan.md:255-264` (Split proposal, slice 2): `usePushPresence` answers
  `{roomId, chatOpen, visible}`; "Suppress only when the client's `visibilityState === "visible"` and the reply matches
  `payload.roomId` with the chat open. No reply means show"; flag `simap.push-hint-dismissed` (try/catch); hint in a
  `hint?: ReactNode` slot in `RoomChat`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | No notification when a visible simap tab already shows that room's chat; a hidden tab, another room, another side-panel tab, or no reply within the timeout still shows it. | `src/ui/push/service-worker.test.ts` › `sw.js shouldSuppress` table and `sw.js push presence` cases (confirmed → no `showNotification`; hidden client, `reply.visible:false`, other room, `chatOpen:false`, `roomId:null` reply, silent client → shown). `src/lib/push/presence.test.ts` (page reply built from state; `chatOnScreen` false for the Online tab, the welcome card and a non-room view). Optional local: `pnpm dev`, open `/checkin` on a room's Chat tab, DevTools → Application → Service Workers → Push with a payload for that room's id: no notification; switch to Online or another room, or hide the tab: it shows. |
| 2 | The worker never waits on a client longer than the timeout; a malformed or missing reply means show. | `service-worker.test.ts` › "a silent client: not shown at 250 ms, shown by 350 ms"; "two clients, one confirms and one is silent: suppressed within the timeout"; "malformed replies show" (`null`, string, `{}`, wrong `type`, `chatOpen:"true"`, upper-case room id, missing `visible`); "postMessage throws → show"; "matchAll rejects → show"; "no clients → show without waiting"; "generic fallback (bad JSON) is never suppressed even with a confirming client". |
| 3 | The one-time chat hint appears once per browser while push is off, and can be dismissed; following its link to Profile also dismisses it. | `src/lib/push/hint.test.ts` (read/write of `simap.push-hint-dismissed`; `showPushHint` table). `src/ui/push/ChatPushHintView.test.tsx` (text, link `href="/portal?tab=profile"`, dismiss `type="button"`, no `role="alert"`/`role="status"`). `src/ui/checkin/RoomChat.test.tsx` (slot rendered in the ready state before the composer; absent → nothing; not rendered while loading or on error). Code read: both the link `onClick` and the button call the same dismiss (write flag + hide). Local: with push off, the hint shows on the Chat tab; "Not now" hides it and a reload keeps it hidden; clearing the key and clicking "Open profile" lands on Profile and the hint is gone on return. |
| 4 | The hint never shows when push is on, denied, unsupported or disabled on the server, and the chat keeps working when `localStorage` is unavailable. | `hint.test.ts` › `showPushHint` false for `checking`, `on`, `denied`, `unsupported`, `server_off`, `key_error`, `ios_home_screen`, and when dismissed; `readHintDismissed` with a throwing getter and a throwing `getItem` → `false`; `writeHintDismissed` with a throwing getter and a throwing `setItem` → no throw. |
| 5 | The service worker still does no caching and has no `fetch` listener (existing guard test stays green). | `service-worker.test.ts` › "does no caching and no network" unchanged and green (listeners exactly `activate, install, notificationclick, push`; no `caches`, no `fetch(`). New guard: the presence message strings in `sw.js` equal `PRESENCE_REQUEST` / `PRESENCE_REPLY` from `src/lib/push/presence.ts`. |

## Ming verification after merge
- Real devices (needs VAPID env, push turned on in Profile, a second member to @mention you): with the room's Chat tab
  visible, a mention in that room shows no notification on Chrome, Firefox and Edge desktop, Android Chrome, and the
  iOS Home Screen app. With the tab hidden/minimised, another room shown, or the Online tab open, it shows.
- Firefox and Safari/iOS: after several suppressed pushes, the subscription is still active (Profile still says "On",
  and a later hidden-tab mention still arrives). Browsers may penalise pushes that show nothing (ticket risk note).
- The hint shows once in the chat panel on a browser with push off, stays dismissed after "Not now" or after "Open
  profile", and never shows on a browser where push is on or blocked.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `public/sw.js` | Add `PRESENCE_TIMEOUT_MS = 300`, `PRESENCE_REQUEST`, `PRESENCE_REPLY` constants; pure top-level `shouldSuppress(reply, roomId, clientVisibility)`; `askPresence(client)` (one `MessageChannel`, timeout, closes `port1`, never rejects, resolves the reply data or `null`); `anyShowsRoom(clients, roomId)` (asks all at once, resolves `true` on the first confirming reply, `false` when all have settled); `handlePush(data)`; `push` listener (lines 99-108) becomes `event.waitUntil(handlePush(data))`. Header comment updated. `waitForAck`/`ACK_TIMEOUT_MS`/`openRoom` unchanged. | AC1, AC2, AC5 | No |
| `src/lib/push/presence.ts` (new) | `PRESENCE_REQUEST = "simap:presence-request"`, `PRESENCE_REPLY = "simap:presence"`; `presenceReply(data, state)` → reply object or `null` when `data` is not the request; `chatOnScreen({tab, popupOpen, roomView})`. Pure. | AC1 | No |
| `src/lib/push/presence.test.ts` (new) | Unit tests for the two functions. | R5 | No |
| `src/lib/push/hint.ts` (new) | `PUSH_HINT_KEY = "simap.push-hint-dismissed"`, `readHintDismissed(getStorage)`, `writeHintDismissed(getStorage)` (getter called inside try, as `applySidebarChoice` in `src/lib/sidebar.ts:40-51`), `showPushHint({status, dismissed})` (true only for `status === "off" && dismissed === false`). Pure. | AC3, AC4 | No |
| `src/lib/push/hint.test.ts` (new) | Unit tests incl. throwing storage. | R5, AC4 | No |
| `src/ui/push/usePushPresence.ts` (new) | `"use client"` hook `usePushPresence(roomId, chatOpen)`: modelled on `usePushOpenRoom.ts` (guard `navigator.serviceWorker`, `addEventListener("message")`, `startMessages()`, cleanup). Registered once (`[]` deps); `roomId`/`chatOpen` kept in a ref updated every render; at message time calls `presenceReply(event.data, {roomId, chatOpen, visible: document.visibilityState === "visible"})` and posts the result to `event.ports[0]`. | AC1 | No |
| `src/ui/push/ChatPushHint.tsx` (new) | `"use client"` container. Outer: `dismissed` state `null` → read flag in an effect → render nothing until `false`. Only then mounts inner `ActiveHint`, which calls `usePushOptIn()` and renders `ChatPushHintView` when `showPushHint` is true. `dismiss()` = `writeHintDismissed(() => window.localStorage)`, move focus (see Approach 5), `setDismissed(true)`. | AC3, AC4 | No |
| `src/ui/push/ChatPushHintView.tsx` (new) | Pure view: `<aside aria-label={pushCopy.hint.label}>` with `flex flex-wrap items-center gap-2`, token colours (`bg-tile border border-border rounded-lg`), text `<p>`, `next/link` to `portalTabHref("/portal", "profile")` with `onClick={onDismiss}` (no `preventDefault`), `Button type="button" variant="text" size="sm"` "Not now". 44 px targets (Button min height; link `min-h-control inline-flex items-center`). Props `{ onDismiss, rootRef? }`. | AC3 | No |
| `src/ui/push/ChatPushHintView.test.tsx` (new) | `renderToStaticMarkup` tests. | R5 | No |
| `src/ui/copy/push.ts` | Add `hint: { label, text, link, dismiss }`. | AC3, D36 | No |
| `src/ui/checkin/RoomChat.tsx` | Add `hint?: ReactNode` prop (doc comment), render `{hint}` in the ready branch after the sr-only status `<p>` (line 316-318) and before `{composer}` (line 319). | AC3 | No |
| `src/ui/checkin/RoomChat.test.tsx` | Two/three cases for the slot. | R5 | No |
| `src/ui/checkin/CheckinPage.tsx` | Import and call `usePushPresence(roomId, chatOnScreen({tab, popupOpen: flow.popup.open, roomView: mySeats.status !== "error" && shown.kind === "room"}))` after `useCheckinFlow` (after line 263) and before the welcome-card early return (line 267); pass `hint={<ChatPushHint />}` to `RoomChat` (line 335). | AC1, AC3 | No |
| `src/ui/push/service-worker.test.ts` | Export `shouldSuppress` from `load()` (line 50 completion list); clients stubs with `visibilityState`; new `describe` blocks; string guard vs `presence.ts`. Existing tests unchanged. | AC1, AC2, AC5 | No |

## Data model / migration
None.

## API contract
None. (The hint reuses `usePushOptIn`, which already calls `GET /api/me/push/key`; no endpoint change.)

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/push/service-worker.test.ts` › `sw.js shouldSuppress` › "true only for visible client + visible reply + same room + chatOpen true" | AC1 |
| › "false for: hidden or missing client visibilityState; reply.visible false/missing; other room; chatOpen false or `"true"`; upper-case id; wrong type; null/string/{} reply; payload roomId null" (compare booleans only, cross-realm) | AC1, AC2 |
| `service-worker.test.ts` › `sw.js push presence` (fake timers, `load()` after `vi.useFakeTimers()`) › "a visible client on that room's chat: no notification" (client stub answers `ports[0].postMessage(reply)`; assert request message `{type: PRESENCE_REQUEST}`) | AC1 |
| › "hidden client / other room / Online tab / roomId null reply: shown" | AC1 |
| › "a silent client: not shown at 250 ms, shown by 350 ms" | AC2 |
| › "two clients, one confirms and one is silent: suppressed, settled before 300 ms" | AC1, AC2 |
| › "malformed replies show" (each malformed reply → shown after the reply arrives) | AC2 |
| › "postMessage throws → shown"; "matchAll rejects → shown"; "no clients → shown with no timer advance" | AC2 |
| › "bad JSON payload is shown as the generic notification even with a confirming client" | AC1 |
| › existing "shows the notification inside waitUntil", "still shows a generic one when the data is not JSON", click tests, "does no caching and no network" stay green unchanged | AC5 |
| › "presence message strings match src/lib/push/presence.ts" (`SRC` contains `JSON.stringify(PRESENCE_REQUEST)` and `JSON.stringify(PRESENCE_REPLY)`) | AC5 (drift guard) |
| `src/lib/push/presence.test.ts` › `presenceReply` › "answers the request with roomId, chatOpen, visible"; "roomId null is passed through"; "null for other messages (`simap:open-room`, null, string, {}, missing type)" | AC1 |
| › `chatOnScreen` › "true only for tab chat, no welcome card, room view"; false for each other combination | AC1 |
| `src/lib/push/hint.test.ts` › "read: missing key → false, `"1"` → true, other value → false" | AC3 |
| › "read: getter throws → false; getItem throws → false" | AC4 |
| › "write: sets `"1"` under `simap.push-hint-dismissed`; getter throws or setItem throws → no throw" | AC3, AC4 |
| › "showPushHint: true only for off + not dismissed; false for every other PushStatus and for dismissed true/null" | AC3, AC4 |
| `src/ui/push/ChatPushHintView.test.tsx` › "renders text, the Profile link to /portal?tab=profile, a type=button dismiss" | AC3 |
| › "is an aside with a label and no alert/status role" | AC3 (a11y) |
| `src/ui/checkin/RoomChat.test.tsx` › "hint slot renders in the ready state, before the composer"; "no hint prop renders nothing extra"; "loading and error states do not render the hint" | AC3 |
| `src/ui/copy/no-literals.test.ts` (existing) stays green | D36 |

## Approach
1. **Pure lib first.** `src/lib/push/presence.ts` and `src/lib/push/hint.ts` with tests (R1: lib → lib only; `PushStatus`
   type from `@/lib/push/opt-in`).
2. **Worker (`public/sw.js`).**
   - `shouldSuppress(reply, roomId, clientVisibility)`: `isRoomId(roomId) && clientVisibility === "visible" && reply
     !== null && typeof reply === "object" && reply.type === PRESENCE_REPLY && reply.roomId === roomId &&
     reply.chatOpen === true && reply.visible === true`. Both visibility sources are required (approved design says
     `client.visibilityState`; the page's own `visible` makes it stricter, failing towards show).
   - `askPresence(client)`: new `MessageChannel`; promise resolves once with `event.data` or `null` on a
     `PRESENCE_TIMEOUT_MS` timer; on either path `clearTimeout` and `port1.close()`; `client.postMessage({type:
     PRESENCE_REQUEST}, [channel.port2])` inside try (throw → resolve `null`). The request carries no room id.
   - `anyShowsRoom(clients, roomId)`: start every `askPresence` at once (one shared deadline, not 300 ms each);
     resolve `true` as soon as one reply passes `shouldSuppress(reply, roomId, client.visibilityState)`, else `false`
     when all have settled.
   - `handlePush(data)`: `n = notificationFromPayload(data, origin)`; `try { if (isRoomId(n.options.data.roomId)) {
     clients = await matchAll({type:"window", includeUncontrolled:true}); if (clients.length > 0 && await
     anyShowsRoom(clients, n.options.data.roomId)) return undefined; } } catch (e) {}` then `return
     self.registration.showNotification(n.title, n.options)`. The show call lives in one place; the generic fallback
     (roomId null) never asks. JSON parsing stays synchronous in the listener as today.
   - Keep `waitForAck`/click path untouched (consult: do not reuse `ACK_TIMEOUT_MS`). No `fetch`, no identifier named
     `caches`; listener set unchanged.
3. **Presence hook.** `usePushPresence` (thin glue; logic in `presenceReply`). Called in `CheckinPage` after
   `useCheckinFlow` and before the welcome-card return (hooks order). `chatOpen` = `chatOnScreen(...)`: Chat tab,
   no welcome card (`flow.popup.open`), and the view is a room (`CheckinView` renders the side panel only for
   `state.kind === "room"`, `CheckinView.tsx:85-109`, i.e. `mySeats.status !== "error" && shown.kind === "room"`).
   `roomId` null (not resolved) is replied as `null` → worker shows. Pages other than `/checkin` and signed-out tabs
   have no listener → timeout → show.
4. **Hint.** `RoomChat` gets the slot (stays pure). `ChatPushHint` reads the flag first and mounts `usePushOptIn`
   only for a non-dismissed browser, so a dismissed browser costs no key fetch. `usePushOptIn` is reused unchanged
   (its `resyncPush` only PUTs when permission is granted and a subscription exists, i.e. status `on`, where the hint
   is hidden anyway). `checking` renders nothing (no flash). Flag is written only on a click (never on mount; Strict
   Mode safe). Copy:
   `hint: { label: "Push notifications tip", text: "Get a notification when someone mentions you in a chat. You can turn it on in your profile.", link: "Open profile", dismiss: "Not now" }`.
5. **Focus after dismiss.** Before hiding, `ChatPushHint` focuses the composer textarea in the same `RoomChat` wrapper
   if present, else the messages region: `rootRef.current?.parentElement?.querySelector<HTMLElement>("textarea") ??
   …querySelector<HTMLElement>('[role="region"]')` then `.focus()`. Not on the link path (navigation follows).
6. **Rules.** R1: `src/ui/push/*` imports `@/lib/push/*`, `../copy/push`, `../portal/portal-state` (ui → ui, lib);
   `CheckinPage` (ui) imports `../push/*`; no server import; `pnpm check:layers`. R3: no env, no secrets. R4: only the
   listed files. R5: tests above; all Checks green (`pnpm format:check`, `pnpm typecheck && pnpm check:layers`,
   `pnpm test`, `pnpm build`). R6/R7: no server change. D36: copy in `src/ui/copy/push.ts`.

## Specialist input used
- frontend-developer:
  - Adopted: separate `PRESENCE_TIMEOUT_MS = 300`, click path untouched; parallel asks, whole-flow try/catch, single
    show fallback, never suppress the generic notification; strict reply checks; require both
    `client.visibilityState` and `reply.visible`; visible-but-unfocused counts as visible; close `port1`; refs in the
    hook; hook placed after `flow`, before the early return, with `chatOpen` excluding the welcome card; flag checked
    before mounting `usePushOptIn`; `localStorage` getter inside try; component state hides at once; `portalTabHref`
    for the link; no `role="alert"`; shared-string guard in the worker test; pure functions for page logic;
    fake-timer pattern from the click tests; no number assertion except via timing.
  - Adopted with change: validator in a new `src/lib/push/presence.ts` (not `open-room.ts`) to keep that module about
    click-to-open; separate request/reply type strings. `chatOpen` also requires a room view (side panel only exists
    then), which the consult did not list.
  - Rejected: hint above the scroll region next to the stale banner (UX placement chosen, see below).
- ux-architect:
  - Adopted: hint between the scroll region/status and the composer, ready branch only; hidden for every status but
    `off`, incl. `ios_home_screen` (ticket says `off` only); wording draft; dismiss on link click and button, never on
    mount; `<aside aria-label>`, no live role; 44 px targets, `flex-wrap`, token colours; focus moved after dismiss;
    storage helper with injected getter and throwing-storage tests; one shared deadline for all clients;
    signed-out/loading reports no suppression; ref-based latest room on room or org switch.
  - Adopted with change: visible dismiss text "Not now" instead of "×" + aria-label (visible text is its own
    accessible name, no icon dependency).
  - Not adopted: `document.hasFocus()` in the rule (not asked by D106; consult also advised against).
- Both consults' open questions are answered by the ticket or defaults above (see Assumptions); none blocks.

## Assumptions
- "Once per browser" means: shown on each chat view until the member dismisses it or follows the link; it is not
  auto-dismissed by being seen. Per browser, not per member (ticket wording), so a second member on the same browser
  does not see it.
- `ios_home_screen` (iOS Safari tab) gets no hint (ticket: "only while push is `off`"). A follow-up if Ming wants an
  iOS variant.
- A visible but unfocused window (second monitor, split screen) counts as "visible" and suppresses (D106 wording). On
  a phone-width layout the side panel sits below the map; a visible tab on the Chat tab counts as showing the chat even
  if the panel is scrolled out of view. An on-screen check (IntersectionObserver) would be a follow-up.
- The worker's total wait is at most `PRESENCE_TIMEOUT_MS` after `clients.matchAll` resolves; `matchAll` itself is not
  timed (browser-internal).
- Mention payload room ids are UUIDs and globally unique, so a tab signed in to another org cannot falsely confirm.
- The hint remounts (and `usePushOptIn` re-reads the key) when the chat goes loading → ready on a room switch;
  accepted (one GET, only for non-dismissed browsers).
- Follow-up (not this ticket): the click path's `waitForAck` does not close its port either.
- Hotspots: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` (board checked 2026-12-03). `CheckinPage.tsx` and
  `RoomChat.tsx` are frequently edited files.
- Size: about 250 lines of product code plus about 300 lines of tests; fits one cycle.

## Blocking questions
None.

## Split proposal
None.
