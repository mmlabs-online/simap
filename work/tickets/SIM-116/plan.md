Status: READY

High path: none of the files below match a High path in `.claude/loop.config.md`. Gate none, fast lane, no consult.

# Plan — SIM-116: Request-a-seat card and browse view for members with no seat; My Portal and search links to the check-in map

## Scope summary
`docs/spec-v1.md` PRE-02 (lines 1030-1041), quoted:
- "**Request-a-seat card** (D109; replaces the no-seat empty state): a member with no assigned seat at all sees, in place of the welcome card and on every arrival (once per page load), a card in the same style: a "Your next quest: get a seat" tag, the member's pixel character, "Welcome, <display name>", the line "You don't have a seat yet. Pick a room and choose an empty seat.", one dropdown of every open room of the org by room name (default: the `?room=` room when given and open, else the first open room by room code), and a "Choose a seat" button. When the member has pending seat requests, the card also lists them ("Request for <seat> in <room> is pending"). Nothing can be checked in."
- ""Choose a seat" opens the check-in room view in **browse mode** (D108) on the chosen room (with the `?seat=` seat's detail open when the link named one): the map, the room switcher (every open room, PRE-01), seat detail with "Request this seat" (SEA-05, REG-01), and chat (D100); no Check in button. After that the browse view stays for the page load. With no open room at all, the card shows "There are no rooms yet." and no dropdown or button."
- "Keyboard-operable and screen-reader labelled (the dropdown has a label); works at 390 px."

POR-02 (lines 763-774): "View on map" opens `/checkin?room=<room code>&seat=<seat code>` "for every tier, since `/rooms/<code>` has no map"; "With no seat and no request, an empty state "Request a seat" opens the check-in view in browse mode".
DSH-02 (lines 831-834): "any user exports a room's layout as an image (PNG) from the room map, which lives on the check-in view (D27; Should; D108)"; "For a User, a seat result links to the check-in view ... never to `/rooms` (D108)." The ticket widens the seat-result link to every tier (ticket criterion 4).

Current state in the code:
- No-seat today: `shownRoom` gives `noSeat` when no `?room=` is valid (`CheckinPage.tsx:99-104, 308-309`), rendered by `CheckinView.tsx:72-83` ("You don't have a seat yet" + link to `/search` or `/rooms`). With a valid `?room=` a no-seat member already sees the room map (no welcome card), because `autoOpen` needs `seatCount > 0` (`src/lib/checkin-popup.ts:21-38`).
- Links: `seatResultHref(hit, tier)` (`src/ui/search/search-state.ts:164-174`) sends only `tier === "user"` to `/checkin`; Manager/Admin go to `/rooms/<code>?seat=`. Used by `SeatCard.tsx:22` (View on map), `SearchView.tsx:32`, and also `DashboardView.tsx:53` and `devices/device-labels.tsx:32` (out of this ticket).
- Empty state of My Portal: `MySeatView.tsx:99-109`, link `"/search"` or `"/rooms"`, copy `portalCopy.seat.emptyAction` = "Browse rooms" (`src/ui/copy/portal.ts:32`).
- PNG export: no export code exists anywhere in `src/ui` (only `photo-canvas.ts` uses `toBlob`, for profile photos).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A member with no seat sees the card on arrival: tag "Your next quest: get a seat", pixel character, "Welcome, <name>", labelled dropdown of every open room (default: `?room=` room when open, else first open room by code), their pending requests, "Choose a seat" | Unit `src/lib/request-card.test.ts`: `requestCardRooms` drops disabled, sorts by code; `requestCardDefault` (open `?room=` wins, disabled/unknown/null falls to first by code, empty list gives null); `pendingRequestLines` keeps only `pending`. Unit `src/ui/checkin/RequestSeatCard.test.tsx` (static markup): tag, greeting, intro line, `<label>` bound to the `<select>`, one `<option>` per room by name, pending line "Request for B2-03 in <room name> is pending", button. Local run: member with no seat opens `/checkin` and `/checkin?room=B2&seat=B2-03`. |
| 2 | "Choose a seat" opens the browse view of the chosen room (switcher, request, chat, no Check in), with `?seat=` seat detail open when the link named one | Unit `src/lib/request-card.test.ts › chooseHref`: chosen room equals the `?room=` room keeps `?seat=`, other room drops it. Unit `request-card.test.ts › requestCardOpen`: open before choosing, closed after, stays closed for the page load, reopens only when the shown room is not a room. Local run: after the click the map, switcher (every open room), chat show and there is no Check in button (SIM-114 hides it where there is no seat); the seat panel is open when the link had `?seat=`. |
| 3 | No open room: "There are no rooms yet." and no dropdown or button | `RequestSeatCard.test.tsx`: empty `rooms` renders the text and no `<select>`/`<button>`. Local run with an org that has only disabled rooms. |
| 4 | My Portal "View on map" and the empty state, and search seat results, link to `/checkin?room=<code>&seat=<code>` for every tier | Unit `search-state.test.ts › checkinSeatHref`: encoded codes, empty room code gives null, never `/rooms`. `SeatCard.test.tsx` (update line 35 case): link is `/checkin?room=R1&seat=A1` for user, manager and admin sessions. `SearchView.test.tsx`: seat hit link per tier. `MySeatView.test.tsx`: empty-state link is `/checkin` with copy "Request a seat". Local run: User, Manager, Admin click each link. |
| 5 | The PNG layout export (DSH-02) is offered from the check-in map | NOT in this slice: see `## Split proposal`. The ticket must stay open for it or a follow-up ticket is cut; Ming decides. |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/request-card.ts` (new) | Pure: `requestCardRooms(rooms)` (open rooms by code), `requestCardDefault(rooms, requested)`, `pendingRequestLines(items, rooms)`, `requestCardOpen({seats, seatCount, rooms, browsing, shownIsRoom})`, `chooseHref(pathname, code, requested, seatCode)` (reuses `checkinRoomHref` from `src/lib/room-switcher.ts:27`) | Pure logic first, testable | no |
| `src/lib/request-card.test.ts` (new) | Tests listed below | Tests | no |
| `src/ui/checkin/RequestSeatCard.tsx` (new) | Presentational card in the style of `CheckinWelcome.tsx` (same DOTS panel, `Button variant="pixel"`, label + select as in `CheckinWelcome.tsx:64-81`); props: name, character, rooms, selectedCode, pending lines, onSelect, onChoose; empty-rooms variant | PRE-02 card | no |
| `src/ui/checkin/RequestSeatCard.test.tsx` (new) | Static-markup tests | Tests | no |
| `src/ui/checkin/RequestSeatCardContainer.tsx` (new) | Client container: holds the selected code, calls `useMyCharacter(apiFetch, true)`, `useAtlas()`, `useMyRequests(createRequestsApi(apiFetch))` (so the requests call happens only for members with no seat), renders `RequestSeatCard`, `onChoose` calls the `onChoose(code)` prop | Keeps `CheckinPage`/`useCheckinFlow` edits minimal | no |
| `src/ui/copy/checkin-popup.ts` | Add `requestCard` copy: quest, greeting(name), intro, roomLabel, choose, pendingLine(seat, room), noRooms | D36 copy file; same file as the welcome copy | no |
| `src/ui/checkin/CheckinPage.tsx` | Minimal: (a) `const [browsing, setBrowsing] = useState(false)`; (b) before the `flow.popup.open` return (line ~279) add `if (requestCardOpen({...})) return <RequestSeatCardContainer rooms={offered} requested={requested} seatCode={openCode} onChoose={(href) => { setBrowsing(true); router.replace(href, { scroll: false }); }} />`; (c) drop the `shown.kind === "noSeat"` state branch (lines 308-309) into the loading branch | Hook the card in | no |
| `src/ui/checkin/CheckinView.tsx` | Remove the `noSeat` state, its `Link` import and the `useSession` tier use if unused (lines 13, 72-83) | The card replaces the empty state (D109 (2)) | no |
| `src/ui/checkin/CheckinView.test.tsx` | Remove/replace noSeat cases (lines ~69-95) | Tests | no |
| `src/ui/copy/checkin.ts` | Remove `noSeatTitle`, `requestSeat` (lines 7-8) if unused after the above | Dead copy | no |
| `src/ui/search/search-state.ts` | Add `checkinSeatHref(hit)` returning `/checkin?room=&seat=` via `checkinRoomHref("/checkin", ...)`, null for an empty room code. Leave `seatResultHref` as is (Dashboard and device links keep their behaviour) | Link for every tier | no |
| `src/ui/search/search-state.test.ts` | Tests for `checkinSeatHref` | Tests | no |
| `src/ui/search/SearchView.tsx` | Seat hit link uses `checkinSeatHref` (line 32; drop `useSession` if unused) | DSH-02 | no |
| `src/ui/search/SearchView.test.tsx` | Seat link per tier | Tests | no |
| `src/ui/portal/SeatCard.tsx` | View on map uses `checkinSeatHref` (line 22; drop `useSession`) | POR-02 | no |
| `src/ui/portal/SeatCard.test.tsx` | Update the `/rooms/R1?seat=A1` case (line 35) | Tests | no |
| `src/ui/portal/MySeatView.tsx` | Empty-state link to `/checkin` for every tier (lines 99-109; drop `tier`/`useSession` if unused) | POR-02 | no |
| `src/ui/portal/MySeatView.test.tsx` | Empty-state link and copy | Tests | no |
| `src/ui/copy/portal.ts` | `seat.emptyAction`: "Request a seat" (line 32) | Spec copy | no |

The implementer must not touch files outside this list without recording why in impl-log.

## Data model / migration
None.

## API contract
None. Uses existing `GET /api/rooms` (open to User), `GET /api/me`, and the my-requests list (`createRequestsApi(...).mine()`).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/request-card.test.ts › requestCardRooms` | Drops disabled, sorts by code, empty and all-disabled lists |
| `› requestCardDefault` | `?room=` open wins; `?room=` disabled/unknown/null gives first by code; empty gives null; case-sensitive codes |
| `› pendingRequestLines` | Only `pending`, seat code and room name; missing room name falls back to the room code; Vietnamese diacritics in room names kept |
| `› requestCardOpen` | Seats not ready: false; has seats: false; rooms not ready: false; no seats and not browsing: true (also with zero rooms); browsing with a shown room: false; browsing but shown is not a room (room disabled meanwhile): true |
| `› chooseHref` | Same room as `?room=` keeps `?seat=`; other room drops it; no `?room=` drops it |
| `src/ui/checkin/RequestSeatCard.test.tsx` | Criteria 1 and 3: copy, label bound to select, options by name, pending line, no-rooms state without select/button, button disabled-free |
| `src/ui/search/search-state.test.ts › checkinSeatHref` | Criterion 4: encoding, empty room code null |
| `SeatCard.test.tsx`, `SearchView.test.tsx`, `MySeatView.test.tsx` (updated) | Criterion 4 for user, manager, admin |
| `CheckinView.test.tsx` (updated) | noSeat state gone; loading/error/room still render switcher and button slot |

## Approach
1. Pure `src/lib/request-card.ts` plus tests (R1: `lib` only imports `lib`).
2. `RequestSeatCard` + copy + tests; then `RequestSeatCardContainer` (ui imports `lib` via `@/`, relative ui imports otherwise).
3. Wire into `CheckinPage.tsx` with the smallest edit; remove the `noSeat` view state and its copy/tests.
4. `checkinSeatHref` and the three link changes; update tests.
5. Run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.
6. Manual: User, Manager, Admin with no seat at desktop and 390 px: card on `/checkin`, `?room=` default, `?room=X&seat=Y` opens the seat detail after "Choose a seat", keyboard Tab through dropdown and button; org with no open room.
R4: nothing else changes. Welcome card for members with a seat is untouched (ticket out of scope).

## Specialist input used
None (fast lane).

## Assumptions
- **Builds on the SIM-114 plan** (`work/tickets/SIM-114/plan.md`, not implemented yet): relies on SIM-114 hiding the Check in button in rooms where the member has no seat (so browse mode has no Check in), on its `?room=`/`?seat=` handling in `CheckinPage.tsx`, and on `checkinRoomHref`. SIM-114 must merge first (ticket `Depends on`).
- Overlap in `CheckinPage.tsx`: SIM-114 (`hasSeatInRoom` near line 104), SIM-115 (seat panel `actions`, lines ~404-423) and SIM-118 (welcome card link ordering, `flow`/`useCheckinFlow`) edit it too. This ticket touches only: one `useState`, one early return placed just before the `flow.popup.open` return (~line 279), and the `noSeat` branch (~308-309). It does not edit `useCheckinFlow.ts`, `checkin-popup.ts` or the seat-panel block, by putting the new card in its own container and lib file. Expect a rebase on `CheckinPage.tsx`; SIM-118 may also change the early-return area.
- `CheckinView.tsx` and `CheckinView.test.tsx` are touched only here among the batch tickets (SIM-117 does not edit them).
- The card is shown only after the rooms list loads (so "There are no rooms yet." is not flashed); while loading the existing skeleton shows. A rooms error keeps today's error behaviour.
- "Pending requests" are read with the existing my-requests list (first page, 50 items); only `pending` rows are listed. A pending request does not remove the card: the member still has no seat.
- `seatResultHref` is kept for the Dashboard and device placement links, whose behaviour for Manager/Admin is outside this ticket; a follow-up can move them to `checkinSeatHref` if Ming wants every seat link on the map.
- Browse mode lives in the page's `browsing` state, so a reload shows the card again (spec: "once per page load").

## Blocking questions
None.

## Split proposal
Criterion 5 (PNG layout export from the check-in map) is not planned in this slice. No export code exists, and it needs a new button plus canvas capture in `src/ui/roomlayout/RoomMap.tsx` / `RoomMapSection.tsx` (shared with the layout editor and not in the ticket's file list). The spec marks it "Should; if feasible in v1". Proposal: cut it as a follow-up ticket (SIM-116b: "Export room layout as PNG from the check-in map"), Size S, ui, depends on SIM-114/115. This ticket's slice (the card, browse mode and links) is about 250-350 changed lines including tests.
