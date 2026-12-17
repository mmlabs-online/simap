# Consult — frontend-developer (SIM-229.2)

SIM-229.2 consult (frontend, read-only)

## Findings (current UI)

**Check-in page** (`src/ui/checkin/`)
- `CheckinPage.tsx`: `offered = offeredRooms(rooms.rooms)` (disabled rooms removed), and `lobbies` is already derived from it (l.144). `RoomDto.lobby` is available. The Request-a-seat card is chosen at l.720 by `requestCardOpen` and gets `requestCardRooms(offered)`. The welcome card shows when `flow.popup.open`.
- Welcome card: `CheckinWelcome.tsx` takes `seatRooms: PopupSeatRoom[]`. It shows one select by room name and the line `copy.waiting(name, seatCode)`. Its data comes from `useCheckinFlow.ts` (`popupRooms`, `lib/checkin-popup.ts`), which only lists rooms where the member holds a seat. `autoOpen` and `wantsSkip` also depend on `seatCount === 0`.
- Request-a-seat card: `RequestSeatCard.tsx` (select over `{code, name}`, a single button, "Choose a seat" via `onChoose(code)`). `RequestSeatCardContainer.tsx` holds the selection state. `lib/request-card.ts` has `requestCardRooms` (open rooms sorted by code), `requestCardDefault` and `requestCardOpen`.
- Floating button: `CheckinButton.tsx` renders from `ButtonAction = hidden | retry | checkout | checkin`. `buttonAction()` in `lib/checkin-popup.ts` returns `hidden` when `seatCount === 0` and returns `checkout` for any active check-in. It offers a check-in only in a room where the member has a seat. So there is no Check in button in a lobby, and no "Move here" yet.
- `PresenceApi` (`presence-api.ts`) has only `checkIn` (PUT /api/me/presence) and `checkOut`. There is no move-room call yet (`PUT /api/me/presence/room {roomId}` exists on the server).
- `lib/checkin-room.ts`: `firstRoom()` returns `noSeat` when there are no seat rooms. `CheckinInputs` has no lobby input.
- Room switcher: `src/ui/RoomSwitcher.tsx`, option text is `shellCopy.roomSwitcher.option(code, name)` (`src/ui/copy/shell.ts`). The options are `RoomDto`, so `r.lobby` can be read directly.
- Room edit dialog: `src/ui/rooms/RoomFormDialog.tsx` (l.130-139) shows the Music lounge checkbox in edit mode only. It has no tier check, because the dialog has no tier prop and the page decides who opens it. `room-form.ts`: `RoomForm` has `musicLounge` and the patch sends `musicLounge` only if it changed. There is no `lobby` field. `validateRoomPatch` already accepts `lobby`. `copy/api.ts` already maps `room_has_seats`.
- Layout editor: `LayoutEditor.tsx` has props `roomId` and `roomCode` but no lobby flag. The Palette gets `groups` (seat sets plus fixtures), built from `seatSets` and `palette` (`catalogPalette`/`seatSetPalette` in `lib/layout-editor/palette.ts`). `draftWarnings()` in `lib/layout-editor/reachability.ts` returns early when there are no seats, so a lobby with no door never warns. The copy is `roomlayout.ts` l.206: "This room has seats but no usable door…". `EditorWarnings` renders `noDoor`. `LayoutEditorPage.tsx` has `resolution.room`, so the lobby flag is readable there.
- Dashboard: `DashboardView.tsx` shows tiles `rooms/seats/occupied/rate/devices*` from `DashboardDto.totals` (`lib/dashboard/types.ts`). It is filled by `server/dashboard/dashboard.ts` (`TOTALS_SQL`, `COUNTED_ROOM_SQL` = enabled rooms). Seats and occupied are already 0 for lobbies because lobbies have no seats. But the `rooms` tile and the RoomCard grid still count and list lobbies, and the RoomCard may show an occupancy ring. No lobby count exists anywhere.

## Does "In lobbies now" need a server change?
Yes, a small one. Add `inLobbies: number` to `DashboardTotals` (or a sibling field) and compute it in `TOTALS_SQL`. It counts the active presence rows (today's work date, not checked out) joined to enabled rooms with `lobby`, one per member, all scoped by `org_id = $1` (R6). Copy the exact presence/work-date predicate from `server/presence/sql.ts` or `presence.ts`. It does not go into the CSV export (OQ-288). This is the only server change. Adding the field is expand-only and needs no migration. The existing `dashboard.db.test.ts` needs new cases. A deactivated member's check-in ends on deactivation, and a disabled lobby is excluded.

## Recommendations
1. **Pure logic first (`lib/`, Vitest)**
   - `checkin-room.ts`: add `lobbyRoomCodes` (the open lobbies' codes, sorted) to `CheckinInputs`. With no seat rooms and a non-empty list, `firstRoom` returns the default lobby (first by code). It returns `noSeat` only when there is no lobby either. Update the callers (`CheckinPage` l.158 passes it; `firstRoomInputs` stays).
   - New `defaultLobby(rooms)` helper (first open lobby by code), used by both cards, `firstRoom` and the provider path.
   - `request-card.ts`: `requestCardOpen` is unchanged (still seatless members). `requestCardRooms` keeps its order but exposes `lobby`. `requestCardDefault` prefers `?room=`, otherwise the default lobby per the spec. Keep seat-room order unchanged for seatless members and add a `kind` per row.
   - `buttonAction`: add `lobbyCodes`, `activeRoomCode`, `activeIsLobby`. Return `checkin` in a shown open lobby for any member, including seatless ones (do not hide on `seatCount === 0`). Return `{kind:"move", roomId}` ("Move here") when the member is checked in elsewhere and the shown room is either a lobby or a room where they hold a seat. Return `checkout` only when the shown room is the active room (or when no move applies). A seat room with no seat while checked in somewhere stays checkout/hidden as now.
   - `popupRooms`: add lobbies after the seat rooms (`lobbies: PopupLobbyRoom[]`, no seat code).
2. **Components**
   - `CheckinWelcome`: add the options `<name> (Lobby)` after the seat rooms. For a lobby selection, replace the "waiting for your seat" line with a lobby line and keep the "Check in" button. Add `PresenceApi.moveRoom(roomId)` and a `"move"` branch in `useCheckinFlow.press`. Map the errors (`room_disabled`, `lobby_no_space`, `no_seat_in_room`, `not_checked_in`) through `apiErrorMessage`, which may need new strings in `copy/api.ts`.
   - `RequestSeatCard`: options use `copy.lobbyOption(name)`. When a lobby is selected, the button is "Check in to lobby" (icon `login`, calls a new `onCheckInLobby(roomId)`) and the card's check-in goes through `presenceApi.checkIn`. A non-lobby selection keeps "Choose a seat". Show errors with `role="alert"` as in the welcome card.
   - `CheckinButton`: label by kind: `checkIn`, `moveHere`, `checkOut`, `retry`.
   - `RoomSwitcher` options: `copy.option` plus a visible text "Lobby" (a badge or "(Lobby)" suffix; text, not colour alone, and it is part of the option's accessible name).
   - `RoomFormDialog`: add `lobby` to `RoomForm` and `toPatchBody` (changed-only, as `musicLounge`). Show the switch only for Admin, with the hint and a `room_has_seats` message (already mapped). Take the tier from `useSession()` or a prop (D86 grant counts as Admin through the session tier). The Manager must not see it. Test with `renderToString`, like `RoomFormDialog.test.tsx`.
   - `LayoutEditor`: add a prop `lobby: boolean`, pass it from `LayoutEditorPage`. For a lobby, drop the seat group from `groups` (filter in the palette builder, unit-test it). Make `draftWarnings(draft, specs, {lobby})` warn when a lobby has no door tile (a new `noDoorLobby` copy: "This lobby has no door. Members arrive on a free tile instead."). Never block a save. Keep the seat check for normal rooms.
   - Dashboard: a new `StatTile` "In lobbies now" (icon `groups`), plus a clarifying line. Exclude lobbies from `data.rooms` in the capacity cards (or give the lobby cards no ring). Check what `RoomCard` and the `rooms` tile do with `lobby`. Default: the rooms tile counts only seat rooms and the lobby tile is separate. `ExportCard`/CSV are untouched.
3. **Copy**: a new `src/ui/copy/lobby.ts` (or extend `checkin-popup.ts`, `rooms.ts`, `shell.ts`, `dashboard.ts`, `roomlayout.ts`). Tests for the strings go in the matching `*.test.tsx`.
4. **A11y at 390 px**: selects are already full-width (`max-w-xs`). The floating button must not cover the map controls on a lobby. The dialog switch is a labelled native checkbox. Lobby text appears in the option itself. Check that the Admin hint wraps.
5. **Tests**: Vitest for `firstRoom`, `buttonAction` (every branch), `popupRooms`, `requestCardRooms/Default`, `toPatchBody` lobby, `draftWarnings` lobby, palette filter, the cards' markup (`renderToString`), and the Manager not seeing the switch. `pnpm test:db` for `getDashboard`'s lobby count (org scoping, disabled, checked out). Run typecheck, `check:layers`, format and tests.
6. **Screenshots (CLAUDE.md UI rule)**: a dev demo page already exists, `src/app/dev/roommap-lobby/` (SIM-229.1). Add `/dev/checkin-lobby` (welcome card, request card, switcher open, room edit dialog, dashboard tile) with fixtures and no sign-in. Capture with Playwright at 1280 px and 390 px into `work/tickets/SIM-229.2/screenshots/` and link them with `?raw=true`.

## Risks
- `buttonAction` and the `seatCount === 0` skip in `useCheckinFlow` are used in several places. The seatless flow now also reaches the welcome card/button, so `autoOpen`/`wantsSkip` need care to avoid popping a card for a member who already checked in to a lobby.
- The `already_checked_in` outcome closes the card (`checkInOutcome`). For a move it should not be used, so keep move errors separate.
- The dashboard needs a server change (above), though the scope text lists only UI. Changing `DashboardDto` also touches `DashboardView.test.tsx` fixtures.
- Whether `RoomCard` shows an occupancy ring for a lobby (spec: none) was not verified, so check it.
- The `lobby_no_space` and `no_seat_in_room` messages must exist in `copy/api.ts`. I only confirmed `room_has_seats`.

## Open questions (defaults)
1. Does the rooms tile count lobbies? Default: no, only seat rooms; lobbies shown separately.
2. Where does "Move here" sit? Default: the same floating button, label swapped.
3. Request card default room for a seatless member with `?room=` set to a seat room? Default: `?room=` wins if offered, else the default lobby.
4. Layout editor with no lobby door: inline warning in `EditorWarnings`, same style as `noDoor`. Default yes.
5. "In lobbies now" scope: a head count of active check-ins (one per member) in enabled lobbies. Default yes.
