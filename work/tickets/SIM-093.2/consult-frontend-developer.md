# Consult: SIM-093.2 notifications bell (frontend)

Read-only. I read the ticket, the SIM-093.4 plan, review and security-review, `src/lib/realtime/client.ts`, `useRoomEvents.ts`, `AppShell.tsx`, `AppShellView.tsx`, `useRequestBadge.tsx`, the four `/api/me/notifications` routes, `notifications/read.ts`, the validators and the DTO types. I did not read `HelpFab.tsx`, the `ui/auth` api-fetch context, the sse parser or `lib/api/fetch.ts`. I did not check the target routes for links. Paths below that I did not open are assumptions and are marked "verify".

## Findings

**Available API**
- `GET /api/me/notifications?limit&before` (default 20, max 50) returns `{items: NotificationDto[], nextCursor}`.
  - A DTO is `{id, kind, entity:{type,id}, payload:{seat?,room?,reason?}, readAt, createdAt}`.
  - It is keyset-paged, newest first, 30-day retention.
- `GET .../unread-count` returns `{unread}`.
- `POST .../[id]/read` is idempotent and returns the DTO. It returns 404 for an unknown, other-member or expired id.
- `POST .../read-all` returns `{updated}`.
- All four are `tier: "user"`, so every tier gets the bell. A super-admin grant or a missing member row gets empty or 0 results, and a 404 on the stream.
- `read-all` takes no upper bound. A notification that arrives between "list fetched" and "read-all sent" is silently marked read without ever being shown.

**The stream (SIM-093.4, merged)**
- `GET /api/me/events` sends `retry`, `ready`, `signal {kind:"notification"}` and a ping every 25 s.
- It ends at token expiry or after 60 minutes, and sends no event ids.
- It answers 404 for a super-admin or a member with no row, and 503 for no pool, no listener, or the cap.
- The cap is 500 per process, with no per-member limit. A security 🟡 follow-up asks for 8 per member. If that lands, a 9th tab gets 503.

**Existing client (`createRoomEventsClient<K>`)**
- It is already generic over `K`, and the member-kind test exists.
- It closes on hidden and reopens on visible, reconnects on a clean close after at least 10 s live, and has a 60 s silence watchdog.
- Its backoff starts at 1 s, doubles up to 30 s, and adds 20% jitter.
- It enters `stopped` only for `ApiAccessError`. Any other rejection, including `events_404`, goes to backoff and retries forever. This is the gap behind the follow-up "404 = poll only, no reconnect".
- It reports `onLive(false)` on every drop, so "poll while down" can key off `live`.
- `useRoomEvents` hardcodes the URL, `kindOf` (presence/chat) and the kind mapping. It cannot be reused as is, but its `open` body is the template. `onReady` fires on every ready, including reconnects, which gives "refetch on every ready" for free.

**Shell**
- `AppShellView` is presentational and takes `session`, `actions`, `badges` and so on as props. It is tested as markup (`AppShellView.test.tsx`).
- The header has the right cluster `ThemeToggle`, `sync`, `logout` and the avatar, built from `IconButton` and `Icon`.
- `AppShell.tsx` wires providers (`RequestBadgeProvider` and others) and calls hooks in `ShellWithBadge`. `useRequestBadge` is the model for a badge hook: it refreshes on mount, route change, focus and visible, and uses a `seq` guard so an older fetch cannot overwrite a newer value.
- `badgeText(count)` and the `shellCopy.badge` pattern exist: a visual number with `aria-hidden` plus an `sr-only` label.
- `HelpFab` is the existing popover or menu pattern, and the natural model for focus, Esc and outside-click handling.

## Recommendations

**Components** (a bell, a panel and a hook, all under `src/ui/notifications/`, copy in `src/ui/copy/notifications.ts` per D36)
1. `NotificationBell`, a client component, passed into `AppShellView` as a `bell?: ReactNode` slot rendered before `ThemeToggle`, only when `session` is set. This leaves `AppShellView` pure and its existing tests untouched. Add one markup test for the slot.
   - It is a native `<button type="button">` with `aria-haspopup="dialog"` and `aria-expanded`.
   - The count is a visible number (`badgeText`, so "99+") plus an `sr-only` text such as "N unread notifications" (AC "not colour alone").
   - The button is at least `min-h-control`.
2. `NotificationPanel` is a `role="dialog"` with an accessible label.
   - Desktop: a popover anchored under the bell.
   - At 390 px: a full-width sheet (`fixed inset-x-0`, max-height `dvh`, scrollable) so it does not overflow.
   - Esc closes it, focus returns to the bell, and outside click closes it. Tab stays in the panel while it is open.
   - Header: title and a "Mark all read" button, disabled when unread is 0.
   - Body: `<ul>` of items. Each item is a `next/link` (the whole row is the link) with a unread dot plus "Unread" `sr-only` text, a relative time, and "Load more" driven by `nextCursor`. Add empty, loading and error states.
3. `NotificationsProvider` goes in `AppShell` next to the other providers. It holds `{unread, items, nextCursor, live, status}` and the actions `open`, `close`, `markAll`, `markOne` and `loadMore`.
   - It mounts only when signed in.
   - It resets all state when the org or `sub` changes (org switch). `apiFetch` identity is the existing key in `useRoomEvents`.
   - It lives in the shell, not on the check-in page, as plan A4 recommends.

**State** (pure, in `src/lib/notifications/`, tested)
- `ui-state.ts` holds the reducer or helpers:
  - `applyFirstPage(state, page)` merges page 1 into the list, dedupes by id, and keeps already-loaded older pages.
  - `appendPage`.
  - `markReadLocal(id)` and `markAllLocal`.
  - `unreadFromItems`.
  - A sequence guard, same idea as `RequestBadge.seq`, so a slow response never overwrites a newer one.
- Keep the badge count from `unread-count`, not derived from the loaded page, because the list is paged and only the server knows the true count.
- Do local optimistic updates on mark-read and roll back or refetch on failure.
- Snapshot which items were unread at panel open so they stay highlighted while the panel is open, even after they are marked read. Otherwise opening instantly erases the "new" information.

**Data fetching**
- Badge: `GET unread-count` on mount, route change, focus, visible, stream `ready` and every `signal`. Coalesce: if a fetch is in flight, mark one trailing refetch rather than stacking.
- Panel open: fetch page 1 (limit 20). While open, also refetch page 1 on `signal` and on `ready`, and merge.
- "Opening marks items read" (ticket). The race above means `read-all` on open can mark an unseen item. Two options:
  - (a) After page 1 loads, `POST [id]/read` for the loaded unread items only (at most 20, idempotent). This is correct, but it makes many requests.
  - (b) Call `read-all` only when the loaded unread count equals the badge count. This is one request, but it still has a small race.

  I recommend (a) with concurrency of about 4 and an optimistic update, and the "Mark all read" button calling `read-all` (user intent, so the race is acceptable). A settled decision from Ming or the spec is better; see the open questions.
- R7: `apiFetch` re-sends once on 401/403. All of these writes are idempotent, so that is safe.

**SSE and polling fallback**
- Extract the `open` body into `src/lib/realtime/open-stream.ts` as `openEventStream({apiFetch, url, parseKind})`. It does fetch, then the status check, then `createSseParser`, then the reader loop, then `sink.*`. It is pure given an injected `apiFetch`, so it is testable with a fake `ReadableStream`. `useRoomEvents` and the new `useMemberEvents` both call it. Refactoring `useRoomEvents` is optional; if done, keep it behaviour-neutral.
- `memberKindOf(data)` accepts only `"notification"` and ignores unknown kinds, as the route doc says. Test it.
- Stream 404 = poll only. Add a fatal classification in the client, not in the hook.
  - Add a `StreamUnavailableError` class exported from `client.ts`. `open` throws it on 404 only.
  - `ended()` treats it like `ApiAccessError`: state becomes `stopped`, no timers. `onLive(false)` is already emitted.
  - A small `isFatal` dep is an alternative, but a class keeps the deps stable.
  - Test: a 404 leads to `stopped` and no retry timers.
- 503, and other non-200 responses, use the existing backoff. Because a single user can fill the cap (security 🟡), the 1 s start can produce a thundering herd on 503. Recommend a 503 floor of 15 to 30 s: `open` throws an error carrying `retryAfterMs`, or the client starts `failures` at a higher value. Alternatively accept the existing 1 s, 2 s, 4 s … 30 s with jitter. Flag it to Ming.
- Polling is a separate pure scheduler, `pollDelayMs({live, visible, stopped})`:
  - Hidden: no poll. The client already closes the stream, and the visible and focus events refetch.
  - Live: a slow safety net, about 120 s.
  - Down, backoff or stopped: about 30 s.
  - Re-evaluate whenever `live` changes, using the same `setTimer` injection as the client.
  - Refetch immediately on `live` going false to true (ready), which covers signals missed while down.
- The hook sequence is: `useMemberEvents(apiFetch, enabled, {onSignal, onReady})` returns `{live, stopped}`. The provider owns the poll timer.
- Surface nothing to the user while down. At most, the list shows "Updates may be delayed" when `!live` and the panel is open (optional).

**Links per kind** (`src/lib/notifications/link.ts`, pure, tested)
- `notificationHref(dto)` is a total function over `entity.type` (seat, seat_request, device, device_handoff), with a safe fallback such as `/portal` for an unknown value, since the types may grow in SIM-093.3. It is not driven by `kind`.
- The label comes from `src/ui/copy/notifications.ts`, with one string builder per `NOTIFICATION_KINDS` entry. Make the map exhaustive (`Record<NotificationKind, …>`) so SIM-093.3 fails typecheck until it adds copy. `payload.seat` and `payload.room` are display values, and `payload.reason` selects the variant.
- Do not build a URL from payload strings without encoding. Use `encodeURIComponent`.
- A role gate matters: a requester's seat link may point to a page their tier cannot see. Prefer `/portal` or a check-in route for the member-facing kinds. The `work_*` kinds go to `/approvals`. Verify the real routes first (see the open questions).

**Testability without a DOM library (D2)**
- Unit tests:
  - `ui-state` reducer: merge, dedupe, optimistic mark and rollback, and a stale response ignored by the sequence guard.
  - `link` per kind and per unknown entity.
  - A copy exhaustiveness test.
  - `pollDelayMs`.
  - `memberKindOf`.
  - `openEventStream` with a fake `apiFetch` and `ReadableStream`: ready, signal, unknown kind ignored, 404 throws `StreamUnavailableError`, 503 throws a plain error.
  - Client: 404 goes to `stopped` with no retry, plus a member-kind test already exists.
  - A markup test with `renderToStaticMarkup` for the bell and the empty panel: aria attributes, the `sr-only` label, "99+".
- Keep the hooks thin: effects only wire the pure pieces together.
- Playwright at review: approve a request as Manager, and the requester's bell updates within about a second. Also check 390 px layout, keyboard (open, Esc, focus return, Tab in panel), "Mark all read", and the stream blocked (poll within 30 s).

## Risks
- **HTTP/1.1 connection budget.** Check-in has two streams (room and member). Browsers allow about 6 connections per origin across all tabs of one browser. On HTTP/1.1, three check-in tabs would use all six, and `apiFetch` calls queue behind the streams, so pages appear to hang. Hidden tabs release their stream, which helps. Ming's verification of the protocol is still pending. If it is HTTP/1.1, a cross-tab leader (Web Locks plus BroadcastChannel) is needed before shipping. I suggest placing the provider behind a seam (`useMemberEvents`) so a leader election can replace it later without touching the bell.
- **Per-member cap follow-up.** If it lands with a limit of 8, 503 on the 9th tab is normal and must degrade to polling quietly, not an error toast.
- **Read race.** Covered above. A notification landing between list and read-all is lost unseen unless per-id marking is used.
- **Token expiry and 60 min.** The stream ends cleanly after a long live period, so the client reconnects at once. The `ready` refetch re-syncs. A deactivated member keeps the stream but every refetch is gated, so the bell shows 403 handling from `apiFetch` (`ApiAccessError` stops the client). Make sure the UI does not show a stale count after `stopped`.
- **Org switch or sign-out.** State must reset, or the previous org's count flashes. Key everything on org and `sub`.
- **Double-counting with other badges.** The nav has its own badges (requests, handoffs). The bell is a separate count. No overlap is expected, but check that the copy does not confuse them.

## Open questions
1. Which routes does each `entity.type` link to (seat, seat_request, device, device_handoff)? Does a seat or room page exist per role, and what does a member see for a seat they no longer have (`seat_released`)? I have not verified the targets.
2. "Opening marks items read": should it mark the loaded page only (per-id), everything (`read-all`), or only on item click? I recommend per-id for loaded unread plus the explicit "Mark all read". Ming should confirm.
3. 503 backoff floor: accept the existing 1 s start, or force 15 to 30 s? And is the per-member cap of 8 going into SIM-093.2 or a separate ticket?
4. HTTP protocol of the public origin: if HTTP/1.1, is cross-tab sharing in scope here or a follow-up ticket gating release?
5. Should `StreamUnavailableError` (404) live in the shared client (`src/lib/realtime/client.ts`, touched by SIM-093.4 already, no open conflicts) or be a hook-level wrapper? I recommend the shared client.
6. Poll cadences (live 120 s, down 30 s): any existing D76 or D92 cadence constants to reuse for consistency with the room hook?
7. Should the panel show unread-only versus all? The ticket says "list newest first", so I assumed all, with unread highlighted.

Relevant files:
- `/home/user/simap/work/tickets/SIM-093.2/ticket.md`
- `/home/user/simap/src/lib/realtime/client.ts`
- `/home/user/simap/src/ui/checkin/useRoomEvents.ts`
- `/home/user/simap/src/ui/AppShell.tsx`
- `/home/user/simap/src/ui/AppShellView.tsx`
- `/home/user/simap/src/ui/requests/useRequestBadge.tsx`
- `/home/user/simap/src/server/notifications/read.ts`
- `/home/user/simap/src/lib/notifications/types.ts`
- `/home/user/simap/src/lib/validate/notifications.ts`
- `/home/user/simap/src/app/api/me/notifications/` (routes)
