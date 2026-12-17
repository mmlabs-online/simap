Status: READY

# Plan — SIM-229.2: Lobby entry points: cards, switcher, room edit, editor, dashboard

## Scope summary
Spec `docs/spec-v1.md`, quoted:

- **PRE-16 *Entry points*** (l.2535-2542): "Welcome card (PRE-02): lobbies listed after seat rooms as "<name> (Lobby)".
  Request-a-seat card (PRE-02, D109): "Check in to lobby" when a lobby is selected, default the org's default lobby
  (first open lobby by room code). First room (PRE-01): a seatless member falls back to the default lobby. Room
  switcher: "Lobby" label. Check in button in every open lobby for every tier, "Move here" where *Move room* applies
  (PRE-01)." / "Dashboard (DSH-01): lobbies are outside seat capacity; an "In lobbies now" count (OQ-288)." /
  "Keyboard-operable and screen-reader labelled (the lobby label is text, never colour alone); works at 390 px."
  (The l.2540 provider line is server work and was done in SIM-228.2.)
- **PRE-16 *Setting*** (l.2491-2497): "An Admin (including the D86 grant) marks a room as a lobby, or unmarks it, in the
  room edit dialog (ROO-01) … A Manager cannot (422 `not_allowed`)." "marking a room that has any seat is refused
  with 409 `room_has_seats` … The layout editor hides the seat sets from the palette for a lobby (LAY-02)."
- **PRE-16 *Move room*** (l.2514-2517): the moves are lobby → a room where the member has a seat, seat room → lobby,
  and lobby → lobby. "a move from one seat room to another seat room is still 409 `already_checked_in`."
- **PRE-01** (l.1798-1800): "for a member with no seat, the org's default lobby (first open lobby by room code, PRE-16,
  D216; was: browse mode), else the request-a-seat card". l.1806-1807: "Lobbies are listed among them with a "Lobby"
  label (text, not colour alone; PRE-16)." l.1808-1811: "The floating "Check in" button shows only in a room where the
  member has an assigned seat (PRE-03), and in every open lobby for every tier (PRE-16, D216); while checked in
  elsewhere it reads "Move here" where PRE-16 *Move room* allows it. … The Check out button and the open tag (PRE-06)
  are unchanged."
- **PRE-02** (l.1826-1828): "The dropdown also lists every open lobby of the org, after the seat rooms, labelled
  "<name> (Lobby)"; choosing one checks in to that lobby with no seat (OQ-284), and the line names the lobby instead of
  a seat." l.1836-1840: "Nothing can be checked in, except a lobby (PRE-16, D216): the dropdown labels lobbies
  "<name> (Lobby)" and defaults to the `?room=` room when given and open, else the org's default lobby (first open lobby
  by room code), else the first open room; with a lobby selected the button is **"Check in to lobby"** (checks in,
  opens the lobby's room view, walk-in as PRE-16), otherwise "Choose a seat"."
- **ROO-01** (l.351-353): "The room edit dialog has a **Lobby** switch (Admin only, as the music lounge mark,
  PRE-15). Marking a room that has seats is refused (OQ-280); unmarking ends its lobby check-ins (OQ-287)."
- **ROO-03** (l.405-407): "A disabled lobby is left out of the "In lobbies now" count (DSH-01, PRE-16)."
- **LAY-02** (l.765-766): "the editor hides the seat sets from the palette for a lobby room".
- **DSH-01** (l.1303-1306): "Lobbies have no seats and are left out of seat capacity and occupancy (no occupancy
  ring). The Dashboard shows an **"In lobbies now"** count: members with an active lobby check-in across the org's
  open lobbies, computed at page load, with no names, no history and not in the CSV export (OQ-288). It is a live head
  count like the Online tab count (PRE-06), never an attendance report (D78)."
- **OQ-280** (l.5006): the editor hides seat sets for a lobby. **OQ-284** (l.5017): a member who has a seat may check
  in to a lobby. **OQ-286** (l.5021): the moves listed above. **OQ-287** (l.5024): unmarking ends check-ins.
  **OQ-288** (l.5026): "one "In lobbies now" number across the org's open lobbies, every tier that sees the Dashboard,
  computed at page load, no names, no per-lobby history, not in CSV". **OQ-289** (l.5029): "the layout editor warns
  (never blocks a save, as PRE-07) when a lobby has no door." OQ-281/282/283/285/290 need no UI work in this ticket.
- **D216** (`work/decisions.md` l.223) items (6) and (8): the cards, firstRoom, the Check in button, and the dashboard.

The server side already exists: check-in (`PUT /api/me/presence`) accepts a lobby, `PUT /api/me/presence/room` moves
the check-in (`src/app/api/me/presence/room/route.ts`), `validateRoomPatch` accepts `lobby`
(`src/lib/validate/room.ts:9,15,95-98`), `RoomDto.lobby` exists (`src/lib/rooms/types.ts:13-14`), and `api.ts` copy
already maps `room_has_seats`, `lobby_no_seats`, `lobby_no_space`, `no_seat_in_room`, `not_checked_in` and
`room_disabled` (`src/ui/copy/api.ts:87-100`). The only server change is the dashboard count.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A member with no seat sees "Check in to lobby" and lands in the default lobby after clicking it. | `request-card.test.ts` › RC1-RC3 (default = `?room=` room, else the first open lobby by code, else the first room); `checkin-room.test.ts` › CR1-CR3 (seatless member → default lobby); `RequestSeatCard.test.tsx` › RS1-RS4 (the lobby option label, "Check in to lobby" with a lobby selected, "Choose a seat" otherwise, the busy/alert states); `request-card.test.ts` › RC4-RC6 (the card closes once the member checked in today). Screenshot `request-card-lobby-{390,desktop}.png`. |
| 2 | A member with a seat can pick a lobby on the welcome card and check in there. | `checkin-popup.test.ts` › WR1-WR3 (`welcomeRooms`: seat rooms first, then lobbies by code, `seatCode` null for a lobby); `CheckinWelcome.test.tsx` › CW1-CW3 (the option "<name> (Lobby)", the lobby line names the lobby and no seat, the button sends the lobby's `roomId`). Screenshot `welcome-lobby-{390,desktop}.png`. |
| 3 | In a seat room while checked in to a lobby, the button reads "Move here" and moves the check-in. | `checkin-popup.test.ts` › BA1-BA10 (every `buttonAction` branch, including lobby → seat room = move, seat → lobby = move, lobby → lobby = move, seat → seat = checkout, own room = checkout, seatless member in a seat room = hidden); MO1-MO4 (`moveRoomOutcome`); `presence-api.test.ts` › PA1 (`moveRoom` sends `PUT /api/me/presence/room {roomId}`); `CheckinButton.test.tsx` › CB1-CB2 (visible "Move here", accessible name "Move here: <room name>"). Screenshot `buttons-{390,desktop}.png`. |
| 4 | An Admin toggles Lobby in room edit; a Manager does not see the switch. | `room-form.test.ts` › RF1-RF3 (`lobby` in the form, the patch sends `lobby` only when it changed, create never sends it); `RoomFormDialog.test.tsx` › RD1-RD3 (switch and hint shown in edit mode with `canMarkLobby`, hidden without it, hidden in create mode); existing `RoomsView.test.tsx:45,97` (a non-Admin has no Edit action, so never opens the dialog) plus RV1. Screenshot `room-edit-lobby-{390,desktop}.png` (with the `room_has_seats` message after Save). |
| 5 | The dashboard capacity excludes lobbies and shows the "In lobbies now" count. | `pnpm test:db src/server/dashboard/dashboard.db.test.ts` › DB1-DB3; `DashboardView.test.tsx` › DV1-DV2; RoomCard lobby case RV2. `git diff` shows no change under `src/server/export/**` or `src/lib/export/**` (not in CSV). Screenshot `dashboard-{390,desktop}.png`. |
| 6 | Keyboard-operable, screen-reader labelled (the lobby label is text, never colour alone), works at 390 px. | Native `<select>`, `<button>` and `<input type=checkbox>` only (no new custom widgets). Tests: the "(Lobby)" text is inside the `<option>` / `role="option"` text and the switcher input value (`RoomSwitcher.test.tsx` › SW1-SW2); the Move button's `aria-label` (CB2); errors in `role="alert"` (RS4); the editor warning in `role="status"` (EW1). The 390 px screenshots show no clipping or horizontal scroll. |
| 7 | Layout editor: seat sets hidden for a lobby; a warning (never blocking) when a lobby has no door. | `palette.test.ts` › PG1-PG2; `reachability.test.ts` › LN1-LN4; `EditorWarnings.test.tsx` › EW1-EW2. Screenshot `editor-lobby-no-door-desktop.png` (the editor is desktop-only). |
| 8 | Checks green. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test` (including `src/ui/copy/no-literals.test.ts`), `pnpm build`; `pnpm test:db` in CI. |

AC7 comes from the ticket's *Scope* list ("Layout editor: seat sets hidden for a lobby; warning … when a lobby has no
door"); the ticket's AC list leaves it out, so it is added here to give it a test.

## Ming verification after merge
- On a deployed org with a lobby room and a seatless member: the request card defaults to the lobby, "Check in to
  lobby" opens the lobby with the walk-in, and a seated member sees "Move here" in their seat room while in the lobby
  (needs Identity sign-in and real data).
- The Dashboard "In lobbies now" number matches the Online tab counts of the open lobbies.

## Files to create / modify
None of these match a High path (`.claude/loop.config.md` → High paths): no migration, no `*.sql`, no auth/config,
no `src/server/http/**`.

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/rooms/visibility.ts` | Add `defaultLobby(rooms)`: the first room with `lobby && !disabled` by room code, else null | one "default lobby" rule for firstRoom, the request card and the tab title (PRE-01, PRE-02) | no |
| `src/lib/rooms/visibility.test.ts` | DL1-DL2 | test | no |
| `src/lib/checkin-room.ts` | `CheckinInputs.defaultLobbyCode: string \| null`; with no seat room, `firstRoom` returns the default lobby before `noSeat` (l.22-23) | PRE-01 l.1799-1800 | no |
| `src/lib/checkin-room.test.ts` | CR1-CR3; existing cases pass `defaultLobbyCode: null` | test | no |
| `src/lib/shown-room.ts` | `resolveFirstRoomId`: `offered` items gain an optional `lobby`, pass `defaultLobby(offered)?.code ?? null` (l.26-32) | new `firstRoom` input; tab title uses the same rule | no |
| `src/lib/shown-room.test.ts` | SR1 (a seatless member resolves the default lobby id) | test | no |
| `src/lib/checkin-popup.ts` | `welcomeRooms(seatRooms, lobbies)` and `WelcomeRoom` (`seatCode: string \| null`); `ButtonAction` gains `{ kind: "move"; roomId; name }`; `buttonAction` reworked (rules below; drops `seatCount`, adds `lobbies`); new `moveRoomOutcome` | PRE-02 l.1826-1828, PRE-01 l.1808-1811, PRE-16 *Move room* | no |
| `src/lib/checkin-popup.test.ts` | WR1-WR3, BA1-BA10, MO1-MO4; existing `buttonAction` cases updated to the new input | test | no |
| `src/lib/request-card.ts` | `requestCardDefault`: `?room=` room, else first lobby, else first room (l.13-19); `requestCardOpen` gains `presence: Load` and `today: boolean` (l.46-55) | PRE-02 l.1836-1840; closing the card after a lobby check-in | no |
| `src/lib/request-card.test.ts` | RC1-RC6 | test | no |
| `src/lib/layout-editor/reachability.ts` | New `lobbyNoDoor(draft, specs): boolean` (walk grid has no door entry). `draftWarnings` unchanged so the golden snapshot (`editor.golden.test.ts.snap:5750-5832`) stays the same | OQ-289 | no |
| `src/lib/layout-editor/reachability.test.ts` | LN1-LN4 | test | no |
| `src/lib/layout-editor/palette.ts` | New `editorPaletteGroups({ seatGroup, catalog, lobby })`: drops the seat group for a lobby | LAY-02 l.765, OQ-280 | no |
| `src/lib/layout-editor/palette.test.ts` | PG1-PG2 | test | no |
| `src/lib/dashboard/types.ts` | `DashboardTotals.inLobbies: number` (doc: "members with an active lobby check-in in open lobbies; never in CSV") | DSH-01 l.1303-1306 | no |
| `src/server/dashboard/dashboard.ts` | `TOTALS_SQL` gains an `in_lobbies` subquery; `getDashboard(pool, scope, opts, now = new Date())` binds `workDateUtc7(now)` as `$2` | DSH-01, OQ-288, ROO-03 l.405-407 | no |
| `src/server/dashboard/dashboard.db.test.ts` | DB1-DB3; the three `totals` `toEqual` (l.43, l.72, l.176) gain `inLobbies: 0` | R5, R6 | no |
| `src/ui/checkin/presence-api.ts` | `moveRoom(roomId)` → `PUT /api/me/presence/room` (idempotent PUT, so the `apiFetch` re-send is safe) | Move here | no |
| `src/ui/checkin/presence-api.test.ts` | PA1 | test | no |
| `src/ui/checkin/useCheckinFlow.ts` | Pass `lobbies` (with names) and named seat rooms to `buttonAction`; a `move` branch in `press()` using `moveRoomOutcome` (no `ownCheckedIn()`: a move never pays); welcome rows from `welcomeRooms`; expose `lobbyCheckIn: { busy, errorCode, onCheckIn(roomId, code) }` for the request card, sharing `checkIn()` (so the PTS-04 cookie celebration runs) | PRE-01, PRE-02, PRE-16 | no |
| `src/ui/checkin/CheckinPage.tsx` | `first` waits for rooms when the member has no seat, and passes `defaultLobbyCode` (l.156-162); pass `lobbies` to the flow (l.691-699); `requestCardOpen` gets `presence` and `today` (l.720-728); the container gets `lobbyCheckIn`, and after an ok check-in the URL is replaced with the lobby's `?room=` (l.729-738) | wiring | no |
| `src/ui/checkin/CheckinWelcome.tsx` | Props `rooms: WelcomeRoom[]` (was `seatRooms`). A lobby option reads `copy.lobbyOption(name)`, and its line is `copy.lobbyLine(name)` instead of `copy.waiting` (l.59-63, l.75-79) | PRE-02 l.1826-1828 | no |
| `src/ui/checkin/CheckinWelcome.test.tsx` | CW1-CW3; existing cases renamed to `rooms` | test | no |
| `src/ui/checkin/RequestSeatCard.tsx` | `rooms` items `{ id, code, name, lobby }`; lobby option label; with a lobby selected: button `copy.checkInLobby`, icon `login`, `disabled`/`aria-busy` while busy, `onCheckInLobby(id, code)`; an error `role="alert"` above the button (l.82-92) | PRE-02 l.1836-1840 | no |
| `src/ui/checkin/RequestSeatCard.test.tsx` | RS1-RS4 | test | no |
| `src/ui/checkin/RequestSeatCardContainer.tsx` | Pass `lobbyCheckIn` through; the default comes from the new `requestCardDefault` | wiring | no |
| `src/ui/checkin/CheckinButton.tsx` | `move` label `button.moveHere`, `aria-label={button.moveHereLabel(name)}` (l.16-21) | PRE-01 l.1809 | no |
| `src/ui/checkin/CheckinButton.test.tsx` | CB1-CB2 | test | no |
| `src/ui/RoomSwitcher.tsx` | A local `optionLabel(r)` = `r.lobby ? copy.lobbyOption(code, name) : copy.option(code, name)`, used at l.50 and l.102 | PRE-01 l.1806-1807 | no |
| `src/ui/RoomSwitcher.test.tsx` | SW1-SW2 | test | no |
| `src/ui/rooms/room-form.ts` | `RoomForm.lobby`; `emptyForm`/`formFromRoom`; `toPatchBody` sends `lobby` only when it changed, like `musicLounge` (l.70-72) | ROO-01 l.351 | no |
| `src/ui/rooms/room-form.test.ts` | RF1-RF3 | test | no |
| `src/ui/rooms/RoomFormDialog.tsx` | New prop `canMarkLobby: boolean`; in edit mode and only when it is true, a `DialogCheckbox` "Lobby" plus the hint, below the lounge mark (l.130-139). A refusal shows through the existing dialog `error` (`apiErrorMessage("room_has_seats")`) | ROO-01, PRE-16 *Setting* | no |
| `src/ui/rooms/RoomFormDialog.test.tsx` | RD1-RD3; existing renders pass `canMarkLobby` | test | no |
| `src/ui/rooms/RoomsPage.tsx` | `canMarkLobby={canManage}` (Admin, D86 grant included through the session tier) (l.122-128) | Admin only | no |
| `src/ui/rooms/RoomCard.tsx` | For `room.lobby`: a `Pill` "Lobby" (icon `group`) in place of the seat summary, and no `OccupancyRing` (l.39-43) | DSH-01 "no occupancy ring" | no |
| `src/ui/rooms/RoomsView.test.tsx` | RV1 (Manager: no Edit, existing l.97 kept), RV2 (lobby card: pill, no ring) | test | no |
| `src/ui/roomlayout/LayoutEditor.tsx` | New prop `lobby: boolean`; `groups` from `editorPaletteGroups` (l.117-120); `lobbyNoDoor` memo next to `warnings` (l.301); pass `noDoorLobby` to `EditorWarnings` (l.433-437) | LAY-02, OQ-289 | no |
| `src/ui/roomlayout/LayoutEditorPage.tsx` | `lobby={resolution.room.lobby}` (l.83-99; `roomId !== null` means `found`) | wiring | no |
| `src/ui/roomlayout/EditorWarnings.tsx` | Optional `noDoorLobby`; the existing `role="status"` box lists `copy.noDoorLobby` (l.24, l.34). Save is never gated | OQ-289 | no |
| `src/ui/roomlayout/EditorWarnings.test.tsx` | EW1-EW2 | test | no |
| `src/ui/dashboard/DashboardView.tsx` | One `StatTile icon="group" label={copy.tiles.inLobbies}` after the occupancy rate tile (l.130-134) | DSH-01 | no |
| `src/ui/dashboard/DashboardView.test.tsx` | DV1-DV2; fixtures (l.10, l.70) gain `inLobbies` | test | no |
| `src/ui/dashboard/dashboard-api.test.ts` | Fixture totals (l.14) gain `inLobbies: 0` | type | no |
| `src/ui/copy/checkin-popup.ts` | `lobbyOption(name)` "<name> (Lobby)", `lobbyLine(name)` "Check in to <name> (Lobby). No seat needed.", `requestCard.checkInLobby` "Check in to lobby", `button.moveHere` "Move here", `button.moveHereLabel(name)` "Move here: <name>" | D36 | no |
| `src/ui/copy/shell.ts` | `roomSwitcher.lobbyOption(code, name)` "<code> - <name> (Lobby)" | D36 | no |
| `src/ui/copy/rooms.ts` | `fields.lobby` "Lobby", `lobbyHint` "Anyone in the org can check in here without a seat. A lobby cannot have seats. Unmarking ends every check-in here.", `lobbyMark` "Lobby" | D36 | no |
| `src/ui/copy/roomlayout.ts` | `editor.warnings.noDoorLobby` "This lobby has no usable door. Members appear on a free tile instead." | D36 | no |
| `src/ui/copy/dashboard.ts` | `tiles.inLobbies` "In lobbies now" | D36 | no |
| `src/app/dev/lobby-entry/page.tsx` | Dev-only page: `NODE_ENV === "development"`, else `notFound()`; dynamic import, as `src/app/dev/roommap-lobby/page.tsx` | screenshots (CLAUDE.md UI rule) | no |
| `src/app/dev/lobby-entry/page.test.tsx` | DP1-DP3 guard cases, copied from `roommap-lobby/page.test.tsx` | dev guard | no |
| `src/app/dev/lobby-entry/LobbyEntryDemo.tsx` | Panels picked by buttons (only one shows, because the dialog is modal): request card, welcome card, buttons, switcher list, room edit dialog, editor warning, dashboard. `data-demo-fixture={DEMO_FIXTURE_MARKER}`. Demo-only labels in `{"…"}` expressions, as `LobbyDemo.tsx:51,59`, so `no-literals.test.ts` passes | screenshots | no |
| `src/app/dev/lobby-entry/lobby-entry-fixture.ts` | Fixture rooms (one with Vietnamese diacritics, e.g. "Sảnh chính"), a `DashboardDto`, and a `RoomsApi` stub whose `update` answers `room_has_seats` | screenshots | no |
| `work/tickets/SIM-229.2/screenshots/*.png` | Captures listed in Approach step 5 | CLAUDE.md UI PR rule | no |

That is 51 source files plus the screenshots (`work/tickets/SIM-229.2/impl-log.md` is the implementer's own file).

## Data model / migration
None. `rooms.lobby` and `presence.room_id` exist (SIM-226). The dashboard count only reads them.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/dashboard` (unchanged route) | — | `totals` gains `inLobbies: number` (additive) | unchanged | unchanged (`tier: "user"`) |

No other endpoint changes. The client starts calling the existing `PUT /api/me/presence/room` (SIM-228.2).

`in_lobbies` SQL (in `TOTALS_SQL`, reusing the one active rule from `src/server/presence/sql.ts:8-18`):
```sql
(select count(distinct p.member_id)::int
   from ${PRESENCE_FROM}
   join members m on m.org_id = p.org_id and m.id = p.member_id
  where p.org_id = $1 and ${activeWhere("$2")} and p.seat_id is null and r.lobby
    and ${COUNTED_ROOM_SQL("r")} and m.status = 'active') as in_lobbies
```
R6: `orgQuery` binds `$1`; every join repeats `org_id` (`PRESENCE_FROM` joins on org already). `m.status = 'active'`
matches the Online tab read (`src/server/presence/read.ts:37`).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `visibility.test.ts` › DL1 "defaultLobby: first open lobby by code; a disabled lobby is skipped" / DL2 "no lobby → null" | default lobby rule |
| `checkin-room.test.ts` › CR1 "no seat, default lobby → that lobby" / CR2 "no seat, no lobby → noSeat" / CR3 "a seat room or an active check-in still wins over the lobby" | AC1, PRE-01 |
| `shown-room.test.ts` › SR1 "seatless member: the default lobby's id" | tab title stays in step |
| `checkin-popup.test.ts` › WR1 "seat rooms first (existing order), then lobbies by code" / WR2 "a lobby row has seatCode null" / WR3 "no lobbies → the seat rooms only" | AC2 |
| `checkin-popup.test.ts` › BA1 "presence loading → hidden" / BA2 "error in a seat room or a lobby → retry; error elsewhere → hidden" / BA3 "not checked in, seat room → checkin" / BA4 "not checked in, lobby, seatless member → checkin" / BA5 "not checked in, room without own seat → hidden" / BA6 "active, shown = active room → checkout" / BA7 "active in a lobby, shown seat room with own seat → move" / BA8 "active in a seat room, shown lobby → move" / BA9 "active in a lobby, shown other lobby → move" / BA10 "active in a seat room, shown other seat room → checkout (no move, PRE-03); active in a lobby, shown room without own seat → checkout" | AC3, PRE-01 |
| `checkin-popup.test.ts` › MO1 "ok → apply, no error" / MO2 "not_checked_in → refresh presence + error" / MO3 "already_checked_in → refresh, no error" / MO4 "no_seat_in_room → reload seats + error; lobby_no_space / room_disabled → error" | AC3 errors |
| `request-card.test.ts` › RC1 "`?room=` wins when offered" / RC2 "else the first lobby by code" / RC3 "no lobby → first room" | AC1 |
| `request-card.test.ts` › RC4 "presence loading → closed" / RC5 "checked in today (active, or checked out since) → closed" / RC6 "not today, presence error → open as before" | card closes after a lobby check-in |
| `reachability.test.ts` › LN1 "lobby without door → true" / LN2 "lobby with a usable door → false" / LN3 "door with every side blocked → true" / LN4 "empty draft → true" | AC7, OQ-289 |
| `palette.test.ts` › PG1 "lobby → no seat group, fixtures kept" / PG2 "not a lobby → seat group first (as today)" | AC7, LAY-02 |
| `dashboard.db.test.ts` › DB1 "inLobbies counts today's seatless check-ins in open lobbies only: not a seated check-in, not a checked-out row, not yesterday's row, not a disabled lobby, not a deactivated member" | AC5, ROO-03 |
| `dashboard.db.test.ts` › DB2 "R6: another org's lobby check-ins are not counted" | R6 |
| `dashboard.db.test.ts` › DB3 "a lobby adds no seats: seats / occupied unchanged; the lobby is still a room card (lobby: true)" | AC5 capacity |
| `presence-api.test.ts` › PA1 "moveRoom → PUT /api/me/presence/room with {roomId}; failure code read" | AC3 |
| `CheckinWelcome.test.tsx` › CW1 "lobby option text '<name> (Lobby)' after the seat rooms" / CW2 "lobby selected: lobby line, no seat code" / CW3 "button calls onCheckIn with the lobby's roomId" | AC2, AC6 |
| `RequestSeatCard.test.tsx` › RS1 "lobby option label" / RS2 "lobby selected → 'Check in to lobby'" / RS3 "seat room selected → 'Choose a seat'" / RS4 "busy → disabled + aria-busy; errorCode → role=alert" | AC1, AC6 |
| `CheckinButton.test.tsx` › CB1 "move → visible 'Move here'" / CB2 "move → aria-label 'Move here: <name>'" | AC3, AC6 |
| `RoomSwitcher.test.tsx` › SW1 "lobby option text contains '(Lobby)'" / SW2 "input value for a lobby shows the suffix" | AC6 |
| `room-form.test.ts` › RF1 "formFromRoom reads lobby" / RF2 "patch sends lobby only when changed (alone and with name)" / RF3 "create body never has lobby" | AC4 |
| `RoomFormDialog.test.tsx` › RD1 "edit + canMarkLobby → switch and hint" / RD2 "canMarkLobby false → no switch" / RD3 "create mode → no switch" | AC4 |
| `RoomsView.test.tsx` › RV1 "a Manager's room list has no Edit action" (extends l.97) / RV2 "lobby card: 'Lobby' pill, no occupancy ring" | AC4, AC5 |
| `EditorWarnings.test.tsx` › EW1 "noDoorLobby → role=status with the lobby text" / EW2 "noDoorLobby false and nothing else → renders nothing" | AC7 |
| `DashboardView.test.tsx` › DV1 "'In lobbies now' tile with the number" / DV2 "0 shows '0'" | AC5 |
| `src/app/dev/lobby-entry/page.test.tsx` › DP1-DP3 "production / test → notFound and no demo chunk; development renders" | dev guard |

Domain focus: Vietnamese diacritics in room names (fixtures in CW1, RS1, SW1 and the demo use "Sảnh chính"). UTC+7
work date: DB1 uses `workDateUtc7(now)`, and its "yesterday" row is one work date earlier. Null `seatId` and
`seatCode` throughout.

## Approach
`buttonAction` rules (pure, in `src/lib/checkin-popup.ts`). Inputs: `presence`, `active`, `seatRooms` (rooms where
the member holds a seat, `{roomId, code, name}`), `lobbies` (open lobbies, `{roomId, code, name}`) and `shownCode`.
1. presence loading → `hidden`.
2. `shownSeat` = the seat room shown, `shownLobby` = the lobby shown. If presence is in error → `retry` when either is
   shown, else `hidden`.
3. No active check-in → `checkin` for `shownLobby ?? shownSeat`, else `hidden`.
4. Active check-in in the shown room (`active.roomCode === shownCode`) → `checkout`.
5. `shownLobby` (from any room), or `shownSeat` while `active.seatId === null` (in a lobby) → `move` with the target's
   `roomId` and `name`.
6. Otherwise → `checkout`, unchanged from today (seat room → seat room stays as PRE-03; "The Check out button … unchanged").

Ordered commits on the session branch (`claude/zen-newton-sm297o`, or `ticket/SIM-229.2`). Every commit passes
`pnpm typecheck` (a lib signature change lands with its call sites):

1. **`SIM-229.2: count members in lobbies on the dashboard`**: `types.ts`, `dashboard.ts`, `dashboard.db.test.ts`,
   `dashboard-api.test.ts`, `DashboardView.tsx`/test, `copy/dashboard.ts`, `RoomCard.tsx`, `copy/rooms.ts`
   (`lobbyMark`), and RV2 in `RoomsView.test.tsx`. Run `pnpm test:db src/server/dashboard/dashboard.db.test.ts`
   locally if a DB is available (CI runs it otherwise).
2. **`SIM-229.2: default lobby, lobby options and Move here rules`**: `visibility.ts`, `checkin-room.ts`,
   `shown-room.ts`, `checkin-popup.ts`, `request-card.ts` with their tests, plus the call-site updates in
   `CheckinPage.tsx` and `useCheckinFlow.ts` that typecheck needs. Behaviour is wired in commit 3.
3. **`SIM-229.2: lobby check-in on the cards, the switcher and the floating button`**: `presence-api.ts`/test,
   `useCheckinFlow.ts`, `CheckinPage.tsx`, `CheckinWelcome`, `RequestSeatCard(+Container)`, `CheckinButton`,
   `RoomSwitcher`, `copy/checkin-popup.ts`, `copy/shell.ts`, with their tests.
4. **`SIM-229.2: Lobby switch in room edit and the lobby editor`**: `room-form.ts`, `RoomFormDialog.tsx`,
   `RoomsPage.tsx`, `palette.ts`, `reachability.ts`, `LayoutEditor.tsx`, `LayoutEditorPage.tsx`, `EditorWarnings.tsx`,
   `copy/rooms.ts`, `copy/roomlayout.ts`, with their tests (RV1 included).
5. **`SIM-229.2: lobby entry-point dev demo and screenshots`**: `src/app/dev/lobby-entry/*`. Then run `pnpm dev`, and
   use Playwright on `http://127.0.0.1:<port>/dev/lobby-entry`, clicking each panel button, at 390×844 and 1280×800:
   `request-card-lobby-{390,desktop}.png`, `welcome-lobby-{390,desktop}.png` (the select open is not capturable in
   headless Chromium, so capture with the lobby selected), `buttons-{390,desktop}.png` (Check in in a lobby, Move
   here, Check out), `switcher-lobby-{390,desktop}.png` (the open listbox), `room-edit-lobby-{390,desktop}.png`
   (after Save, the `room_has_seats` message showing), `editor-lobby-no-door-desktop.png`, and
   `dashboard-{390,desktop}.png`. Commit them under `work/tickets/SIM-229.2/screenshots/` and link them in the PR body
   with `?raw=true` blob URLs. If Playwright cannot run, the PR says why.

Rules:
- **R1:** the new logic is in `src/lib/**` (lib → lib only). UI files import lib through `@/`. The server change stays
  in `src/server/dashboard/dashboard.ts` (`import "server-only"` kept; server → server for `presence/sql`). The route
  file is unchanged. The dev page imports only ui and lib. Run `pnpm check:layers`.
- **R6:** the count goes through `orgQuery` with `org_id = $1` on every joined table, and DB2 proves the scoping. The
  Lobby switch is a UI convenience; the server already refuses a Manager (422 `not_allowed`, SIM-228).
- **R7:** no route or status change. `moveRoom` is a PUT (idempotent server side, "Moving to the room of the active
  check-in returns 200 and writes nothing"), so an `apiFetch` re-send is safe.
- **R2:** no schema change.
- **R4:** no secondary "Look for a seat instead" button, no live-region "Moved to …", no "lobby" filter keyword in the
  switcher, no unmark confirm modal, no "Lobbies have no seats" palette note, no dashboard sub-label (see Specialist
  input). Anything found outside the list goes to follow-ups in impl-log.
- **D36:** every product string lives in `src/ui/copy/*`. The dev demo's own panel labels use `{"…"}` expressions,
  as the existing dev demos do.
- **CSV untouched:** `src/server/export/**` and `ExportCard.tsx` are not edited (OQ-288).
- **R5:** the checks in AC8, with the tests above.

## Specialist input used
Adopted:
- frontend-developer: the `defaultLobby` helper, `firstRoom` fallback, `buttonAction` `move` kind and rules,
  `PresenceApi.moveRoom`, the `lobby` field in `RoomForm`/`toPatchBody` (changed-only), the `lobby` prop for
  `LayoutEditor` from `LayoutEditorPage`, the palette filter, the lobby door warning in `EditorWarnings`, `inLobbies`
  in `DashboardTotals` computed in `TOTALS_SQL` with a DB test, the not-in-CSV rule, and the dev demo with Playwright.
  Its risk note on `autoOpen`/`wantsSkip` is handled: the welcome-card rules stay for seated members, and the request
  card closes on `checkedInToday`.
- ux-architect: the "(Lobby)" text suffix everywhere (no pill in the selects or the switcher); a seated member's
  default stays the seat room; `aria-busy`/disabled and a `role="alert"` on the request card; the Move button's
  accessible name "Move here: <room>" (it starts with the visible text, so label-in-name holds); the Admin-only
  switch rendered only for Admins (not a disabled control); the editor notice in `role="status"`, never blocking;
  the dashboard "In lobbies now" tile next to the capacity tiles, showing "0" not a dash, no names.

Rejected (R4 or spec):
- ux "Look for a seat instead" secondary button: the spec names one button that switches by selection (l.1839-1840),
  and the seat path stays reachable by picking a seat room in the dropdown. This is Q1.
- ux lobby intro text on the request card: the spec keeps the card's line (l.1834). Not added.
- ux "Moved to <room>" live region, and the `filterRooms` "lobby" keyword: neither is in the spec. Follow-up
  candidates.
- ux "revert the box and return focus" on `room_has_seats`: the dialog's existing error path is kept (the message is
  already mapped). The unmark warning is a hint sentence, not a modal (ux default Q3).
- ux "Lobbies have no seats" note and dashboard sub-label: not in the spec.
- frontend: leaving lobbies out of the rooms tile and room cards, and ux "lobbies get no room card": the spec only
  says "left out of seat capacity and occupancy (no occupancy ring)". This is Q2.
- frontend: a `noDoorLobby` field inside `draftWarnings` would change the golden snapshot strings. A separate
  `lobbyNoDoor` function is used instead.
- frontend `kind` per request-card row: `RoomDto.lobby` already carries it.

## Assumptions
- A1: A seatless member who has checked in today (active, or checked out since) skips the request card and opens the
  room view. PRE-02 (l.1817-1819) says a member who checked in today opens straight to the room view. D109's "on
  every arrival" was written when a seatless member could not check in at all. Without this, the card would hide an
  active lobby check-in, and would reappear after a check-out. This is Q3.
- A2: For a seatless member, `first` waits for the room list (it needs the default lobby). Until then the view shows
  its loading state, as it does today while presence loads.
- A3: Only Admins open the room edit dialog (`RoomsPage.tsx:43`, `RoomsView` hides Edit unless `canManage`). The
  explicit `canMarkLobby` prop makes "Manager does not see the switch" testable and safe if the dialog is reused.
- A4: `RoomCard` is shared by the Dashboard and the Rooms page, so the lobby pill and the missing ring show on both.
  That is consistent: a lobby has no seats anywhere.
- A5: "Move here" replaces "Check out" while it applies. To check out, the member goes to the active room. The spec
  says the button "reads Move here" there.
- A6: The composer's inline Check in (`CheckinPage.tsx:891-898`, `kind === "checkin"`) now also shows in a lobby.
  This follows from rule 3 and matches "Check in button in every open lobby".
- Hotspots: no other open ticket (IN_PROGRESS/REVIEW/DONE) touches these files. SIM-225 (DONE) is the My Portal
  Profile tab. `CheckinPage.tsx` and `useCheckinFlow.ts` were edited by SIM-229.1/229.3, which are merged.
- Size: about 1,050-1,150 changed lines (lib ~110 + tests ~230, server ~15 + DB tests ~70, UI ~230 + tests ~200,
  copy ~20, dev demo ~250). That is under the ~1,200 split threshold, so no split.

## Blocking questions
None. Non-blocking questions for the plan-approval gate, each with the default this plan implements:
- Q1: Add a secondary "Look for a seat instead" button on the request card when a lobby is selected? **Default: no**
  (the spec names one button; picking a seat room in the dropdown gives "Choose a seat").
- Q2: Dashboard rooms tile and room cards for lobbies? **Default: the rooms tile still counts lobbies (they are
  rooms), and a lobby keeps its room card with a "Lobby" label in place of the seat summary and no occupancy ring.**
  Alternative: leave lobbies out of the rooms tile and the card grid.
- Q3: Should a seatless member who has checked in today skip the request card and open the room view (A1)?
  **Default: yes.**

## Split proposal
None. The estimated diff (about 1,100 lines) is under the ~1,200 line threshold.
