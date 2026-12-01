Status: READY

# Plan — SIM-082: Room chat panel on the check-in view

This plan covers **slice A** only (see `## Split proposal`): the side panel with its two tabs and a read-only room
chat (history, load older, polling for new and deleted messages, unread count, read marking). The composer, the
disabled "Check in to this room to chat" state and delete go to the follow-up **SIM-082.1**.

## Scope summary
`docs/spec-v1.md`:
- PRE-01 (L729-731): "a side panel beside the map (below it at 390 px) with two tabs, "Chat" (default, PRE-08) and
  "Who's here" (PRE-06) (D92)".
- PRE-06 (L805-807): "'Who's here' lists the members checked in to the shown room … It is the second tab of the side
  panel; its tab label shows the number of members present in the shown room (D92, PRE-08)."
- PRE-08 *Channel and access* (L846-847): "A D86 super-admin account … reads and deletes as Admin; it cannot post …
  and has no read state (unread count 0)."
- PRE-08 *Message body* (L853): "No markdown, no link rendering (URLs show as plain text)".
- PRE-08 *History and retention* (L863-868): "Opening a room's chat loads the latest 50 messages. Scrolling up loads
  older ones (`before=<id>`, 50 per page) until the 7-day limit. New messages are fetched with `after=<id>` …
  Day separators split the list by UTC+7 work date (D35, D79). A message deleted after a viewer loaded it shows as
  "Message deleted" for that viewer by their next poll".
- PRE-08 *Read state* (L871-875): "It is advanced when the Chat tab is visible and new messages arrive, throttled to
  at most one call every few seconds; it never moves backwards. Unread count … shown only for the room currently
  shown".
- PRE-08 *Side panel* (L878-882, L886): "The side panel has two tabs: **Chat** (default) and **Who's here** … The
  Chat tab label shows the unread count of the shown room (hidden at 0); the Who's here tab label shows the number of
  members present in the shown room. Tabs are keyboard-operable and screen-reader labelled; at 390 px the panel sits
  below the map." / "Each message shows the sender's pixel avatar head (POR-06), display name and time (UTC+7). Own
  messages are right-aligned. A deactivated member keeps their name on old messages. Status is never shown by colour
  alone." / "Switching room switches the channel (history, unread count and composer state follow the shown room)."
- PRE-08 *Polling* (L889-891): "While the Chat tab is open and the browser tab is visible, chat polls every 3–5 s with
  `after=<id>`. Otherwise (Who's here tab open) the unread count refreshes at the presence cadence, 30–60 s (PRE-06).
  Polling pauses while the browser tab is hidden. This amends D24/D76 cadence for chat only; presence polling is
  unchanged."

`work/decisions.md`: D92 (room chat, Ming agreed every PRE-08 point), D35/D79 (UTC+7 display and work day), D36 (UI
copy in copy files), D76 (presence polling 30–60 s), D86 (super-admin is Admin in the token's org only).

Security follow-ups that apply (`work/tickets/SIM-081/security-review.md` L63; `work/tickets/SIM-081.2/security-review.md`
L23-26, L66): render bodies as text only and cap the rendered height (Zalgo, up to 500 combining marks); SIM-082 must
not call `/read` for a super-admin (each such call writes an `access.super_admin` audit row).

## Acceptance criteria → verification
Slice A covers ticket criteria 1, 2, 4 and 5. Criteria 3 (composer) and 6 (delete) move to SIM-082.1.

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The check-in view opens with the Chat tab selected; the Who's here tab keeps the existing list and shows the number of people present; the Chat tab shows the unread count of the shown room. | `CheckinSidePanel.test.tsx` › "Chat is selected by default…", "Who's here tab shows the present count…", "Chat tab shows unread, hidden at 0", "inactive panel is hidden"; `kit.test.tsx`/`TabBar` case for `countLabel`. Local run: `pnpm dev`, open `/`, Chat tab selected, Who's here tab lists people with the count. |
| 2 | Opening a room shows its latest 50 messages; scrolling up loads older ones; messages are grouped by UTC+7 day. | `days.test.ts` (UTC+7 boundary 16:59Z / 17:00Z, Today/Yesterday/date); `merge.test.ts` (older page prepended, order by BigInt id); `chat-api.test.ts` › list query strings; `RoomChat.test.tsx` › "day separators", "Load older button only when hasMore", "end of history text". Local run with `pnpm seed:dev` + more than 50 messages posted via API: scroll to top loads older, position kept. |
| 4 | New and deleted messages appear within one poll interval at the cadence above; switching rooms switches the channel. | `src/lib/chat/poll.test.ts` › `chatPollDelay` values (4 s open, 5 s open after failure, 45 s closed, 60 s closed after failure, null hidden); `src/lib/presence/poll.test.ts` › "custom delay is used by schedule and visibilityChanged"; `merge.test.ts` › deletedIds turn loaded messages into deleted; `RoomChat.test.tsx` › "deleted message shows Message deleted, no body". Manual two-browser test (below) for timing and room switch. |
| 5 | Reading messages with the Chat tab visible clears the unread count (read marking throttled). | `read.test.ts` › `shouldMarkRead` cases (tab closed, hidden, not at bottom, super-admin/unknown identity, newest <= lastRead, unread 0) and `markReadWait` throttle (3 s). Local run: two browsers; B posts (via SIM-082.1 or `curl` POST), A on Who's here sees count rise within 45 s; A opens Chat scrolled to bottom, count goes to 0 and the DevTools network panel shows at most one `/read` per 3 s. |

Manual test (ticket test plan, slice A part): two browsers signed in as two members of the same org, both on the same
room; one posts by API (or by SIM-082.1 once merged); at 390 px and at desktop width check: panel below the map,
tabs operable with arrow keys, messages appear within ~4 s with Chat open and within ~45 s on Who's here, hidden
browser tab issues no requests, room switch shows the other room's history and count, a deleted message turns into
"Message deleted" within one interval, a Zalgo sample (many combining marks) stays inside its bubble.

## Ming verification after merge
- Look and feel of the tab style (underline) and the bubble clipping on a real phone at 390 px.
- Super-admin account (D86) on the check-in view: chat readable, no `/api/rooms/*/chat/read` calls in the network
  panel, unread count never shown.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/chat/ids.ts` (new) | `compareIds(a, b)` with BigInt; `maxId` helper. | Ids are bigint decimal strings; `Number`/string compare breaks cursors. | No |
| `src/lib/chat/merge.ts` (new) | `mergeMessages(existing, incoming, deletedIds)`: dedup by id, ascending, a deleted flag never reverts, deletedIds for unloaded ids ignored. | Pure merge of initial/older/after pages and deletions. | No |
| `src/lib/chat/days.ts` (new) | `groupByDay(messages, now)` → `{ dayKey, day: {kind:"today"} \| {kind:"yesterday"} \| {kind:"date", text} , messages }[]` using `workDateUtc7` (`src/lib/presence/work-date.ts:4`) and an `Intl` "EEE d MMM" formatter in `Asia/Ho_Chi_Minh`. | Day separators by UTC+7 work date (PRE-08 L866). | No |
| `src/lib/chat/poll.ts` (new) | `CHAT_POLL_OPEN_MS = 4000`, `CHAT_POLL_OPEN_FAILURE_MS = 5000`, `chatPollDelay({ visible, chatOpen, failures })` (closed tab reuses `nextPollDelay` from `src/lib/presence/poll.ts:8`). | PRE-08 cadence. | No |
| `src/lib/chat/read.ts` (new) | `MARK_READ_MIN_MS = 3000`, `shouldMarkRead({...})`, `markReadWait(lastSentAt, now)`. | Throttled read marking rules (PRE-08 L871-873; security N3). | No |
| `src/lib/presence/poll.ts` | Add optional `delay?: (visible, failures) => number \| null` to `PollerDeps` (default `nextPollDelay`); use it in `scheduleNormal` (L44) and `visibilityChanged` (L76, `?? POLL_BASE_MS` fallback for a null). | Reuse the tested poller at the chat cadence; presence path unchanged. | No |
| `src/ui/checkin/chat-api.ts` (new) | `createChatApi(fetcher)`: `me()` (GET `/api/me` → `{ memberId \| null, access }`), `list(roomId, { before?, after?, deletedAfter? })`, `markRead(roomId, lastReadId)`. Same result shape and error mapping as `presence-api.ts:5-48`; never throws. | Client for the merged chat API (SIM-081/081.2). `post`/`remove` are added in SIM-082.1. | No |
| `src/ui/checkin/useRoomChat.ts` (new) | State per room: `status`, `messages`, `hasMore`, `unread`, `lastReadId`, `canPost`, `loadingOlder`, `olderError`; `refresh()` (initial or `after`+`deletedAfter`), `loadOlder()`, `markRead(id)`. Counter ref + mounted ref + `roomId` check, as `useRoomPresence.ts:15-50`. | Data hook. | No |
| `src/ui/checkin/useChatPoll.ts` (new) | Like `usePresencePoll.ts:12-50`, one poller per room id with `delay` from `chatPollDelay` reading `chatOpen` from a ref; `refreshNow()` when the Chat tab becomes selected. | Two cadences, paused while hidden. | No |
| `src/ui/checkin/useChatPanel.ts` (new) | Wires `chat-api`, identity (`me()` once, retried on the next poll while unknown), `useRoomChat`, `useChatPoll`, document visibility, at-bottom state and the throttled mark-read effect (leading + trailing call); returns `unread` for the tab and the props of `RoomChat`. | Keeps `CheckinPage` small. | No |
| `src/ui/checkin/RoomChat.tsx` (new) | The Chat tab body: list (`<ol>`), day separators, message rows, loading/empty/error/stale states, "Load older messages" button, end-of-history line, "New messages" button, sr-only polite status for new messages, scroll anchoring and stick-to-bottom (layout effect), near-top auto load. Props only (no fetching). | View of PRE-08 list rules. | No |
| `src/ui/checkin/CheckinSidePanel.tsx` (new) | `TabBar` (underline) with Chat / Who's here, `useId` ids, two `role="tabpanel"` (`aria-labelledby`, `hidden` on the inactive one, both mounted). Props: `tab`, `onTab`, `unread`, `present`, `chat`, `whosHere`. | Two-tab panel (PRE-01/PRE-06/PRE-08). | No |
| `src/ui/TabBar.tsx` | Add optional `countLabel?: string` to `TabBarItem` (L9-15); when set, the visible count span gets `aria-hidden` and an sr-only span carries `countLabel`. No change without it. | Tab counts must be screen-reader labelled ("Chat, 3 unread messages"); a bare digit is not. | No |
| `src/ui/checkin/CheckinView.tsx` | Replace the `whosHere` prop with `sidePanel?: ReactNode`; the section keeps `aria-labelledby` with an `sr-only` `h2` ("Room side panel"), drops `lg:overflow-auto` from the section (scrolling moves into the panels), becomes a flex column filling the row on lg, and gets bottom clearance below lg for the floating button. Placeholder kept when no slot. | Host the panel; composer-free scroll regions. | No |
| `src/ui/checkin/CheckinPage.tsx` | Tab state (`useState("chat")`), `useChatPanel(apiFetch, roomId, tab === "chat")`, pass `<CheckinSidePanel …>` with the existing `<WhosHere …>` (L222-235) and `present = members?.length`. | Wiring. | No |
| `src/ui/copy/chat.ts` (new) | `chatCopy` (strings listed under Approach step 7). | D36; `no-literals.test.ts` forbids literals in `.tsx`. | No |
| `src/ui/copy/checkin.ts` | Add `sidePanelTitle: "Room side panel"` (sr-only h2) only if not placed in `chat.ts`; prefer `chat.ts` and leave this file alone. | — | No |
| Tests (new/updated) | See `## Tests to write`. | R5. | No |

No file matches a High path in `loop.config.md`. Gate stays `none`.

## Data model / migration
None.

## API contract
None (no endpoint change). The client uses the merged routes as they are:
- `GET /api/rooms/{id}/chat?[before|after]=<id>&deletedAfter=<seq>` → `ChatListResponse` (`src/lib/chat/types.ts:12-23`).
- `POST /api/rooms/{id}/chat/read` `{ lastReadId }` → `{ lastReadId, unread }`; never called for `access === "super_admin"`.
- `GET /api/me` → `{ tier, access, member: { id } | null, … }` (`src/app/api/me/route.ts:12-16`), used once for the own member id and `access`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/chat/ids.test.ts` › compares by BigInt, incl. different lengths and ids above 2^53 | id ordering |
| `src/lib/chat/merge.test.ts` › appends after page; prepends older page; dedups a repeated id; sorts by BigInt; deletedIds mark loaded messages deleted (body null); deletedIds for unknown ids ignored; an incoming non-deleted copy never un-deletes; empty inputs | merge |
| `src/lib/chat/days.test.ts` › 16:59:59Z and 17:00:00Z fall on different UTC+7 days; today/yesterday relative to `now` in UTC+7 (not local time); older day gets a "Tue 1 Dec" style text; one group per day in order; empty list → [] | day grouping (D35/D79) |
| `src/lib/chat/poll.test.ts` › hidden → null; chat open 4000, open after failure 5000; closed 45000, closed after failure 60000; all values inside 3–5 s / 30–60 s | cadence |
| `src/lib/chat/read.test.ts` › `shouldMarkRead` false when: tab not chat, document hidden, not at bottom, identity unknown, access super_admin, no messages, newest <= lastReadId (BigInt), unread 0; true otherwise; `markReadWait` returns 0 when ≥ 3000 ms since last send, remainder otherwise | read marking + throttle, security N3 |
| `src/lib/presence/poll.test.ts` › new case "custom delay is used by schedule and visibilityChanged" (fake timers; existing cases unchanged) | shared poller change |
| `src/ui/checkin/chat-api.test.ts` › list builds `?after=&deletedAfter=` / `?before=` with encoded room id; ok body parsed; malformed body → `internal`; HTTP error → body code; network → `unavailable`; `ApiAccessError` → code; markRead sends `{lastReadId}`; `me()` reads `member.id` and `access`, null member | client |
| `src/ui/checkin/RoomChat.test.tsx` › loading (`role="status"`), error with Try again, empty; rows show name, `<time dateTime>` UTC+7 HH:mm, head; own row has right alignment class and sr-only "You"; deleted row shows "Message deleted" and no body; body `<b>x</b>` renders escaped (no HTML); body wrapper has the clip classes (`max-h-[20lh]`, `overflow-y-auto`, `overflow-x-hidden`, `whitespace-pre-wrap`, `[overflow-wrap:anywhere]`) and the name has `truncate` inside `<bdi>`; day separators in order; Load older button only when `hasMore`; end-of-history text when not; New messages button only when `newBelow`; stale notice | list view, Zalgo/plain text |
| `src/ui/checkin/CheckinSidePanel.test.tsx` › tablist with two tabs in order Chat, Who's here; Chat `aria-selected="true"` by default prop; panels `role="tabpanel"` with `aria-labelledby` = tab id and `aria-controls` match; inactive panel has `hidden`; unread 3 → visible "3" `aria-hidden` + sr-only "3 unread messages"; unread 0 → no count; present 0 and 4 shown with sr label | AC 1 |
| `src/ui/kit.test.tsx` › extend the TabBar sample with `countLabel` and assert the sr-only span and `aria-hidden` count; existing sample without `countLabel` unchanged | TabBar change |
| `src/ui/checkin/CheckinView.test.tsx` › update: `whosHere` → `sidePanel` slot; section labelled by the sr-only h2; section no longer `lg:overflow-auto`; bottom clearance class below lg; DOM order unchanged | layout |

The repo runs Vitest in `environment: "node"` (`vitest.config.ts:16`) with no DOM, so the hooks (`useRoomChat`,
`useChatPoll`, `useChatPanel`) and scroll behaviour are kept thin over the pure helpers above and verified by the
manual two-browser test.

## Approach
1. **Pure helpers first** (`src/lib/chat/ids.ts`, `merge.ts`, `days.ts`, `poll.ts`, `read.ts`) with their tests.
   `lib` imports only `lib` (R1). Time label reuses `checkinTime` (`src/lib/presence/whos-here.ts:27`); day key
   reuses `workDateUtc7`.
2. **Poller dependency**: add `delay` to `createPoller` (`src/lib/presence/poll.ts:13-88`), default `nextPollDelay`,
   so `usePresencePoll` and existing tests are untouched. Add one test.
3. **Client** `chat-api.ts` modelled on `presence-api.ts`. Comment: GET and `/read` are idempotent, so the single
   `apiFetch` re-send on 401/403 is safe (R7). No auto-retry anywhere.
4. **Data hook** `useRoomChat(api, roomId)`:
   - Room change: reset state and cursors, bump the counter, initial `list(roomId)` (no cursors → latest 50 and the
     deletion baseline `deletedCursor`). Drop answers whose counter or `roomId` is stale.
   - `refresh()` (poll): `list(roomId, { after: newestId, deletedAfter: cursor })` (no `after` when the list is
     empty). If the `after` page has `hasMore`, fetch again up to 4 more times, then fall back to a full reload. If
     `deletedIds.length === 200`, fetch deletions again with the new cursor (cap 4). Advance cursors only from good
     answers; keep data on failure; return a boolean. `hasMore` is taken only from the initial and `before` pages,
     never from `after` pages. `unread`, `lastReadId`, `canPost` come from every good answer.
   - `loadOlder()`: `list(roomId, { before: oldestId })`, merge, set `hasMore`; one in flight; error kept in
     `olderError` (button stays as the retry path).
   - `markRead(id)`: calls the API, sets unread to 0 optimistically, then applies the answer's `unread`/`lastReadId`
     (`lastReadId` never moves backwards, compare by BigInt).
5. **Polling** `useChatPoll(roomId, chat, chatOpen)`: poller per room; `isVisible` = `document.visibilityState`;
   `delay` = `chatPollDelay({ visible, chatOpen: ref.current, failures })`; on `chatOpen` false → true call
   `refreshNow()`; true → false lets the next schedule pick 45 s. `stale` after 2 failures (existing `STALE_AFTER`).
6. **Panel wiring** `useChatPanel`: identity from `me()` once (retried on the next poll while unknown);
   `own = access === "member" && author.memberId === memberId`. Mark-read effect on [newest id, tab, visible,
   atBottom, unread, identity]: when `shouldMarkRead` is true, send now if `markReadWait` is 0, else set one trailing
   timer; clear timers on room switch/unmount. Never for `access === "super_admin"` or unknown identity (security
   N3). The panel reads the room's `unread` from the hook; the tab count is `unread > 0 ? unread : undefined`.
7. **Views**:
   - `RoomChat`: `<ol aria-label>` of day groups; separator `<li role="presentation">` with a `<time>`-less label
     text; message `<li>`: `PixelHead` with `author.pixelLook ?? derivedChoice(author.memberId)` (same fallback as
     `whos-here.ts:53`), `<bdi className="truncate">` name (own: "You"), `<time dateTime={createdAt}>` HH:mm UTC+7;
     body as a React text child only, wrapper `whitespace-pre-wrap [overflow-wrap:anywhere] leading-5 max-h-[20lh]
     overflow-y-auto overflow-x-hidden [contain:paint]`; own rows `flex-row-reverse` with a bordered bubble (not
     colour alone) and the "You" label. Deleted: italic secondary "Message deleted", name and time kept. List
     container: `flex-1 min-h-0 overflow-y-auto` on lg, `max-h-[60dvh] min-h-48` below lg; `role="region"` +
     `aria-label`, `tabIndex={0}`. Not `aria-live`; a separate sr-only `role="status"` says "N new messages" only for
     others' messages arriving by poll while the Chat tab is selected.
   - Scrolling: initial load scrolls to bottom; after a poll stay pinned when within 64 px of the bottom, else show the
     "New messages" button (scrolls to bottom, `behavior: "auto"` under reduced motion). Older page: keep the anchor
     (`scrollTop += newScrollHeight - oldScrollHeight` in `useLayoutEffect`). Near top (`scrollTop < 48`) with
     `hasMore` triggers `loadOlder` once per page; the visible "Load older messages" button is the keyboard path.
   - `CheckinSidePanel`: `TabBar variant="underline"`, tabs `[{ id: "chat", label, count, countLabel }, { id: "whos",
     label: checkinCopy.whosHereTitle, count: present, countLabel }]`, `ariaLabel` from copy. Both panels mounted,
     inactive `hidden`. Who's here panel `lg:min-h-0 lg:overflow-auto`.
   - `chatCopy` (`src/ui/copy/chat.ts`): `panelTitle` "Room side panel", `tabsLabel` "Room side panel tabs",
     `tabChat` "Chat", `unreadSr(n)`, `presentSr(n)`, `messagesLabel` "Messages", `loading` "Loading messages",
     `empty` "No messages yet.", `error` "Messages could not be loaded.", `retry` "Try again", `stale` "Could not
     refresh. Messages may be out of date.", `loadOlder` "Load older messages", `loadingOlder`, `endOfHistory` "That
     is all from the last 7 days.", `newMessages` "New messages", `announceNew(n)`, `you` "You", `deleted` "Message
     deleted", `today` "Today", `yesterday` "Yesterday". No em dashes; NFC (`copy.test.ts`).
8. **CheckinView / CheckinPage**: `sidePanel` slot; tab state lives in the page (kept across room switches, starts
   as Chat on every page load). `present = members === null ? undefined : members.length`.
9. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 (ui → lib only; `chat-api` uses `@/lib/api/fetch` and `@/lib/chat/types`; no `src/server` import), R3 (no
env), R4 (slice A only; composer/delete deferred to SIM-082.1), R5 (tests above), R6/R7 unaffected (no server change;
client never retries a write), D36 (all text in `src/ui/copy/chat.ts`, enforced by `no-literals.test.ts`).

## Specialist input used
frontend-developer (`consult-frontend-developer.md`):
- Adopted: `presence-api`/`useRoomPresence` patterns; `createPoller` `delay` dependency (rec. 2) over a copy; BigInt
  ids; `hasMore` only from older pages (rec. 4); after-page loop with a cap then reload; deletedIds 200 cap re-fetch;
  `TabBar` reuse with an additive sr count; both panels mounted with `hidden`; plain-text body + height clip (rec. 7);
  `PixelHead` fallback; view tests via `renderToStaticMarkup`; hook logic kept in `lib` because there is no DOM test
  env (confirmed: `vitest.config.ts:16` `environment: "node"`).
- Adopted with change: poll values 4 s / 5 s (open) and 45 s / 60 s (closed); mark-read throttle 3 s.
- Rejected: `role="log"` + `aria-live` on the list (UX rec. 2 is quieter: separate status region); "do not mark read
  when own message is newest" (replaced by "unread > 0", which already excludes own messages server-side).
- Deferred to SIM-082.1: composer helper `composerKeyAction`, `retryAfterS`, in-flight guard, delete.

ux-architect (`consult-ux-architect.md`):
- Adopted: panel layout and scroll regions (rec. 1), sr-only count labels instead of `aria-label` (rec. 2,
  WCAG 2.5.3), separate polite status region, day labels Today/Yesterday/date in UTC+7, "You" label for own rows,
  deleted row keeps name/time, Load older button + end-of-history line, stick-to-bottom + "New messages" button,
  reduced motion, empty/loading/error/stale states, no autofocus.
- Rejected: 99+ cap (unread is within 7 days per room; the number is shown as is, see Assumptions).
- Deferred to SIM-082.1: composer, disabled state, in-panel Check in button, delete confirmation.

## Assumptions
- **Split**: the ticket is about 1,500 changed lines with tests for the whole scope; this plan does slice A only.
  Ming can reject the split in the PR.
- **Tab style**: `underline` (fills the 300 px panel evenly, existing precedent); pill is a one-word change.
- **Tab on room switch**: the selected tab is kept across room switches; every page load starts on Chat.
- **Present count**: `members.length` of the shown room's presence (spec: "number of members present"), not the
  number of rows `whosHereRows` shows (it can drop members whose seat is not placed). Shown also at 0; no count
  while presence is loading.
- **Unread count**: hidden at 0, no 99+ cap.
- **Poll values**: Chat tab open 4 s (5 s after a failure); otherwise 45 s (60 s after a failure, same as presence).
  Paused while the document is hidden; one immediate load on becoming visible when due (existing poller).
- **Mark read** only when: Chat tab selected, document visible, list within 64 px of the bottom, identity known with
  `access === "member"`, newest loaded id > `lastReadId`, and `unread > 0`. Throttle: at most one call per 3 s with
  one trailing call. Marks up to the newest loaded id (server clamps).
- **Super-admin detection**: `access` from `GET /api/me` (`src/app/api/me/route.ts:14`); the `Session` type has only
  `tier` (`src/lib/session.ts:4`). A super-admin never calls `/read` and sees no unread count. A super-admin without a
  member row already gets the check-in view's error state (`loadMySeats` needs `member.id`,
  `src/ui/portal/my-seats.ts:50-51`), so the panel only shows for one with a member row; unchanged here.
- **Own member id** comes from the same `me()` call (one extra GET per page load; `useMySeats` also calls `/api/me`
  but does not expose the id, and changing the portal hook is out of scope).
- **Zalgo clip**: body wrapper `max-h-[20lh]` with `overflow-y-auto` (a long legitimate message stays readable by
  scrolling inside the bubble, nothing is lost) and `overflow-x-hidden`; names `truncate` in `<bdi>`. Combining marks
  are not stripped (Vietnamese diacritics must render).
- **Floating Check in button stays** (PRE-01 requires it); the panel gets bottom clearance below lg so it never covers
  the list. The in-panel button is SIM-082.1.
- **"New messages" button** is included (small; needed so polls never yank the scroll).
- **Hotspots**: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` on the board. SIM-083 (speech bubbles) will hook
  into `useRoomChat`'s "arrived by poll" messages later; keep a clear seam (`refresh` returns the new messages).

## Blocking questions
None.

## Split proposal
- **Slice A, SIM-082 (this plan)**: side panel with tabs and counts, read-only chat list (latest 50, load older, day
  separators, own alignment, deleted), polling at both cadences with deletions, unread count, throttled read marking.
  Ticket criteria 1, 2, 4, 5.
- **Slice B, SIM-082.1 (new ticket, default)**: composer (Enter sends, Shift+Enter newline, IME guard, code point
  counter, in-flight guard, 422/429 copy from `apiErrorMessage` with `Retry-After` lock, draft kept on failure),
  disabled state "Check in to this room to chat" with an in-panel Check in button shown only when
  `flow.button.action.kind === "checkin"` (calls `flow.button.onPress`, then `refreshNow`), read-only note for a
  super-admin; delete for the author (`own`) and Admin (`useSession().tier === "admin"`, which includes the D86
  super-admin) with an inline two-step confirm, `chat-api` `post`/`remove`. Ticket criteria 3 and 6.
- Default: build slice A now; the orchestrator creates SIM-082.1 (Depends on SIM-082, Areas ui, ux, Gate none).
