# SIM-093.2 consult (UX / architecture): notifications bell

## Findings

**Spec (NTF-01):** bell in the shell shows the unread count. Opening it lists the member's notifications, newest first, each with short text and time. The member marks them read. New items arrive over the D93 SSE signal, with polling as fallback while the stream is down. No email, no push, no preferences.

**Server is already there (SIM-093 / 093.4):**
- `GET /api/me/notifications` returns `{items: NotificationDto[], nextCursor}`. Page default is 20, max 50.
- `GET /api/me/notifications/unread-count` returns `{unread}`.
- `POST /api/me/notifications/[id]/read` and `/read-all` exist. Both are idempotent, and `read-all` returns a count.
- `GET /api/me/events` is the member SSE stream. It sends `{kind}` signals with no data, and the client must ignore unknown kinds. It answers 404 or 503 before the stream opens, and it closes at token expiry (`expiresAt`).
- `src/ui/checkin/useRoomEvents.ts` is the only existing SSE client. It is the pattern to copy, since the stream needs the bearer token and so cannot use plain `EventSource`.

**DTO:** `{id, kind, entity:{type,id}, payload:{seat?,room?,reason?}, readAt, createdAt}`.
- The payload carries seat code and room code only. It has no device name, requester name or actor.
- `reason` is one of `room_disabled`, `room_deleted`, `member_deactivated`, `other_request_approved`, `replaced`.
- 11 kinds exist. Only the first four are written today (`seat_request_approved`, `seat_request_rejected`, `seat_assigned`, `seat_released`). SIM-093.3 adds the device and `work_*` kinds.
- Entity types are `seat`, `seat_request`, `device` and `device_handoff`.

**Shell:** `src/ui/AppShellView.tsx` header is `h-16`. From left to right it holds the logo and org name, an optional dev-token chip, switch-org, a spacer, `ThemeToggle`, the refresh-permissions icon, sign-out and the avatar. The 390 px header is already tight, with four or five icon buttons.

**Kit and patterns to reuse:**
- `IconButton` from `./Button`, `Icon` (Material symbol names), `badgeText(n)` in `src/ui/requests/request-badge.ts` (shows "9+" style overflow via `shellCopy.badge.overflow`), and the `state-layer` class.
- The nav badge pattern is a visual pill marked `aria-hidden` plus an `sr-only` text. It is coloured `danger-tint`, and the number is the non-colour signal.
- `HelpFab` is the in-repo disclosure pattern: `aria-expanded`, `aria-controls`, Esc closes and returns focus to the trigger, outside `pointerdown` closes, and a pathname change closes.
- `useRequestBadge` and `RequestBadgeProvider` are the pattern for a badge hook. It keeps a sequence guard so a stale fetch cannot overwrite a newer value, and it refreshes on focus and visibility.
- Copy goes in `src/ui/copy/notifications.ts`, exported as `notificationsCopy` with `as const`. Strings that take values are small pure functions, and per-enum labels use `satisfies Record<Id,string>`. `no-literals.test.ts` fails on literal JSX text and on `aria-label` or `title` literals.

**Link targets that already exist:**
- `/rooms/<code>?seat=<seat>` via `manageSeatHref`. It is Manager+ only.
- Check-in view `/?room=<code>&seat=<code>`. It opens the room and seat after check-in (D109).
- `/devices/<id>` via `deviceDetailHref`.
- `/approvals` and the portal `/portal?tab=...`. The valid `tab` values still need checking in `parsePortalTab`.
- `roomDetailHref` returns null for the room codes `.` and `..`.

## Recommendations

### 1. Placement (AC1)
- Put the bell in the header between `ThemeToggle` and the refresh-permissions button. It is the primary per-member signal, so keep it near the avatar. Render it for every tier whenever `session` is set. Do not render it signed out.
- It is an `IconButton`-style button with icon `notifications`, 40–44 px tap target (the `min-h-control` token). The label is copy-driven. When unread is above 0 it reads like "Notifications, 3 unread"; otherwise "Notifications".
- At 390 px, hide the lowest-value controls to make room, or let the org name truncate harder (it already uses `max-w-[40vw] truncate`). Do not drop the bell. Check the real width in the Playwright pass. If the header overflows, move refresh-permissions into the panel footer or the help menu. That is a shell decision, so flag it to the orchestrator rather than doing it silently.
- Keep the panel's state in a new `NotificationsBell` component under `src/ui/notifications/`, with pure helpers in `notifications-state.ts`. Pass the bell into `AppShellView` as a prop or a small child so the view stays presentational and renderable without a router.

### 2. Unread count presentation (not colour alone)
- Numeric pill on the icon corner, reusing the nav badge geometry and `badgeText` ("9+" above 9; consider "99+" only if the shared helper changes, which is out of scope).
- Pill is `aria-hidden`. The button's accessible name carries the count (`copy.bell.label(n)`), so it is not read twice.
- The bell icon switches to `filled` when unread > 0, as a second non-colour cue. The pill has a border in the surface colour to separate it from the icon.
- Add a polite live region (`sr-only`, `aria-live="polite"`) that announces "N new notifications" only when the count increases from an SSE or poll refresh. Do not announce on first load.
- Also keep the tab-title behaviour untouched (D104 is chat only).

### 3. Panel layout
- **Desktop (>= md):** a popover anchored under the bell, right-aligned, about 24 rem wide, `max-h` about 70 dvh, scrolling inside. Header row has the title "Notifications" and the "Mark all read" button. Then a `<ul>` of items. Then a "Load more" button at the bottom.
- **390 px:** the same component as a fixed sheet below the header. It sits `inset-x-2 top-16`, or full width, with `max-h: calc(100dvh - 4rem - bottom bar - safe-area)`. The bottom bar is about 4 rem (`min-h-16`), so leave it visible. The panel needs `z-index` above `HelpFab` (z-30) and below the dialogs.
- Do not use a modal dialog. It is a disclosure popover like `HelpFab`: outside click and Esc close it, and a route change closes it.
- Item layout: unread dot or bold weight plus a visible "New" text chip (not colour only), then the text line, then the relative time (`<time dateTime>` with a `title` of the absolute time). Each item is one `Link`, so the whole row is the hit target (min 44 px high).
- Read items use secondary text colour and no chip.

### 4. Keyboard and focus (AC3)
- The trigger is a `<button>` with `aria-expanded` and `aria-controls`. Enter or Space toggles it.
- On open, move focus to the panel heading, or to the first item when there is one. The panel gets `role="region"` with `aria-labelledby`. Do not use `role="menu"` since the items are links.
- Tab moves through "Mark all read", the items and "Load more". Esc closes the panel and returns focus to the trigger. A pointer outside closes it without stealing focus.
- Activating an item link navigates, and the pathname-change effect closes the panel. Do not trap focus.
- "Mark all read" is disabled (not hidden) at 0 unread. When it is clicked, keep focus on the button.
- After "Load more" appends rows, keep focus on the button if more remain. Otherwise move focus to the first newly added item, and announce the new rows politely.

### 5. Item text and link targets per kind
Copy functions take `payload` and build the sentence. Use `payload.seat` and `payload.room` when present. Fall back to a generic sentence without them, because the entity may be gone and codes may be missing. Names and codes are data, not copy.

| Kind | Text (EN) | Link |
|---|---|---|
| `seat_request_approved` | "Your request for seat {seat} in {room} was approved." | `/?room=<room>&seat=<seat>` (check-in view, any tier); else `/portal` |
| `seat_request_rejected` | "Your request for seat {seat} in {room} was rejected." plus the reason suffix | `/portal` (My requests tab). Check `parsePortalTab` for the right tab value |
| `seat_assigned` | "Seat {seat} in {room} was assigned to you." | `/?room=&seat=` |
| `seat_released` | "Your seat {seat} in {room} was released." plus the reason suffix | `/portal` (My seat). The seat may no longer be yours |
| `device_transfer_waiting` | "A device transfer to you is waiting." | `/devices/<entity.id>` or the device page |
| `device_return_confirmed` | "Your device return was confirmed." | `/devices/<id>` |
| `device_extension_approved` / `_rejected` | "Your extension request was approved / rejected." | `/devices/<id>` |
| `work_seat_request` | "A new seat request is waiting." | `/approvals` |
| `work_device_return` | "A device return is waiting for confirmation." | `/devices/<id>` (an Admin confirms) |
| `work_device_extension` | "A device extension request is waiting." | `/devices/<id>` |

- Reason suffix (`payload.reason`) as a short clause: `room_disabled` "because the room was disabled", `room_deleted` "because the room was deleted", `member_deactivated` "because your account was deactivated", `other_request_approved` "because another request was approved", `replaced` "because it was replaced". Use `satisfies Record<NotificationReason,string>` so a new reason breaks the build.
- Entity type decides the target, not the kind. This keeps link building one pure function, `notificationHref(dto): string | null`, with unit tests per kind and for missing payload codes. `entity.type` `seat` and `seat_request` go to the check-in or portal route. `device` and `device_handoff` go to `/devices/<id>`. For `device_handoff`, confirm whether `entity.id` is a handoff id and not a device id before linking `/devices/<id>`. The server shape for the 093.3 kinds is not written yet, so fall back to `/devices`.
- Use the check-in link (`/?room=&seat=`) rather than `/rooms/<code>?seat=`, because the latter is Manager+ only (R6 and tier hiding). A User must never get a dead link.
- Unknown `kind` (a newer server): show a generic "You have a new notification." with no link. Do not throw. This matches the "ignore unknown kinds" rule on the stream.
- For a room code that `roomDetailHref` would collapse, produce no link (render the text, not a link).

### 6. Mark-read behaviour
- AC says "opening the list marks them read". Recommended: on open, call `read-all` once the list has loaded and been shown, but keep the items' "New" chips for the current session so the member can see which ones were new. The bell count drops to 0 at once. Do not mark on a timer.
- If the member opens the list, the panel shows items already loaded. Marking only the loaded page would leave older unread rows unread, so `read-all` is the right call, not per-item reads. Per-item `POST /:id/read` is still used when an item link is clicked while that item is unread. This covers a case where read-all failed.
- Optimistic update with rollback: set the local count to 0 and flip `readAt`, then restore the previous state and show an inline error on failure. The calls are idempotent (R7), so `apiFetch` re-sending is safe.
- Mark read must only be triggered by a user action (opening). Never mark on SSE arrival while the panel is closed.
- "Mark all read" button covers the case where new items arrive while the panel is open (these should appear at the top, still marked "New").
- Add a sequence guard like `useRequestBadge` so a slow count fetch cannot overwrite a newer value after mark-read.

### 7. Refresh: SSE and polling fallback
- A `useNotificationSignal` hook, modelled on `useRoomEvents`. It opens `/api/me/events` with the bearer token, and on any signal refetches the unread count. If the panel is open it also refetches the first page and merges by id.
- Fallback: when the stream is down (open failed, closed, or 404/503), poll `unread-count` every 60 s while the tab is visible. Stop polling on a 401/403 sign-out. Reconnect with backoff, and while connected skip polling. Refresh also on window focus and `visibilitychange`, as `useRequestBadge` does.
- Reconnect on token refresh, since the server closes the stream at `expiresAt`. Reopen after a short delay and do one count refresh after each reconnect to cover missed signals (signals carry no data and are not replayed).
- Keep pure state in helpers (`applyCount`, `mergePage`, `markAllLocal`, `nextPollDelay`) so they can be unit tested without a DOM (D2).
- Org switch or sign-out must reset the state and close the stream. The `useSession` change should trigger this.

### 8. Empty, loading and error states
- **Loading** (first open): 3 skeleton rows with `aria-busy="true"` on the list. If the count is already known, the bell shows it and the panel does not block.
- **Empty:** icon plus "No notifications yet." and the retention hint "Notifications are kept for 30 days." No call to action. "Mark all read" disabled.
- **List error:** inline `role="alert"` message "Could not load notifications." plus a "Try again" button. Keep any previously loaded items visible. Error copy lives in `notificationsCopy.errors`, and maps through the shared API error copy where one exists (`src/ui/copy/api.ts`).
- **Count error:** keep the last count silently, as `useRequestBadge` does. Do not show an error on the bell.
- **Mark-read error:** roll back, show an inline message, keep the panel open.
- **Load-more error:** inline message next to the button. Keep the existing rows.
- **Pagination:** newest first, cursor from `nextCursor`, "Load more" button (not infinite scroll, for keyboard and screen-reader clarity). Append and de-dupe by id.
- **30-day retention:** items older than 30 days vanish from reads. The end of the list can say nothing about it; only the empty state mentions it.

### 9. Test plan (R5, D2)
- Unit tests for: `notificationHref` per kind and for missing payload, `notificationText` per kind and reason (including unknown kind), count presentation (`badgeText`, accessible label), list merge and de-dupe, optimistic mark-all and rollback, and poll/SSE state transitions.
- Add `notifications.ts` copy to the `copy.test.ts` and `no-literals.test.ts` scope. Both discover files, so no change is expected, but check.
- Playwright at review: approve a request as a Manager, watch the requester's bell update over SSE, then open the panel at 1280 px and 390 px, tab through it, and press Esc.

## Risks
- **Header width at 390 px.** Adding a fifth control may overflow or push the avatar out. Verify early.
- **Dead links by tier.** `/rooms/<code>?seat=` is Manager+ only, and `/approvals` is Manager+. The `work_*` kinds go only to Manager+, which is fine, but `seat_*` links must go to routes any tier can open.
- **Stale entities.** The entity ref is not a foreign key, so a link can point to a deleted seat, room or device. Landing pages must handle 404 gracefully. This is existing behaviour, but QA should try a deleted room.
- **Signal without data.** SSE gives no payload. A missed signal while the stream reconnects means a stale count until the next refresh, so refresh on reconnect and on focus.
- **Mark-read race.** A notification arriving between "list loaded" and `read-all` would be marked read without being seen. Mitigation: `read-all` only after the list has loaded, and show a "New" chip kept locally. The server `read-all` has no "up to id" bound, so this is a small, accepted gap unless you add a bound (a server change, out of scope for this ticket).
- **Two sources of truth for the count** (the count endpoint and the list). Use one state store with the sequence guard.
- **Dependency on 093.3.** The device and `work_*` kinds are not written yet, and their entity ids and payloads are unconfirmed. The UI must handle them defensively. Do not build device deep links on a guessed id shape.
- **Stacking.** The panel must sit above `HelpFab` (`z-30`) and the nav (`z-[45]` on the rail). Check on both layouts.

## Open questions
1. At 390 px, which header control gives way if it overflows: refresh-permissions, the theme toggle, or the org name?
2. Should opening the panel mark all unread rows read (the ticket's wording, recommended here with a local "New" chip), or only the rows actually shown? The two differ when more than one page is unread.
3. For `seat_request_rejected` and `seat_released`, where should the link go: the portal tab, or the check-in view? Check `parsePortalTab` for the tab names. Also confirm that a User can open `/?room=<code>&seat=<code>` for a room they no longer have a seat in.
4. For `device_handoff` and the `work_device_*` kinds, will `entity.id` be the device id or the handoff id in SIM-093.3? This decides the link `/devices/<id>`.
5. Is "9+" enough for the count, or is "99+" wanted? It would need a change to the shared `badgeText`.
6. Should the sign-out and org-switch paths explicitly close the SSE stream, or is relying on the session context unmount enough?

Relevant files: /home/user/simap/docs/spec-v1.md (NTF-01, line 935), /home/user/simap/src/ui/AppShellView.tsx, /home/user/simap/src/ui/HelpFab.tsx, /home/user/simap/src/ui/requests/useRequestBadge.tsx, /home/user/simap/src/ui/requests/request-badge.ts, /home/user/simap/src/ui/checkin/useRoomEvents.ts, /home/user/simap/src/ui/checkin/checkin-seat-actions.ts, /home/user/simap/src/lib/nav.ts, /home/user/simap/src/lib/notifications/types.ts, /home/user/simap/src/lib/notifications/build.ts, /home/user/simap/src/app/api/me/notifications/ (list, unread-count, read, read-all), /home/user/simap/src/app/api/me/events/route.ts, /home/user/simap/src/ui/README.md.
