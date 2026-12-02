Status: READY

# Plan — SIM-103: Show the unread chat count in the browser tab title

No file in this plan matches a High path in `.claude/loop.config.md` (all changes are under `src/ui/**` and `src/lib/**`).
Gate is `none`; Plan approval policy `high-paths+P1` does not stop this ticket (P3).

## Scope summary
Spec PRE-08 "Browser tab title" (D104): "on every page of the signed-in app, while the count is above 0 the document
title starts with it, e.g. "(1) simap" ("(99+)" above 99); at 0 the prefix disappears. The count is the same
single-room count: the room last shown on the check-in view in this browser tab, or, before the view was opened, the
room the view would show first (PRE-01). No other room, nav item or favicon gets a count. Off the check-in view and
while the browser tab is hidden, the count refreshes every 60 s (the chat list and signal stream stay paused while
hidden, as below); on the visible check-in view it follows the chat updates."
Unread definition (PRE-08): "messages after the member's last read id, within the 7 days, not their own"; a D86
super-admin has "no read state (unread count 0)". Ticket: "Keep each page's own title: only prefix it."
D104 (work/decisions.md): shown room only, every page, 60 s refresh off-view and while hidden.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | n unread → title "(n) <page title>"; at 0 no prefix | Unit `tab-title.test.ts › withUnreadPrefix` (n=0, 1, 5; base kept); `useTabTitle.test.tsx › sets and clears the prefix` |
| 2 | Count shows on every signed-in page | `useTabTitle.test.tsx` renders the hook under the shell with pathname `/seats`, not `/`; `AppShellView`-level wiring in `AppShell.tsx` (one hook in `ShellWithBadge`, which wraps every `(app)` page, `src/app/(app)/layout.tsx`) |
| 3 | Shown room only (last shown on check-in view, else PRE-01 first room); no room → no prefix | Unit `shown-room.test.ts › storedRoom wins over first room`, `› noSeat gives null`, `› stale stored id falls back`; hook test `› no room: no request, no prefix` |
| 4 | Visible check-in view follows chat updates; elsewhere and while hidden refresh every 60 s | Hook test with fake timers `› polls every 60 s when check-in view is not mounted`, `› polls every 60 s when document.hidden`, `› does not poll while check-in view is visible and publishing`, `› published count updates title at once` |
| 5 | Reading the chat clears the prefix | Check-in publishes `chatPanel` unread (0 after `markRead`, `useRoomChat.ts:176`); test `› published 0 removes prefix`; manual: open Chat tab with unread messages, title loses prefix |
| 6 | Above 99 shows (99+) | Unit `tab-title.test.ts › formats 99 as (99) and 100 as (99+)` |

## Ming verification after merge
- In a real second browser tab: a colleague posts in the shown room while simap is on another page (e.g. Seats) and
  the tab is in the background; within about 60 s the tab title shows "(1) simap"; reading the chat clears it.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/tab-title.ts` | New. Pure: `formatUnread(n)` → `""`/`"(n) "`/`"(99+) "`, `withUnreadPrefix(base, n)`, `stripUnreadPrefix(title)` (regex `^\(\d+\+?\) `) | Pure logic first (rule 6) | No |
| `src/lib/tab-title.test.ts` | New unit tests | Rule 6, R5 | No |
| `src/lib/shown-room.ts` | New. Pure: `pickShownRoomId({ stored, firstRoomId })`, `parseStoredRoom(raw)` (accepts a non-empty string, else null) | Choose stored room over PRE-01 first room | No |
| `src/lib/shown-room.test.ts` | New unit tests | Rule 6, R5 | No |
| `src/ui/shell/ShownRoomProvider.tsx` | New client context in the shell: `{ roomId, unread, publish(roomId, unread), setCheckinMounted }`; persists room id in `sessionStorage` key `simap.shownRoom` (try/catch on read and write); `useShownRoom()` (no-op default outside the provider, like `useSetRequestBadge`, `src/ui/requests/useRequestBadge.tsx:37`) | Tech note: "shown room id is shared between the check-in view and the shell in client state (sessionStorage may keep it ...; try/catch)" | No |
| `src/ui/shell/useTabTitle.ts` | New hook, called from the shell: resolves room id (stored → else first-room fallback), gets the count (published value while check-in view is mounted and tab visible; else `createChatApi(apiFetch).list(roomId, { limit: 1 })` → `unread` every 60 s and on `visibilitychange` to visible), applies `document.title` prefix | The title effect for every signed-in page | No |
| `src/ui/shell/FirstRoomResolver.tsx` | New small component rendered by the shell only while no stored/published room id exists; uses `useMySeats`, `useMyPresence`, `useRooms`, `firstRoomInputs`, `firstRoom` (same inputs as `CheckinPage.tsx:74-98`) and reports the room id via a callback | PRE-01 fallback "before the view was opened"; keeps those fetches off the common path | No |
| `src/ui/shell/useTabTitle.test.tsx` | New hook tests (see Tests) | R5 | No |
| `src/ui/AppShell.tsx` | Wrap in `ShownRoomProvider`; call `useTabTitle()` in `ShellWithBadge` (line 15-42) | One place that wraps every signed-in page | No |
| `src/ui/checkin/CheckinPage.tsx` | In `CheckinPageInner`, after `roomId`/`chatPanel` exist (lines 106, 145): effect publishing `roomId` and the unread count (0 when `chatPanel.unread` undefined and `chatPanel.view.status === "ready"`), and marking the view mounted/unmounted | The check-in view is the source of the shown room and of the live count | No |
| `src/ui/checkin/chat-api.ts` | Add optional `limit?: number` to `ChatListQuery` (line 18) and to `list` (lines 98-109) | The existing list endpoint already accepts `limit` 1..50 (`src/lib/validate/chat-query.ts:27-36`); a `limit=1` call returns `unread` cheaply. No new endpoint | No |
| `src/ui/checkin/chat-api.test.ts` | Add a case: `list(id, { limit: 1 })` requests `?limit=1` | R5 | No |

Not touched: `src/app/layout.tsx` (static `metadata.title = shellCopy.brand`, line 28) and every `src/app/api/**` file.

## Data model / migration
None.

## API contract
None. Reuses `GET /api/rooms/:id/chat?limit=1` (existing; response field `unread`, `src/server/chat/chat.ts:258-301`). Unread is server-computed
(not own, within 7 days, 0 for a super-admin). Auth codes come only from the existing `withAuth` wrapper (R7); no write.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/tab-title.test.ts › formatUnread` | 0 → "", 1 → "(1) ", 99 → "(99) ", 100 and 5000 → "(99+) ", negative / NaN → "" |
| `› withUnreadPrefix keeps base` | "simap" + 3 → "(3) simap"; 0 → "simap"; empty base |
| `› stripUnreadPrefix` | removes "(3) " and "(99+) " only at the start; leaves "(x) simap" and titles with parentheses later |
| `src/lib/shown-room.test.ts › parseStoredRoom` | null, "", whitespace, non-string → null |
| `› pickShownRoomId` | stored beats first; first used when stored null; both null → null (member with no room) |
| `src/ui/shell/useTabTitle.test.tsx › sets and clears the prefix` | title "simap" → "(2) simap" → "simap" |
| `› restores base after navigation title change` | a page changes `document.title`; the prefix is re-applied once (no double prefix, MutationObserver on `<title>`) |
| `› polls every 60 s when check-in view is not mounted` | fake timers, mocked `list` called with `limit: 1` |
| `› polls every 60 s when document.hidden even if check-in is mounted` | hidden-tab cadence exception |
| `› does not poll while check-in view is visible and publishing` | follows chat updates only |
| `› published 0 removes prefix` | read state advance |
| `› stale stored room (404) clears stored id and falls back` | deleted/disabled room |
| `› failed poll keeps last count` | error tolerance, like `useRequestBadge` |
| `› no room: no request, no prefix` | `noSeat` |
| `› sessionStorage throws: still works` | try/catch |
| `src/ui/checkin/chat-api.test.ts › list passes limit` | new query param |

## Approach
1. Pure modules `tab-title.ts` and `shown-room.ts` with tests first (R1: `src/lib` imports only lib).
2. `ShownRoomProvider` (ui layer; imports lib only plus other ui). Inside AppShell, outside `AuthGate` is not needed:
   the `(app)` layout already puts `AppShell` inside `AuthGate`, so only signed-in pages use it.
3. `useTabTitle`: base title = `stripUnreadPrefix(document.title)` captured at each apply; effect sets
   `document.title = withUnreadPrefix(base, count)`. A `MutationObserver` on `document.head > title` re-applies the
   prefix when Next replaces the title on navigation (guard against loops by comparing to the last value written).
   On cleanup (sign-out unmount) restore the stripped title.
4. Count source: while the check-in view is mounted and `document.visibilityState === "visible"`, use the published
   count (the check-in already refreshes it with the stream / poll, `useRoomEvents` + `useChatPoll`). Otherwise run an
   interval of 60 000 ms (plus one immediate fetch on mount, on room change and on becoming visible) calling
   `list(roomId, { limit: 1 })`. Keep the last count on failure; a 404 clears the stored room (fallback below).
5. Room id: published/stored id first; if none, render `FirstRoomResolver` (PRE-01 via `firstRoom`, then the room
   code → id from `useRooms`). No seat → null → no prefix, no requests.
6. `CheckinPage` publishes `{ roomId, unread }` and mount state. The chat list and stream stay paused while hidden
   (unchanged); only the shell's count call runs.
7. Rules: R1 (shell imports ui/lib only; no server imports), R3 (no config), R4 (nothing outside the list), R6 (the
   existing org-scoped endpoint), R7 (no new routes). UI copy: none needed (the prefix is not copy); if the reviewer
   wants a screen-reader string, none, because the title is read natively. Run `pnpm format`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Specialist input used
None (fast lane, no consult files).

## Assumptions
- There is no dedicated unread-count endpoint; the room chat list endpoint (`GET /api/rooms/:id/chat`) returns `unread`
  and accepts `limit=1`. Plan uses that (not a new route) per "Reuse the existing unread-count endpoint".
- Page titles today: only the root layout sets one (`metadata.title = "simap"`, `src/app/layout.tsx:28`); the `(app)`
  pages have no own `metadata`. The prefix is applied on the live `document.title`, so a future per-page title still
  works (the observer re-prefixes).
- Stored value is the room id (not code) in `sessionStorage` key `simap.shownRoom`; per browser tab, as the spec says
  "in this browser tab". Stale or inaccessible room → treated as no stored room.
- The count shown on the check-in view comes from the published value only when the room is `ready` (not while
  loading), so the title does not flash a stale number when switching room.
- A super-admin (no member row) gets 0 from the server; no special client code.
- Switching to a room via `?room=` on the check-in view updates the shown room id immediately (publish on `roomId` change).
- First-room fallback duplicates three fetches (seats, presence, rooms) once per signed-in session while no room has
  been shown; accepted for conservatism, and it stops as soon as a room id is known. Not repeated for members with
  `noSeat` after the first resolution within the page lifetime.
- Hotspots: `src/ui/checkin/CheckinPage.tsx`, `src/ui/AppShell.tsx` and `src/ui/checkin/chat-api.ts` may also be edited
  by SIM-101 (mention counts) or SIM-102 (Web Push) if those are open; expect a rebase. I did not check their state.
- Size S (about 250-350 changed lines including tests); no split needed.

## Blocking questions
None.

## Split proposal
None.
