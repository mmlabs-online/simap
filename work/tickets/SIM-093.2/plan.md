Status: READY

# Plan — SIM-093.2: Notifications bell in the app shell: unread count, list, mark read

This plan covers **slice 1 only**: the bell, the unread count, the list, links, mark read, and polling refresh. The
SSE stream (`GET /api/me/events`) moves to slice 2. See `## Split proposal` for why.

## Scope summary
- `docs/spec-v1.md` NTF-01 *Shell* (line 942): "A bell in the shell (SHL-01) shows the member's unread count. Opening it
  shows a list of their notifications, newest first, each with a short text and its time; the member marks them read."
- NTF-01 *Shell* (line 944): "New notifications reach an open tab over the D93 signal mechanism (Postgres LISTEN/NOTIFY
  + SSE); while the stream is down the app falls back to polling." Slice 1 ships the polling half. Slice 2 ships the
  stream.
- NTF-01 *Rules* (line 960): "a member reads and marks only their own notifications; another member's id answers 404
  (SYS-01). Mark-read is idempotent (`apiFetch` may re-send, R7)." No API change. The client treats a 404 on mark-read
  as done.
- NTF-01 *Rules* (line 964): "No email, no push (Web Push stays limited to chat mentions, D105), no notification
  preferences and no digests."
- D118: "Bell with unread count in the shell, a list, mark read; delivered over the existing SSE signal (D93) with
  polling fallback."
- D108 (1), (5): a User has no Rooms pages. The check-in view `/checkin?room=&seat=` is the room map for every tier.
  So seat links go there, never to `/rooms/<code>`.
- D36: UI copy is English and lives in copy files. The ticket names `src/ui/copy/notifications.ts`.
- Ticket scope: "Bell icon button in the shell header (every tier, desktop and 390 px) with the unread count (not colour
  alone). Panel/list: newest first, paginated, each item links to its seat, request or device; opening marks items
  read; 'Mark all read'."

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1a | The bell shows the unread count for the signed-in member in the current org. | `NotificationBellView.test.tsx` › "count pill is aria-hidden; button name carries the count"; › "no pill at 0; 9+ above 9". `AppShellView.test.tsx` › "bell slot renders before the refresh button for every tier, not signed out". Local run (`pnpm dev` + `pnpm seed:dev`): as a Manager, approve a User's pending request. Signed in as that User in another browser profile, the bell shows 1 within about 60 s (poll) or at once on focus or route change. |
| 1b | The count updates without a page reload (slice 1: polling fallback). | `notifications-state.test.ts` › "pollDelayMs: 60 s visible, null hidden". Local run: as above, leave the User's tab visible and idle. The count appears within about 60 s. *Updates on the SSE signal: slice 2.* |
| 2a | The list shows the member's notifications, newest first, with links; paginated. | `notifications-state.test.ts` › "mergeFirstPage/appendPage dedupe by id and keep newest-first order"; › "notificationHref per kind"; › "notificationText per kind, reason and missing payload". `NotificationBellView.test.tsx` › "items are links; read rows have no New chip; Load more only with a cursor"; › "empty, loading, error states". Local run: open the bell. Each row's link opens the expected page (table in Approach step 4). |
| 2b | Opening the list marks the shown items read. | `notifications-state.test.ts` › "unreadToMark: only shown unread items, never twice"; › "markReadLocal / rollback". Local run: with 2 unread, open the panel. The rows keep the "New" chip while the panel stays open. The bell count drops to 0. Close and reopen: no "New" chips. DevTools Network shows one `POST /api/me/notifications/<id>/read` per unread row shown, and no `read-all`. |
| 2c | "Mark all read" works. | `notifications-state.test.ts` › "markAllLocal and rollback". Local run: with 25 unread (`seed:dev` or repeated approvals/assignments), open the panel. Rows shown get marked and the bell shows 5. Click "Mark all read": the bell shows 0 and the button is disabled. |
| 3 | Works at 390 px and by keyboard. | `NotificationBellView.test.tsx` › "trigger aria-expanded/aria-controls; panel is a labelled region". Playwright at review, 390×844 and 1280×800: the bell is visible and no header control is cut off; the panel fits the viewport and scrolls inside. Keyboard: Tab to the bell, Enter opens it and focus moves to the panel heading. Tab reaches "Mark all read", each item and "Load more". Esc closes and focus returns to the bell. Tab past the last control closes the panel. Enter on an item navigates and the panel closes. |

## Ming verification after merge
- None for slice 1. Slice 2 depends on the public-origin protocol check (HTTP/2 or HTTP/1.1) that SIM-093.4 left to
  Ming (`work/tickets/SIM-093.4/plan.md:60`).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/icons.ts` | Add `"notifications"` to `ICON_NAMES`, after `"meeting_room"` and before `"palette"` (alphabetical). | `Icon` accepts only listed names, and the font subset needs the name. | no |
| `src/ui/copy/notifications.ts` (new) | `notificationsCopy` (`as const`): `bell.label(n)`, `title`, `markAll`, `loadMore`, `newChip`, `unreadSr`, `empty`, `retentionHint`, `loading`, `retry`, `errors.{list, markRead, markAll, loadMore}`. Also `kinds` as `satisfies Record<NotificationKind, (p: NotificationPayload) => string>`, `reasons` as `satisfies Record<NotificationReason, string>`, `unknown`, and `time.{justNow, minutes(n), hours(n), days(n)}`. | D36 and the ticket. | no |
| `src/ui/notifications/notifications-api.ts` (new) | `createNotificationsApi(apiFetch)` with `unreadCount()`, `list(before?)`, `markRead(id)`, `markAll()`. Returns a result and never throws. Same shape as `src/ui/requests/requests-api.ts:33-55`, with DTO shape checks. | One client for the four existing routes. | no |
| `src/ui/notifications/notifications-state.ts` (new) | Pure helpers: `notificationHref`, `notificationText`, `mergeFirstPage`, `appendPage`, `unreadToMark`, `markReadLocal`, `markAllLocal`, `relativeTime`, `absoluteTime`, `pollDelayMs`, `chunks`, constants `POLL_MS`, `MARK_CONCURRENCY`. | Pure logic first, tested without a DOM (D2). | no |
| `src/ui/notifications/NotificationsProvider.tsx` (new) | Client context: count (with a `seq` guard), list state, open state, actions, refresh triggers, poll timer, mark-on-open. | Holds state in the shell, like `RequestBadgeProvider`. | no |
| `src/ui/notifications/NotificationBellView.tsx` (new) | Presentational trigger and panel. Props only, no hooks; element ids (panel, heading) come in as props from `NotificationBell` (`useId`). | Testable with `renderToStaticMarkup`. | no |
| `src/ui/notifications/NotificationBell.tsx` (new) | Client wiring: reads the context, handles Esc, outside pointerdown, focus-out, pathname close, and focus moves. Renders `NotificationBellView`. | Keyboard and disclosure behaviour (AC3). | no |
| `src/ui/AppShellView.tsx` | Add a `bell?: ReactNode` prop, rendered after `<ThemeToggle />` inside the `session &&` block before the `sync` button (`:182-191`). Add `has-[[data-slot=notification-panel]]:z-[35]` to the header class (`:141`). | Bell placement; the panel must stack above `HelpFab` (z-30) and the bottom bar (z-10). | no |
| `src/ui/AppShell.tsx` | Wrap in `<NotificationsProvider>` (inside `HandoffBadgeProvider`, `:59`). Pass `bell={<NotificationBell pathname={pathname} />}` to `AppShellView` (`:33-47`). | Wires the bell into the real shell. | no |
| `src/ui/notifications/notifications-state.test.ts` (new) | Unit tests (below). | R5. | no |
| `src/ui/notifications/notifications-api.test.ts` (new) | Unit tests with a fake `apiFetch` (below). | R5. | no |
| `src/ui/notifications/NotificationBellView.test.tsx` (new) | Markup tests (below). | R5 and AC3. | no |
| `src/ui/AppShellView.test.tsx` | One new case for the bell slot. | Shell contract. | no |

No file matches a High path in `.github/risk-tiers.yml` / `loop.config.md`. The plan approval gate does not apply.

## Data model / migration
None.

## API contract
None. The plan uses the existing routes unchanged:
- `GET /api/me/notifications?before=<cursor>` → `{items: NotificationDto[], nextCursor: string | null}`. The default
  limit is 20 (`src/app/api/me/notifications/route.ts`, `src/lib/validate/notifications.ts`).
- `GET /api/me/notifications/unread-count` → `{unread: number}`.
- `POST /api/me/notifications/[id]/read` → `{notification: NotificationDto}`. Returns 404 `not_found` for an unknown,
  other-member or expired id.
- `POST /api/me/notifications/read-all` → `{updated: number}`.

All four are `tier: "user"`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `notifications-state.test.ts` › "notificationHref: seat_request_approved and seat_assigned → /checkin?room=&seat= (encoded, diacritics, spaces, &, #)" | AC2a, D108 |
| same › "notificationHref: room missing or empty → /portal; seat missing → /checkin?room= only" | AC2a, null fields |
| same › "notificationHref: seat_request_rejected and seat_released → /portal" | AC2a |
| same › "notificationHref: device_* with entity device → /devices/<id> encoded; other entity → /portal?tab=devices" | AC2a, SIM-093.3 defence |
| same › "notificationHref: work_seat_request → /approvals; work_device_* with device entity → /devices/<id>, else /devices" | AC2a |
| same › "notificationHref: unknown kind → null" | newer-server defence |
| same › "notificationText: every NOTIFICATION_KINDS entry has text; seat and room codes are inserted as given (Vietnamese diacritics kept)" | AC2a, copy exhaustiveness |
| same › "notificationText: reason suffix per NOTIFICATION_REASONS; missing seat/room → generic sentence; unknown kind → notificationsCopy.unknown" | AC2a |
| same › "mergeFirstPage/appendPage dedupe by id and keep newest-first order (createdAt desc, then id desc); appendPage keeps loaded rows" | AC2a, pagination |
| same › "mergeFirstPage keeps already-loaded older rows and takes the server's readAt for rows it returns" | AC2a |
| same › "unreadToMark: only shown rows with readAt null, minus ids already attempted" | AC2b |
| same › "markReadLocal sets readAt only for the given ids; rollback restores null" | AC2b |
| same › "markAllLocal sets readAt on every unread row and leaves read rows unchanged" | AC2c |
| same › "relativeTime: <1 min just now, minutes, hours, days; future instants clamp to just now; invalid string returns itself" | AC2a |
| same › "absoluteTime formats in Asia/Ho_Chi_Minh (UTC 17:30 → next day 00:30)" | UTC vs UTC+7 |
| same › "pollDelayMs: 60 s visible, null hidden" | AC1b |
| same › "chunks splits ids into groups of MARK_CONCURRENCY" | AC2b |
| `notifications-api.test.ts` › "unreadCount reads {unread}; a non-number is internal" | AC1a |
| same › "list sends before= encoded and reads items/nextCursor; drops malformed items, keeps unknown kinds" | AC2a |
| same › "markRead POSTs /api/me/notifications/<id>/read with the id encoded; 404 → {ok:false, code:'not_found'}" | AC2b |
| same › "markAll POSTs read-all and reads {updated}" | AC2c |
| same › "ApiAccessError → access code; network error → unavailable; never throws" | R7, error shape |
| `NotificationBellView.test.tsx` › "count pill is aria-hidden; button name carries the count (bell.label(3)); icon filled only when unread > 0" | AC1a, not colour alone |
| same › "no pill at 0; 9+ above 9 (badgeText)" | AC1a |
| same › "trigger aria-expanded/aria-controls; panel is a labelled region (section aria-labelledby heading), not role=dialog or menu" | AC3 |
| same › "items are links (href from notificationHref); a row with a null href renders without a link; unread rows show the New chip and the sr-only unread text; read rows do not" | AC2a, AC2b |
| same › "time element has dateTime=createdAt and title=absoluteTime" | AC2a |
| same › "Mark all read disabled at 0 unread; Load more only when nextCursor is set" | AC2c, pagination |
| same › "empty state shows empty text and retention hint; loading sets aria-busy; error renders role=alert with Retry" | states |
| same › "panel carries data-slot=notification-panel" | stacking hook |
| `AppShellView.test.tsx` › "bell slot renders after the theme toggle and before the refresh button for every tier; not rendered signed out" | AC1a |

`src/ui/copy/copy.test.ts` and `no-literals.test.ts` find the new copy file and components on their own (`import.meta.glob` /
`readdirSync`). They must stay green. No literal JSX text, `aria-label` or `title` in the new components.

## Approach
1. **Icon and copy.** Add `"notifications"` to `src/lib/icons.ts`. Write `src/ui/copy/notifications.ts` per the
   table above. Item sentences follow the ux consult §5 table, for example:
   - "Your request for seat {seat} in {room} was approved."
   - Fallback without codes: "Your seat request was approved."
   - Reason suffix: ", because the room was disabled" (and so on).

   Seat and room codes are data, inserted as received. The bell label is "Notifications" at 0 and
   `Notifications, ${n} unread` above 0 (the exact number, not "9+").

2. **API client** (`notifications-api.ts`). Copy the `call<T>` shape from `requests-api.ts:33-55`, including the
   `errorCode` reader and the `ApiAccessError` mapping. `isNotificationDto` checks:
   - `id`, `kind` and `createdAt` are strings;
   - `entity` is an object with string `type` and `id`;
   - `readAt` is a string or null;
   - `payload` is an object.

   Unknown `kind` strings are kept. The view handles them. Path ids use `encodeURIComponent`.

3. **Pure state** (`notifications-state.ts`). List order is `createdAt` desc, then `id` desc. The server sends one
   fixed UTC microsecond format, so string compare is time order (same reasoning as `request-badge.ts:7-10`).
   - `mergeFirstPage(prev, page)` replaces rows by id and keeps older loaded rows.
   - `appendPage` dedupes.
   - `unreadToMark(items, attempted)`.
   - `markReadLocal(items, ids, at)` and the inverse for rollback.
   - `markAllLocal(items, at)`.
   - `relativeTime(createdAt, now)` uses copy functions.
   - `absoluteTime(createdAt)` uses an own `Intl.DateTimeFormat("en-GB", {timeZone: "Asia/Ho_Chi_Minh", ...})`, same
     options as `src/ui/audit/audit-state.ts:30-38`. Do not import the audit module.
   - `pollDelayMs(visible)` returns `POLL_MS` (60 000) or null.
   - `chunks(ids, MARK_CONCURRENCY = 4)`.

4. **Links** (`notificationHref(dto): string | null`). The **kind** picks the destination family, because the kind
   encodes the recipient's role (`work_*` = Manager+). Otherwise a link could point to a page the tier cannot use.
   The **entity** only refines device links. Seat links use `checkinRoomHref(CHECKIN_PATH, room, seat ?? null)` from
   `@/lib/room-switcher` and `@/lib/nav`, which encodes through `URLSearchParams`.

   | Kind | Link |
   |---|---|
   | `seat_request_approved`, `seat_assigned` | `/checkin?room=<room>&seat=<seat>` (every tier, D108). `/portal` when `payload.room` is missing or "". |
   | `seat_request_rejected`, `seat_released` | `/portal` (the My seat tab is the default: `portal-state.ts:9-11`, `portalTabHref`). The seat may no longer be the member's. |
   | `device_transfer_waiting`, `device_return_confirmed`, `device_extension_approved`, `device_extension_rejected` | `entity.type === "device"` → `deviceDetailHref(entity.id)`, else `portalTabHref("/portal", "devices")` (= `/portal?tab=devices`). |
   | `work_seat_request` | `/approvals`. |
   | `work_device_return`, `work_device_extension` | `entity.type === "device"` → `deviceDetailHref(entity.id)`, else `/devices`. |
   | unknown | `null` (text only, no link). |

5. **Provider** (`NotificationsProvider.tsx`, `"use client"`). It uses `useApiFetch()` (`../auth/api-fetch-context`)
   and `useSession()`, and does nothing when signed out.

   State: `{unread, items, nextCursor, open, status: "idle"|"loading"|"ready"|"error", error, newIds, now}`.

   **Count refresh** (`refreshCount`):
   - It runs on mount, on a `pathname` change (passed in from `AppShell`), on window `focus`, on `visibilitychange` to
     visible, and on a poll timer re-armed with `pollDelayMs(document.visibilityState === "visible")`.
   - It uses the `seq` guard from `useRequestBadge.tsx:63-69`. Every local `setUnread` bumps `seq`, so an older fetch
     never overwrites a newer value.
   - A failure keeps the last count silently.
   - An access-code failure (`unauthenticated`, `forbidden`, `member_deactivated`, `org_required`) stops the poll
     timer. `apiFetch` has already handled the session.

   **Open:**
   - Set `open`, `now = Date.now()` and `status: "loading"` (unless rows are already loaded), then fetch page 1 and
     `mergeFirstPage`.
   - `newIds` = ids of loaded rows with `readAt === null`, merged as rows load. This follows the `mergeNewIds` idea in
     `request-badge.ts:22-29`. `newIds` is cleared on close.
   - While open, every poll tick also refetches page 1.

   **Mark on open** (decision, see Specialist input):
   - An effect on `[open, items]` takes `unreadToMark(items, attempted)` and records the ids in an `attempted` ref.
   - It applies `markReadLocal` optimistically and lowers `unread` by that number (not below 0).
   - It then POSTs `[id]/read` in `chunks` of 4 (`Promise.all` per chunk).
   - Per id: ok or `not_found` (expired or gone) counts as done. Any other failure rolls back that row's `readAt`,
     removes the id from `attempted`, and sets `errors.markRead` inline.
   - After the batch, it calls `refreshCount()` for the true count.
   - "Load more" rows are marked the same way, because they are now shown.

   **Mark all read:** apply `markAllLocal`, set `unread = 0`, then `POST read-all`. On failure, restore the previous
   items and count and show `errors.markAll`. Always `refreshCount()` after.

   **Load more:** call `list(nextCursor)`, then `appendPage`. A failure sets the inline `errors.loadMore` and keeps the
   rows.

   **Org switch and sign-out:** the shell remounts under `Fragment key={view.generation}`
   (`src/ui/auth/AuthGate.tsx:250-253, :621`), and sign-out unmounts it. All state resets without extra code. Do not
   add a reset path.

6. **View** (`NotificationBellView.tsx`, presentational). The root is `<div className="relative flex-none">`.

   **Trigger:** a native `<button type="button">` styled like `IconButton` (`size-control`, `state-layer`,
   `rounded-lg`) with:
   - `aria-label` and `title` = `bell.label(unread)`;
   - `aria-expanded`, and `aria-controls` (set only when open);
   - `<Icon name="notifications" filled={unread > 0} />`;
   - the pill from `badgeText(unread)` (`src/ui/requests/request-badge.ts:32`), `aria-hidden`, with the same classes
     as the nav pill (`AppShellView.tsx:106-110`).

   **Panel:** `<section id aria-labelledby={headingId} data-slot="notification-panel">`.
   - Header row: `<h2 id tabIndex={-1}>` title and a text "Mark all read" button, disabled at 0 unread.
   - Body: a `<ul>` of rows, `aria-busy` while loading.
   - Each row is a `next/link` `Link` when the href is not null, or a `div` otherwise, with `min-h-control`. It holds:
     - the unread dot (`aria-hidden`) and a visible "New" chip (from `newIds`), plus an sr-only "Unread" text;
     - the sentence;
     - `<time dateTime={createdAt} title={absoluteTime}>{relativeTime}</time>`.
   - Read rows use `text-text-secondary`.
   - Footer: "Load more" when `nextCursor` is set.
   - Empty: text plus the retention hint.
   - Error: `role="alert"` plus "Try again".

   **Layout:**
   - Below md: `fixed inset-x-2 top-16 max-h-[calc(100dvh-8rem-env(safe-area-inset-bottom))] overflow-y-auto`, so it
     stays above the bottom bar.
   - md and up: `md:absolute md:inset-x-auto md:right-0 md:top-full md:mt-2 md:w-96 md:max-h-[70dvh]`.
   - Surface, border, `shadow-dialog`, `rounded-lg`.

7. **Wiring** (`NotificationBell.tsx`). This follows the `HelpFab.tsx:39-57` disclosure pattern:
   - The panel closes on `pathname` change, on outside `pointerdown`, and on `focusout` when `relatedTarget` is
     outside the root.
   - Esc closes it and returns focus to the trigger.
   - On open, after the panel renders, focus moves to the heading.
   - After "Mark all read", focus stays on the button.
   - No focus trap.

8. **Shell.**
   - `AppShellView` gets `bell?: ReactNode`, rendered after `<ThemeToggle />` in the `session &&` fragment, before the
     `sync` `IconButton`.
   - The header class gains `has-[[data-slot=notification-panel]]:z-[35]`. The header is a flex item with
     `z-[5]` (`AppShellView.tsx:141`), so its stacking context sits below `HelpFab` (`z-30`) and the mobile bottom bar
     (`z-10`). This lifts it only while the panel is open. It stays below the md rail (`z-[45]`, which does not
     overlap) and below dialogs.
   - `AppShell` adds the provider and passes the bell.
   - `src/app/dev/shell/page.tsx` is unchanged (no bell without a provider).

9. **Checks:** `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules:
- **R1:** the new files are in `src/ui/**` and import only `@/lib/**` and `src/ui/**`. No server code.
- **R7 and R6:** no route change. All writes are idempotent, so an `apiFetch` re-send is safe.
- **R2:** no migration.
- **R3:** no env.
- **D36:** all strings come from copy (the `no-literals` test enforces this).
- **R4:** the SSE work is in slice 2.

## Specialist input used
**Disagreements, decided:**
- *Dialog (frontend) vs region (ux).* Adopted ux: a non-modal disclosure `<section>` region with no focus trap. It
  matches the in-repo `HelpFab` pattern. Items are links that navigate away. A modal role would promise a trap and an
  inert background that this panel does not give. Rejected `role="dialog"` and `aria-haspopup="dialog"`. Kept from
  frontend: focus moves into the panel on open, Esc returns focus, and Tab out closes the panel.
- *Read-all (ux) vs per-id (frontend) on open.* Adopted frontend (a): per-id `POST [id]/read` for the unread rows
  actually shown, with concurrency 4. `read-all` has no upper bound (`read-all/route.ts`), so on open it can mark a
  notification read that arrived after the list was fetched and was never seen. That contradicts "opening the list
  marks *them* read". There are at most 20 calls per page, and in practice 1–3. "Mark all read" uses `read-all`,
  because the user asked for all.
- *Links: entity decides (both) vs kind decides.* The kind decides, and the entity refines device links. The kind
  encodes the recipient's role, so no tier gets a dead link (ux risk "dead links by tier"). Verified routes:
  - `checkinSeatHref` gives `/checkin?…`, not `/?room=` as the ux consult guessed (`src/ui/search/search-state.ts:177-180`, D108).
  - `PORTAL_TABS = seat|devices|profile` (`portal-state.ts:9`).
  - `/requests` redirects to `/portal?tab=seat` (`portal-state.ts:54`).
  - Users reach `/devices/<id>` from My devices (`MyDevicesTable.test.tsx:117`).
- *Helpers in `src/lib/notifications/` (frontend) vs `src/ui/notifications/` (ux).* Adopted ux. Link and text
  building need `src/ui` helpers (`portalTabHref`) and copy, and lib must not import ui (R1).

**Adopted:**
- The bell as a `bell?: ReactNode` slot, so `AppShellView` stays presentational (both consults).
- The `seq` guard from `useRequestBadge` (both).
- The count comes from `unread-count`, not from the list (frontend).
- Keep the "New" chips while the panel is open (both).
- Optimistic updates with rollback (both).
- "Load more" button rather than infinite scroll (ux).
- `Record<NotificationKind, …>` / `Record<NotificationReason, …>` exhaustive copy (both).
- `<time>` with an absolute `title` (ux).
- Count errors stay silent (ux).
- Bell placement between the theme toggle and refresh-permissions (ux).
- Filled icon as a second non-colour cue (ux).
- `badgeText` "9+" unchanged (ux OQ5: changing the shared helper is out of scope).

**Moved to slice 2:**
- `StreamUnavailableError` in `client.ts` (404 = poll only).
- `openEventStream` extraction.
- `memberKindOf`.
- Live-aware poll cadence.
- Refetch on `ready` and `signal`.
- The 503 backoff question.
- The polite live-region announcement of new arrivals (ux §2). It only matters with push-style updates.

**Rejected:**
- A cross-tab leader (Web Locks / BroadcastChannel). It is only needed if the origin is HTTP/1.1, and that is slice 2
  or later.
- Explicit org-switch reset code. The `generation` remount already does it.
- An "Updates may be delayed" banner (optional in the frontend consult; adds copy and state for little value).

## Assumptions
- **A1 Per-id marking on open.** Opening marks only the unread rows shown (page 1, and later pages as they are
  loaded). With more than 20 unread, the bell still shows the remainder after opening, and "Mark all read" clears it.
  Ming can switch to `read-all` on open later. It is a one-line change in the provider.
- **A2 Slice 1 polls every 60 s while the tab is visible.** It does not poll while hidden. It also refreshes on mount,
  route change, focus and visible. NTF-01 allows polling as the fallback, and D24's "no polling" note in
  `useRequestBadge` is about the request badge, not this bell. `unread-count` is a single indexed count. Slice 2
  lowers this to a 180 s safety net while the stream is live (D93 (4) "safety net every 3 min").
- **A3 Link table (Approach step 4).** The device and `work_*` rows are written defensively, because SIM-093.3 has not
  fixed their entity ids. When `entity.type` is not `device` (for example `device_handoff`), the link falls back to a
  list page. SIM-093.3 may refine the table.
- **A4 Header at 390 px.** The right-hand controls are `flex-none`, and the left logo and org-name wrapper is
  `min-w-0 overflow-hidden` (`AppShellView.tsx:142`). So adding the bell cannot push a control off-screen. For a
  multi-org account (switch-org button shown) at 390 px, the org name truncates to nearly nothing and the logo may be
  clipped by a few px. Choosing which control gives way is a shell decision (ux OQ1), so it is left as a follow-up for
  Ming and not done here. The header test pins "no `simap-icon.svg` in the header" (`AppShellView.test.tsx:421`).
- **A5 `not_found` on mark-read counts as done.** The row expired (30 days) or is gone. The count refresh afterwards
  corrects the badge.
- **A6 Super-admin grant or no member row.** The routes return empty lists and 0 (`read.ts:50`), so the bell shows 0
  and an empty panel. No special case.
- **A7 Relative time** is computed from `now`, captured when the panel opens or a page loads. It does not tick while
  the panel is open.
- **Hotspots:** none. The only other open ticket (SIM-116, DONE) does not touch `AppShellView.tsx`, `AppShell.tsx` or
  `src/lib/icons.ts`.

## Blocking questions
None.

## Split proposal
The whole ticket is about 1 100 changed lines including tests. Slice 1 alone is about 650 product lines plus about
450 test lines. That is above the ~400 guide, but the bell, the list and mark-read are only useful together: a smaller
cut would ship a count that never drops. The stream is the natural seam:

- **Slice 1, this plan (SIM-093.2):** bell, count, panel, links, mark read on open, "Mark all read", and the polling
  refresh. ACs 1a, 1b (polling), 2 and 3. No new connection is opened, so it is safe whatever the origin protocol is.
- **Slice 2, a new ticket (for example SIM-093.5, "Notifications bell: live updates over the member SSE stream"),
  depends on slice 1.** It covers AC1's "updates on the SSE signal" and the ticket's browser test (approve as Manager,
  and the requester's bell updates within about a second). It is held until Ming confirms the public-origin protocol
  from SIM-093.4. If the origin is HTTP/1.1, a check-in tab already holds a room stream, and a member stream per tab
  risks the 6-connection budget. A cross-tab leader would then be in scope. Design carried over from the consults:
  - Add `StreamUnavailableError` to `src/lib/realtime/client.ts`. `open` throws it on 404 only, and `ended()` goes to
    `stopped` with no timers (SIM-093.4 review follow-up "404 = poll only, no reconnect").
  - Add `src/lib/realtime/open-stream.ts` with `openEventStream({apiFetch, url, parseKind})`, extracted from the
    `useRoomEvents.ts:39-61` body. Moving `useRoomEvents` onto it is optional and must not change its behaviour.
  - Add `memberKindOf`, accepting `"notification"` only.
  - Add `useMemberEvents(apiFetch, enabled, {onSignal, onReady})` → `{live}`.
  - The provider refetches the count (and page 1 when open) on every `signal` and `ready`.
  - `pollDelayMs({visible, live})`: 180 s while live, 60 s while down, none while hidden.
  - 503 keeps the D93 (4) backoff of 1–30 s with jitter. A higher floor would need a D93 amendment.
  - Add the polite live-region announcement of new arrivals.
