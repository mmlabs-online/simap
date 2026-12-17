## Attempt 1 — 2026-12-17

Slice 1 only (Ming approved the split): lobby flag, seat guards, unmark ends check-ins, lobby check-in, spawn tile.
Move room, provider fallback and kiosk spawn fallback belong to SIM-228.2.

### Files touched
| File | Required because |
|---|---|
| `src/lib/presence/spawn.ts` (+ test) | pure spawn tile pick (OQ-289) |
| `src/lib/presence/rules.ts` (+ test) | `decideLobbyCheckIn` |
| `src/lib/validate/room.ts` (+ test) | PATCH `lobby` |
| `src/lib/rooms/types.ts` | `RoomDto.lobby` |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts`, `src/ui/copy/audit.ts` | 3 new codes, `room.lobby` label |
| `src/server/rooms/rooms.ts` | flag in `updateRoom`: `room_has_seats`, unmark ends check-ins, `room.lobby` audit; DTO |
| `src/server/presence/end.ts` | `lobby_unmarked` reason |
| `src/server/seats/seats.ts` | `lobby_no_seats` in `addSeats` |
| `src/server/layout/save.ts` | `lobby_no_seats` in layout save |
| `src/server/presence/spawn.ts` | `lobbySpawn` (server) |
| `src/server/presence/presence.ts` | lobby branch in `checkIn`, `writeCheckIn` room/seat, `finishCheckIn` shared tail, `lockOwnMember` optional missing |
| `src/app/api/me/presence/route.ts` (+ test) | pass `ctx.access` |
| `src/server/rooms/rooms.test.ts`, `src/server/seats/seats.test.ts` | mock SQL prefixes now include the `lobby` column |
| RoomDto fixtures (`lobby: false`): `src/lib/room-switcher.test.ts`, `src/ui/RoomSwitcher.test.tsx`, `src/ui/dashboard/DashboardView.test.tsx`, `src/ui/dashboard/SeatUsageView.test.tsx`, `src/ui/devices/PlaceDeviceDialog.test.tsx`, `src/ui/rooms/RoomFormDialog.test.tsx`, `src/ui/rooms/RoomsView.test.tsx`, `src/ui/rooms/room-form.test.ts`, `src/ui/seats/SeatsView.test.tsx`, `src/ui/seats/seat-view.test.ts` | `RoomDto.lobby` is required (typecheck) |

### Tests added / changed
- `src/lib/presence/spawn.test.ts` (5), `rules.test.ts` decideLobbyCheckIn (4), `room.test.ts` lobby (1)
- `src/server/rooms/lobby-flag.db.test.ts` F1-F8; `src/server/presence/lobby-checkin.db.test.ts` C1-C11
- F8 asserts a created room is `lobby = false` (createRoom); import and from-plan share that column default and get no code change.

### Checks (actual output summary)
- typecheck + check:layers: exit 0, "check-layers: 2518 files, no violations"
- format:check: "All matched files use the correct format."
- test: exit 0 (previously 33 mock-prefix failures, fixed in the two test files above)
- build: exit 0
- test:db: 93 files, 1487 tests passed

### Out-of-plan files
`src/server/rooms/rooms.test.ts` and `src/server/seats/seats.test.ts`: the plan said the prefix-matching mocks would
keep matching, but `as disabled, lobby from rooms` and `music_lounge, lobby from rooms` change the SQL prefix, so the
prefix strings were updated (no behaviour change).

### Follow-ups (noticed, not done)
- In `checkIn`, the room is now read before `loadActive`; refusals for the seat path keep their codes. A super-admin or
  no-member sub on a missing room is 404 (was `no_linked_member`).
- `DeleteImpact` active check-ins (rejected in plan) possible for SIM-229.2.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +1000 / -75 lines including about 450 test lines.
