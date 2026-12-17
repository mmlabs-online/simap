# Consult — ux-architect (SIM-229.2)

**SIM-229.2 UI consult (read-only)**

**Findings**
- The welcome card (`src/ui/checkin/CheckinWelcome.tsx`) is a native `<select>` with an sr-only label ("Room to check in to"). Options show the room name only. Its line, `copy.waiting(room, seat)`, always names a seat.
- The request-a-seat card (`RequestSeatCard.tsx`) is also a native `<select>`. Its button is hard-wired to `copy.choose` ("Choose a seat") and calls `onChoose(code)`.
- `CheckinButton.tsx` knows three actions (checkout, retry, check-in). Its action type `ButtonAction` comes from `@/lib/checkin-popup`. There is no "Move here" action yet.
- `RoomSwitcher.tsx` is a combobox with a listbox. Each option's text comes from `shellCopy.roomSwitcher.option(code, name)`. A lobby label only needs a new optional argument. `RoomDto` needs an `isLobby` field, which I assume SIM-229.1 or its API supplies.
- `RoomFormDialog.tsx` already has the music-lounge pattern: `DialogCheckbox`, a hint line and `{room && …}` for edit mode only. The Lobby switch should reuse it. The Admin-only gate is whatever the lounge mark uses.
- `src/ui/copy/checkin-popup.ts` holds the welcome and button copy. The `api.ts` copy file has no `room_has_seats`, `lobby_no_seats`, `lobby_no_space` or `no_seat_in_room` messages. I grepped `src/ui/copy/*` for these codes and found no matches. I did not open the layout editor or the dashboard files, so I point to no specific lines there.

**Recommendations**

(a) Seatless member, first check-in.
- Seatless members see the request card. Keep the dropdown and the quest tag "get a seat".
- Preselect the default lobby (`?room=` wins, per spec).
- Option label is `Name (Lobby)`.
- When a lobby is selected:
  - Swap the intro to "Check in to this lobby now. No seat needed. You can still request a seat any time."
  - The button reads **"Check in to lobby"** with icon `login`.
  - Keep a small secondary text button, "Look for a seat instead", that calls the old `onChoose` path. Otherwise a lobby default would hide the seat request path.
- On click:
  - Check in, then open the lobby room view (the walk-in plays).
  - Set `aria-busy` and disable the button while busy.
  - Show errors in `role="alert"` above the button, like the welcome card. This needs `busy` and `errorCode` props on `RequestSeatCard`.
- With no lobby open, nothing changes ("Choose a seat").

(b) Seated member on the welcome card.
- Add `isLobby` to `PopupSeatRoom`, or build a merged option list: seat rooms first, then lobbies, each `Name (Lobby)`.
- Use `<optgroup>`? I'd skip it. The text suffix is enough and works with the native select.
- The line for a lobby: "Check in to <name> (Lobby). No seat needed. Your desk stays yours."
- Keep "Check in & enter room" as the button.
- The seat-room default stays `firstRoom`. Do not default to a lobby for a seated member.
- A room that is both a seat room and a lobby cannot exist (`room_has_seats`), so no dedupe is needed.

(c) Button states.
- Extend `ButtonAction` with `{kind: "move"}`. The label is **"Move here"**, with `button.move` in the copy file.
- Visibility rules:
  - A lobby: show for every tier. It reads "Check in" when not checked in, "Move here" when checked in elsewhere, and "Check out" when checked in to it.
  - A seat room where the member has a seat while checked in to a lobby: "Move here".
  - A seat room to another seat room: no button, since the spec still returns `already_checked_in`.
  - A room with no seat for the member: no button.
- Give the button an accessible name that carries the destination: `aria-label="Move here: <room name>"`. Plain "Move here" is ambiguous for a screen reader.
- After a move, announce through an existing polite live region: "Moved to <room>."
- Map `409 not_checked_in` to "Check in first, then move here." and `lobby_no_space` to "This lobby is full right now. Try again soon." Add both to `api.ts` copy.
- Switcher: a `(Lobby)` suffix, for example `L-01 Atrium (Lobby)`.
  - The suffix is text, so colour is never the only cue.
  - If a pill is wanted, it must carry the same text.
  - The combobox input value, `aria-current` and the filter should all use the suffixed label.
  - `filterRooms` must still match "lobby" in the query. Add a test.

(d) Admin Lobby switch.
- Put a `DialogCheckbox` labelled "Lobby" in `RoomFormDialog`, edit mode only, under the lounge mark.
- Hint: "Anyone in the org can check in here without a seat. A lobby cannot have seats."
- Render it only for Admin. A Manager sees nothing, not a disabled control.
- Refusal `room_has_seats`: inline `role="alert"` in the dialog, with the box reverted. Text: "This room has seats. Remove or move its seats first, then mark it as a lobby."
- Unmarking: add a confirm line in the hint, or a confirm step if the room has anyone checked in: "Unmarking ends everyone's check-in here."
- The dialog stays open on refusal and focus returns to the checkbox.

(e) Editor no-door warning.
- Show a non-blocking inline notice near the editor toolbar with `role="status"`: "This lobby has no door. Members will appear on a free tile instead."
- The notice has a text label and a warning icon, and Save stays enabled.
- Add a seat-sets note in place of the hidden palette group: "Lobbies have no seats."
- Do not use `alert`, to avoid announcing on every edit.

(f) Dashboard.
- Place "In lobbies now" as a stat tile next to the capacity/occupancy tiles, not inside the capacity gauge. A single number needs no unit.
- Wording: "In lobbies now: 12". The sub-label is "Members checked in to open lobbies".
- When it is 0 show "0", not a dash. The tile is excluded from the CSV and carries no name list.
- Lobbies get no room card or occupancy ring.

**a11y and 390 px**
- Both cards are already single-column, with a `max-w-xs` select, so they fit at 390 px.
- The new secondary button and the longer option text must wrap, not truncate. Set `min-w-0` and `whitespace-normal`. A native select clips long names, so keep the "(Lobby)" suffix at the end where truncation is least harmful.
- Keep the 44 px control height (`min-h-control`).
- Switcher options need the full label in the `option` role text.
- Keyboard: Tab order is select, then the primary button, then the secondary button. Enter and Space activate the buttons. Move focus to the room view heading on arrival, per the existing cards.
- Add tests for these:
  - a lobby option label in both cards
  - the button label per state
  - Admin and Manager visibility of the switch
  - the dashboard excludes lobbies

**Risks**
- `ButtonAction` and `checkin-room.ts` live in `lib`. The kind-by-room rules must stay pure and unit-tested, or the UI will diverge from the server.
- A seated member who defaults into a lobby can lose their seat room by mistake. The spec keeps the seat room as default, so keep it.
- Lobby state in the switcher depends on SIM-229.1 data (`isLobby`). Confirm the field name before coding.
- Many error codes are missing from `api.ts`. An unmapped code would show a raw or generic message.

**Open questions (defaults)**
1. Secondary "Look for a seat instead" on the request card? Default: yes.
2. Lobby label as a suffix or a pill? Default: the suffix `(Lobby)` everywhere, no pill.
3. Confirm step when unmarking a lobby that has people in it? Default: hint text only, no extra modal.
4. Should the no-door notice also appear in the room view for Admins? Default: editor only.
5. Dashboard tile placement? Default: next to capacity, same row.

Files read: `/home/user/simap/src/ui/checkin/CheckinWelcome.tsx`, `/home/user/simap/src/ui/checkin/RequestSeatCard.tsx`, `/home/user/simap/src/ui/checkin/CheckinButton.tsx`, `/home/user/simap/src/ui/RoomSwitcher.tsx`, `/home/user/simap/src/ui/rooms/RoomFormDialog.tsx`, `/home/user/simap/src/ui/copy/checkin-popup.ts`, spec lines 1796-1845 and 2481-2549.
