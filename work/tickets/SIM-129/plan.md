Status: READY

# Plan — SIM-129: Red dot badge on the favicon when something is unread (Messenger-style tab)

## Scope summary
Ticket goal: "the simap favicon gets a red dot while something is unread, next to the "(n) simap" title prefix from
SIM-103." Ming's M-141 answer (ticket Notes, 2026-12-03): "chọn C" — "amend D104 / PRE-08: the favicon dot and the
"(n)" title count cover the shown room's unread chat + unread mentions of the viewer in any room + unread bell
notifications."

Sources this ticket implements or amends:
- `docs/spec-v1.md:1235-1241` PRE-08 *Read state and unread count*, "Browser tab title" bullet (D104): "...The count is
  the same single-room count... No other room, nav item or favicon gets a count. Off the check-in view and while the
  browser tab is hidden, the count refreshes every 60 s ...; on the visible check-in view it follows the chat updates."
  This ticket amends that bullet per M-141 (the spec currently conflicts with the ticket; the amendment ships in the
  same PR, CLAUDE.md "spec wins").
- `work/decisions.md:111` D104: "Count = the single shown room only ... Refreshes every 60 s off the check-in view and
  while the tab is hidden ... Amends PRE-08 and D74 for the title only; no favicon or nav badge." Superseded in part
  by a new D131 (decisions.md is append-only, line 3: "supersede an entry with a new one that names it").
- `work/decisions.md:81` D74 (badges limited to My Portal / nav rules) and `docs/spec-v1.md:1233` ("no nav or My
  Portal badge, D74 unchanged"): D131 notes the tab title and favicon as the only additional exception; no nav or
  My Portal badge changes.
- `work/decisions.md:125` D118 / NTF-01: "Bell with unread count in the shell" — the bell count is one of the three
  sources.
- Chat unread rule reused for mentions: `docs/spec-v1.md:1233` "Unread count for a room = messages after the
  member's last read id, within the 7 days, not their own" (implemented in `src/server/chat/chat.ts:277-302`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | While the badge count is above 0, every signed-in page shows the simap favicon with a red dot in a corner; at 0 the original favicon (`src/app/icon.svg`) is shown again. | `favicon-badge.test.ts` › "on swaps every icon link to /icon-badge.svg and remembers the original", "off restores the original href", "badge svg contains the base icon path and a red circle"; `useFaviconBadge` is called from `useTabTitle`, which runs in `ShellWithBadge` on every (app) page (`src/ui/AppShell.tsx:30`). Local run: `pnpm dev`, unread > 0 → red dot on tab icon. |
| 2 | The dot appears and clears at the same moments as the "(n)" title prefix (same count, same refresh timing). | Code review: one `total` value in `useTabTitle` drives both the title effect and `useFaviconBadge(faviconBadgeOn(total))`. `tab-title.test.ts` › "faviconBadgeOn is true exactly when formatUnread is non-empty" (0, 1, 99, 100, NaN, -1). `unread-summary-poll.test.ts` › 60 s cadence, also while hidden. |
| 3 | What counts (M-141 = C): shown room's unread chat + unread mentions of the viewer in any room (after read state, within retention, not unsent) + unread bell notifications. | `tab-title.test.ts` › `tabUnreadTotal` cases; `unread-mentions.db.test.ts` (all cases listed under Tests, incl. "a mention in the excluded (shown) room is not counted" so the shown room counts once); `route.test.ts` for `/api/me/unread-summary`; `pnpm test:db` (CI). |
| 4 | Signed-out pages never show the dot; signing out restores the plain icon. | `AppShell` is mounted only in `src/app/(app)/layout.tsx:7-9` inside `AuthGate`; `useFaviconBadge` cleanup calls `applyFaviconBadge(head, false)` (test "off restores the original href" + code review of the effect cleanup). Local run: sign out with unread > 0 → plain icon on the sign-in page. |
| 5 | Works in Chromium and Firefox; where the favicon cannot be swapped the title prefix still works and nothing errors. | `favicon-badge.test.ts` › "no icon link: does nothing", "a throwing head is swallowed"; local run in Chromium and Firefox (`pnpm dev`). |
| 6 | Unit tests cover count → badge state (0, 1, 99+, failed fetch keeps the last state). | `tab-title.test.ts` (0, 1, 99+) and `unread-summary-poll.test.ts` › "failed or thrown load keeps the last summary"; existing `unread-title-poll.test.ts` keeps covering the room count. `pnpm test`. |

## Ming verification after merge
- Safari (any version) and a real two-account scenario on the hosted app: post a mention from account A in a room
  B does not have shown; B's background tab shows the dot and "(1)" within 60 s; opening that room clears both.
- Visual check that the dot is legible at 16 px in the tab strip in light and dark browser themes.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/chat/unread-mentions.ts` (new) | `countMyUnreadMentions(db, scope, sub, access, tier, excludeRoomId \| null, now = new Date())`; `import "server-only"` | Server count of unread mentions (criterion 3) | No |
| `src/server/chat/unread-mentions.db.test.ts` (new) | DB integration tests for the query | R5, R6 | No |
| `src/lib/validate/unread-summary.ts` (new) | `parseUnreadSummaryQuery(params)` → `{ ok, value: { excludeRoom: string \| null } }` using `isCanonicalUuid` | Boundary validation in `src/lib/validate/` (R1 layering) | No |
| `src/lib/validate/unread-summary.test.ts` (new) | Validator tests | R5 | No |
| `src/app/api/me/unread-summary/route.ts` (new) | `GET` wrapped in `withAuth({ tier: "user" })`, returns `{ mentions, notifications }`, `no-store` | New endpoint (API contract below) | No |
| `src/app/api/me/unread-summary/route.test.ts` (new) | Route tests (pattern of `src/app/api/me/notifications/notification-routes.test.ts:1-66`) | R5, R7 | No |
| `src/ui/notifications/notifications-api.ts` | Add `unreadSummary(excludeRoom: string \| null)` beside `unreadCount` (:68-72), same `call` helper | Client fetch, never throws | No |
| `src/ui/notifications/notifications-api.test.ts` | Tests for `unreadSummary` | R5 | No |
| `src/lib/chat/unread-summary-poll.ts` (new) | Pure poll (timers + load injected), modelled on `src/lib/chat/unread-title-poll.ts:21-83`, reuses `TITLE_POLL_MS` | 60 s refresh incl. hidden, room exclusion, keep-last-on-failure | No |
| `src/lib/chat/unread-summary-poll.test.ts` (new) | Poll tests (fake timers as in `unread-title-poll.test.ts:8-39`) | R5, criterion 6 | No |
| `src/lib/tab-title.ts` | Add `tabUnreadTotal`, `bellForTab`, `faviconBadgeOn`; update the file doc comment (D131) | Pure count → badge logic (criteria 2, 3, 6) | No |
| `src/lib/tab-title.test.ts` | Tests for the new helpers | R5 | No |
| `src/ui/shell/favicon-badge.ts` (new) | `BADGE_ICON_HREF = "/icon-badge.svg"`, `applyFaviconBadge(head, on)` over a minimal injected `HeadLike` interface (no globals) | DOM swap/restore testable without jsdom (no new dependency) | No |
| `src/ui/shell/favicon-badge.test.ts` (new) | Fake-head tests + svg drift test (reads `src/app/icon.svg` and `public/icon-badge.svg` with `node:fs`) | R5, criteria 1, 4, 5 | No |
| `src/ui/shell/useFaviconBadge.ts` (new) | `useFaviconBadge(on: boolean)`: apply, head MutationObserver (childList + subtree only), cleanup restores | Hook used by `useTabTitle` | No |
| `src/ui/shell/useTabTitle.ts` | Add bell (`useNotifications()?.unread`), summary poll, `total`, drive title and favicon from `total`; update doc comment | Criteria 2, 3 | No |
| `public/icon-badge.svg` (new) | Copy of `src/app/icon.svg` + red dot top-right (e.g. `<circle cx="400" cy="100" r="100" fill="#E5252A" stroke="#fff" stroke-width="24"/>`) | Badge image, same origin (CSP `img-src 'self'` already allows it) | No |
| `docs/spec-v1.md` | Rewrite the PRE-08 "Browser tab title" bullet (:1235-1241) per M-141 / D131; adjust ":1233 ... D74 unchanged" to point at D131 for the tab exception | Spec conflict resolution (M-141) | No |
| `work/decisions.md` | Append D131 (amends D104, notes D74) | Append-only decisions log | No |

Not modified (deliberately): `src/ui/AppShell.tsx` (`useTabTitle` already runs inside `NotificationsProvider` and
`ShownRoomProvider`, :63-66; no change needed), `src/lib/chat/unread-title-poll.ts`, `src/ui/notifications/NotificationsProvider.tsx`,
`src/lib/security/headers.ts`, `src/app/layout.tsx`, `src/app/icon.svg`, `db/migrations/**`, `src/lib/realtime/signal.ts`.

## Data model / migration
None. No new table, column or index. The mention query is bounded by the 7-day window and the `chat_message` PK
prefix `org_id` plus the unique `chat_read (org_id, member_id, room_id)` key (consult-api-platform-engineer rec. 4).
A `chat_message_mention (org_id, member_id, message_id)` index is a follow-up only if EXPLAIN shows a problem.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/me/unread-summary` | query `excludeRoom` optional, lowercase canonical UUID (`isCanonicalUuid`); absent = exclude nothing | `200 { "mentions": int, "notifications": int }`, header `Cache-Control: no-store` | 200; 400 `invalid_request` (bad `excludeRoom`, before any DB access); 503 `unavailable` (no pool); 401/403 only from `withAuth` | `withAuth({ tier: "user" })`; super-admin grant (no member row) gets `{0, 0}` |

- `mentions` = number of distinct messages in the caller's org where: a `chat_message_mention` row names the caller;
  `m.id > coalesce(chat_read.last_read_id, 0)` for (org, caller, m.room_id); `m.author_id <> caller`;
  `m.deleted_at is null`; `windowWhere` (7 days, `src/server/chat/sql.ts:20`); the room is visible for the caller's tier
  (`visibleRoomSql("r", tier)`, `src/server/rooms/visibility.ts:11`); `m.room_id <> excludeRoom` when given.
- `notifications` = `countMyUnread(...)` (`src/server/notifications/read.ts:77-94`), unchanged.
- The existing `GET /api/me/notifications/unread-count` is unchanged (its body stays exactly `{ unread }`,
  `notification-routes.test.ts:97`).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/server/chat/unread-mentions.db.test.ts` › counts an unread mention in another room | basic count |
| › a message mentioning the viewer twice counts once | distinct messages |
| › a mention at or before the viewer's `last_read_id` is not counted; after `markRead` the count drops | read state |
| › a mention older than 7 days (injected `now`) is not counted | retention |
| › an unsent (deleted) message is not counted | not unsent |
| › the viewer's own message mentioning themself is not counted | not own |
| › a mention of another member is not counted | per member |
| › a mention in the excluded (shown) room is not counted; without `excludeRoom` it is | no double count with SIM-103 |
| › a mention in a disabled room is not counted for tier user, counted for manager | room visibility (D96) |
| › another org's messages and mentions are never counted | R6 |
| › super_admin access returns 0 | D86 / `myMemberId` |
| `src/lib/validate/unread-summary.test.ts` › absent → null; canonical uuid → value; uppercase, nil, garbage, repeated param → invalid | boundary validation |
| `src/app/api/me/unread-summary/route.test.ts` › 200 `{mentions, notifications}` no-store; passes scope, sub, access, tier, excludeRoom | contract |
| › 400 on a bad `excludeRoom` before any service call; 503 without a pool; 401 from the wrapper | R7, validation |
| `src/ui/notifications/notifications-api.test.ts` › unreadSummary builds `?excludeRoom=` only when given, parses both numbers, rejects a malformed body, maps fetch errors | client |
| `src/lib/chat/unread-summary-poll.test.ts` › loads at once and every `TITLE_POLL_MS`, also while hidden | cadence |
| › a room change resets mentions to 0, cancels the pending timer and reloads with the new `excludeRoom` | no transient double count |
| › becoming hidden clears the polled notifications (null) and reloads at once; becoming visible reloads at once | bell freshness while hidden |
| › failed or thrown load keeps the last summary and keeps polling | criterion 6 |
| › a response from before a room/visibility change is ignored; `dispose` stops timers and callbacks | races |
| › `stop` on an access error code (`unauthenticated`, `forbidden`, `member_deactivated`, `org_required`) stops polling | no retry loop after sign-out |
| `src/lib/tab-title.test.ts` › `tabUnreadTotal` sums room + mentions + bell, clamps NaN/negative to 0 | criterion 3 |
| › `bellForTab`: visible → provider value; hidden with polled value → polled; hidden with null → provider | bell source |
| › `faviconBadgeOn`: 0 → false, 1 → true, 99 → true, 150 → true (title "(99+)"), NaN/-1 → false; equals `formatUnread(n) !== ""` | criteria 2, 6 |
| `src/ui/shell/favicon-badge.test.ts` › on swaps every `link[rel~=icon]` href to `/icon-badge.svg` and remembers the original | criterion 1 |
| › off restores the original href and forgets it; on twice is idempotent (no write when equal) | criteria 1, 4 |
| › a new icon link inserted after on is swapped on the next apply | Next re-render |
| › no icon link: does nothing; a throwing head is swallowed | criterion 5 |
| › `public/icon-badge.svg` contains the `d` path of `src/app/icon.svg` and a `#E5252A` circle | drift guard |

## Approach
1. **Decisions and spec first.** Append D131 to `work/decisions.md` (date 2026-12-03), e.g.: "Tab unread indicator
   (SIM-129, M-141 = C): the "(n)" title prefix and a red dot on the favicon show the sum of the shown room's unread
   chat (D104), unread chat messages that mention the viewer in any other visible room of the org (same read state,
   7-day window, not own, not unsent) and unread bell notifications (NTF-01). Dot only, no number. Supersedes D104's
   "single shown room only" and "no favicon"; D74 unchanged except that the browser tab title and favicon are the
   only indicators outside the shown room. | Ming 2026-12-03: "chọn C"". Rewrite the spec bullet at
   `docs/spec-v1.md:1235-1241` to match (keep the 60 s / live refresh text, add the favicon dot, the three sources,
   "the shown room's mentions are counted once, inside its unread count", and the bell's own refresh while the tab
   is visible), and change ":1233 ... D74 unchanged" to "D74 unchanged except the tab title and favicon, D104, D131".
2. **Server.** `countMyUnreadMentions` in `src/server/chat/unread-mentions.ts`: resolve the member with `myMemberId`
   (`src/server/notifications/read.ts:24`), return 0 for null; one `orgQuery` (`$1` = org) of the shape
   `select count(*)::int from chat_message m join rooms r on r.org_id = m.org_id and r.id = m.room_id left join chat_read cr on cr.org_id = m.org_id and cr.member_id = $2 and cr.room_id = m.room_id where m.org_id = $1 and m.author_id <> $2 and m.deleted_at is null and ${windowWhere("$3")} and m.id > coalesce(cr.last_read_id, 0) and ($4::uuid is null or m.room_id <> $4::uuid) and ${visibleRoomSql("r", tier)} and exists (select 1 from chat_message_mention x where x.org_id = m.org_id and x.message_id = m.id and x.member_id = $2)`.
   Every join repeats `org_id` (R6, `sql.ts:4-5`). Read only, no lock, no transaction needed.
3. **Validator + route.** `parseUnreadSummaryQuery` in `src/lib/validate/`; the route validates first (400), then
   `getPool()` (503), then calls `countMyUnreadMentions` and `countMyUnread` and returns `{ mentions, notifications }`
   with `no-store`. 401/403 come only from `withAuth` (R7); the endpoint has no side effects. R1: route imports
   `@/server/*` and `@/lib/*` only.
4. **Client API.** `unreadSummary(excludeRoom)` in `notifications-api.ts` using the existing `call` helper; returns
   `{ ok: true, value: { mentions, notifications } }` only when both are finite numbers.
5. **Pure poll.** `createUnreadSummaryPoll({ load, setTimer, clearTimer, onSummary })` in
   `src/lib/chat/unread-summary-poll.ts` with `update({ roomId, hidden })`, `dispose()`. Summary state
   `{ mentions: number; notifications: number | null }`. Always polls while mounted (signed in), with or without a
   shown room (consult-frontend rec. 5). Room change → mentions 0, reload now. Hidden → visible or visible → hidden →
   reload now; on becoming hidden set `notifications = null` first. A generation counter drops stale responses. A
   failed load keeps the last values; an access code stops the poll (as `NotificationsProvider` `ACCESS_CODES`, :73-78).
6. **Pure helpers** in `src/lib/tab-title.ts`: `tabUnreadTotal({ room, mentions, bell })`,
   `bellForTab({ hidden, provider, polled })`, `faviconBadgeOn(total)` (`formatUnread(total) !== ""`).
7. **Favicon.** `public/icon-badge.svg` (static, synchronous; no canvas, no CSP change: `img-src 'self' data: blob:`,
   `src/lib/security/headers.ts:37`). `applyFaviconBadge(head, on)` in `src/ui/shell/favicon-badge.ts`: for each
   `link[rel~="icon"]` — on: store the original href once in `data-simap-icon-base`, set href to `BADGE_ICON_HREF`
   (skip the write when equal); off: restore from the data attribute and remove it. No icon link → no-op (never create
   one). Whole body in try/catch. `useFaviconBadge(on)`: `useEffect` applies on `on` change, observes `document.head`
   with `{ childList: true, subtree: true }` (not attributes, so its own writes do not loop) to re-apply after Next
   re-renders the head, and the cleanup disconnects and restores (sign-out unmounts `AppShell`).
8. **Hook wiring** in `useTabTitle`: `bell = useNotifications()?.unread ?? 0`; a summary poll effect keyed on
   `notificationsApi` (created with `useMemo(() => createNotificationsApi(apiFetch))`), an update effect on
   `[roomId, hidden]` passing `roomId` as `excludeRoom`; `total = tabUnreadTotal({ room: count, mentions, bell: bellForTab(...) })`;
   the existing title effect (:57-70) uses `total` instead of `count`; `useFaviconBadge(faviconBadgeOn(total))`.
   The SIM-103 room poll (`createUnreadTitlePoll`) is unchanged.
9. Run Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db`
   locally with Postgres if available (CI runs it).

Rules: R1 (layers as above; DOM applier in `src/ui`, pure logic in `src/lib`), R3 (no env), R5 (tests listed), R6
(org-scoped query, role from ctx tier), R7 (read-only endpoint, auth codes only from the wrapper), R4 (no SSE kind, no
index, no bell changes). UI copy: none added (D36), so no `src/ui/copy` change.

## Specialist input used
- api-platform-engineer rec. 1 (new `/api/me/unread-summary`, do not extend the bell route): **adopted**.
- api rec. 2 / frontend open question 1 (exclude the shown room server-side via `excludeRoom`): **adopted**; the client
  sums `room + mentions + bell`.
- api rec. 3 (query shape, `myMemberId`, `visibleRoomSql`, injected `now`, `withAuth`): **adopted**. Validation code is
  400 `invalid_request` (not 422) to match the existing GET query validation (`src/app/api/rooms/[id]/chat/route.ts:20-21`).
- api rec. 4 / open question 2 (no index migration): **adopted**, keeps the ticket off High paths; index is a follow-up.
- api rec. 5 optional `mention` member SSE kind / open question 1: **rejected for now** (R4); 60 s poll is the
  ticket's timing; recorded as a follow-up.
- frontend rec. 1 / open question 5 (static `public/icon-badge.svg`, no canvas, no CSP change): **adopted**, with the
  drift test.
- frontend rec. 2 (pure helpers in `src/lib`): **adopted**; the DOM applier goes to `src/ui/shell` (lib stays pure)
  and is tested with fakes, because Vitest runs in `node` (`vitest.config.ts:16`) and there is no jsdom (no new
  dependency allowed).
- frontend rec. 3 (one `total` drives title and favicon): **adopted**.
- frontend rec. 4 / open question 2 (bell from `useNotifications()`, hidden-tab gap): **adopted with a twist**: visible
  tab uses the provider's count (always agrees with the bell, live via SSE); hidden tab uses the summary's
  `notifications` fetched after hiding, because the member stream closes while hidden (`src/lib/realtime/client.ts:48`)
  and the bell does not poll while hidden (`NotificationsProvider.tsx:194-205`). `NotificationsProvider` is unchanged.
- frontend rec. 5 (poll even with no shown room): **adopted** in the new summary poll, leaving `unread-title-poll.ts` as is.
- frontend rec. 7 (mutate existing link, restore on cleanup, MutationObserver, try/catch): **adopted**; we never create
  a link when none exists.
- frontend rec. 8 / api risk (D104, PRE-08, D74 amendment in this PR): **adopted** (D131).
- frontend open question 3 (disabled rooms): **adopted as "not counted for Users"** via `visibleRoomSql`; there is no
  archive state besides `disabled_at` (`visibility.ts:11-13`).
- frontend open question 4 (mention read by the same `last_read_id`): **adopted** (ticket criterion 3 wording).

## Assumptions
- A1: Chat signals for mentions in other rooms do not exist; a new mention elsewhere appears within 60 s (poll),
  and reading that room clears it at the next shown-room change or tick. Follow-up: member SSE kind `mention`.
- A2: While the tab is visible, the bell part of the total follows `NotificationsProvider` (its own SSE / 180 s / 60 s
  rules, D118); while hidden, it is refreshed every 60 s through `/api/me/unread-summary`. The dot and the title still
  move together (one `total`), which is what criterion 2 requires.
- A3: On a shown-room change the mentions part resets to 0 until the next summary load (brief under-count, never a
  double count), mirroring the room count reset in `unread-title-poll.ts:62-66`.
- A4: Dot only, no number, red `#E5252A` with a white ring, top-right corner; exact geometry is the implementer's
  choice within the 500x500 viewBox.
- A5: If no `<link rel="icon">` is present (unexpected; Next emits one for `src/app/icon.svg`), the favicon is left
  alone; the title prefix still works.
- A6: The route makes two member lookups (one per count); both are indexed single-row reads. Acceptable.
- A7: Hotspots: `docs/spec-v1.md` and `work/decisions.md` are edited by most tickets; SIM-126.1 (DONE) cites them but
  edits other sections, so expect at most a trivial rebase (D131 number must be re-checked against the last D row at
  implement time). `src/ui/shell/useTabTitle.ts` and `src/lib/tab-title.ts` belong to SIM-103 (merged).
- A8: `src/lib/tab-title.test.ts` exists; extend it.
- A9: Size is M (Ming); estimate ~350 lines of source plus ~450 of tests. Kept as one ticket because every part is
  needed for criterion 3 and none of it touches a High path.

## Blocking questions
None.

## Split proposal
None. (Fallback if review finds it too large: slice 1 = server endpoint + validator + docs/D131; slice 2 = client poll,
helpers, favicon.)
