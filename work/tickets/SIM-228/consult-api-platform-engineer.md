# Consult — api-platform-engineer (2026-12-17)

SIM-228 API contract consult (read-only; I read the ticket, spec PRE-16, SIM-226/227 reviews, presence.ts, rooms.ts and the /api/me/presence and /api/rooms/[id] routes).

## Findings
- Existing surface: `PUT /api/me/presence` (body `{roomId}`, `checkIn`), `PATCH /api/me/presence` (body `{seatId}`, `moveSeat`), `DELETE` (checkOut), `PATCH /api/rooms/[id]` (`updateRoom`, with `musicLounge` as the template: `flagChanged`, separate audit `room.music_lounge`, post-commit memory sync). `already_checked_in` is already a 409 with `{error:{code, room}}`.
- `checkIn()` resolves the room by code/id and takes the lowest seat. `decideCheckIn` already returns "same" (idempotent 200, no write), `refuse_other_room` and `refuse_no_seat`. Lobby support is a branch on `rooms.lobby`. It needs no new route.
- `moveSeat` refuses `active.seat_id === null` with `not_checked_in`. That is wrong for a lobby member and is the SIM-227 follow-up.
- `deleteRoom` already calls `endPresenceForRoom(..., "room_deleted")` in the transaction. But `impactOf` counts seats only, so a lobby (0 seats) passes `canDeleteDirectly` and silently ends check-ins.
- `writeCheckIn` writes only `seat_id`. It must also write `room_id` for every row. SIM-226 security review: lobby writers must always set and validate `room_id`.
- `PATCH /api/rooms/[id]` currently returns 422 `not_allowed` for any non-Admin on the whole PATCH (line 16), so the Manager rule for `lobby` is already met.

## Recommendations
1. **New route: `PUT /api/me/presence/room`** (body `{roomId}`, returns `{presence}`) for Move room. Do not overload `PATCH /api/me/presence`, whose `{seatId}` contract and `validateMove` stay untouched (additive only). The API is non-versioned, so the change must be purely additive. Add `validateMoveRoom` to `src/lib/validate/presence.ts` and `moveRoom()` to `presence.ts`.
2. **Check-in: no new route.** Extend `checkIn()` so a lobby target skips `lowestSeat`, writes `seat_id` null and sets `room_id`. Add a lobby branch to `decideCheckIn` (pure, unit-tested). Keep the `already_checked_in` body with `room`. A seat room to a seat room stays 409 here.
3. **`lobby` on room PATCH**: add `lobby?: boolean` to `validateRoomPatch` and `RoomDto`. Copy the `musicLounge` pattern: `flagChanged` only, audit `room.lobby {from,to}` (not folded into `room.update`). Take the room `for update` (`lockRoom`) first, then check seats.
   - Marking with seats gives 409 `room_has_seats`.
   - Unmarking calls `endPresenceForRoom(..., "lobby_unmarked")` in the same transaction.
   - Mark and unmark to the current value are no-ops with no audit.
4. **`moveRoom` lock order**: member `for no key update`, then target and source rooms `for share` in id order (rooms.ts note), then `loadActive`. Order of refusals: 404 (other org or unknown room), 409 `not_checked_in`, same room returns 200 with no write, 422 `room_disabled` (target), then if the target is a seat room: source seat room gives 409 `already_checked_in` with `room`, otherwise `lowestSeat` or 422 `no_seat_in_room`; if the target is a lobby: `lobby_no_space`. Then update `room_id`, `seat_id` only, and keep `checked_in_at`/`source`. No ledger call.
   - Pick the `already_checked_in` vs `no_seat_in_room` precedence by moving the seat-room-to-seat-room test first, and test it.
5. **Lobby-seat writes**: one shared guard `assertNotLobby(c, scope, roomId)` that runs after `lockRoom` (for update) in layout save, SEA-01 create, ROO-04 import (confirm and dry-run flag) and LAY-08 output. It throws 422 `lobby_no_seats`. This closes the race with marking, because both sides hold the room lock. Also guard `createRoom` with a seeded layout, `from-plan`, and any seat clone path.
6. **Status codes**: all refusals are 409/422/404 domain codes from inside the transaction, so none is a 401/403 (R7). `not_allowed` for the D86 super-admin (no member row) must come from `lockOwnMember`'s `no_linked_member`-style check mapped to 422 `not_allowed`; check the super-admin case before any write. `Refusal` needs new codes `lobby_no_space`, `room_has_seats`, `lobby_no_seats`, `not_allowed`.
7. **Idempotency (apiFetch re-send)**: member row lock serialises the retry. A second check-in (same room) and a second move (to the current room) return 200 with no audit, no signal, no points. A retry of a first move that committed is the same "current room" case. Unmark re-send: flag already false, no-op.
8. **Audit**: `presence.move_room` with meta `{from: roomCode, to: roomCode, fromSeat, toSeat}`. Lobby check-in reuses `presence.check_in` with `seat: null`. `room.lobby` as above. Add the labels to `src/ui/copy/audit.ts`. System ends use the existing `system` checkout audit.
9. **SSE**: after a move, `notifyRoom(..., "presence")` for both the old and new room; also signal the position store so the member's position is cleared (PRE-09). On unmark, delete or disable, signal every affected room (`endPresenceForRoom` already does). Notify after the writes, inside the transaction, as today.
10. **Delete impact**: add `activeCheckIns` (count of active rows via `activeWhere`, the same count used in disable impact) to `DeleteImpact` and the `delete-impact` route (additive field). Ming's spec says deleting a lobby ends check-ins without force, so keep `canDeleteDirectly` seat-based but surface the count for the UI warning. Do not make it a 409.
11. **Provider**: in `applyProviderCheckIn`, a seatless member with no seat in the named room goes to the first open lobby by room code (`order by code`), otherwise `skip_no_seat`. Write `room_id` on insert. This touches no `config.ts`, so it is not a High path.
12. **Spawn tile**: a pure function in `src/lib/` (nearest `door` entry, else the first free walkable tile ordered by a hash of member id). Return `lobby_no_space` when none. Compute it inside the transaction against the committed layout.
13. **Contract-wise**: the new `lobby` field and `activeCheckIns` are additive. `MyPresenceDto.seatId`/`seatCode` become nullable. This was already done in SIM-227, so confirm the client types tolerate it (SIM-229.1).

## Risks
- Race between marking a room as a lobby and seat creation: close with the shared `lockRoom` for update on both sides.
- `writeCheckIn` reopen path (D81) must reset `room_id`, `seat_id` and `status_key` together, or a reopened row keeps a stale room (the SIM-226 seat-room check would reject it with 23503).
- Two-room lock order, easy to get wrong in `moveRoom` and cause deadlocks. Add a DB test with concurrent moves.
- `endWhere` closes rows that are not currently active (SIM-227 note). Recheck it for the unmark and delete paths so stale rows do not end with the wrong reason.
- `presence_seat_room_fkey` has no cascade: harmless now.
- Disabled lobby: the disable path ends check-ins, so no active-rule change is needed.

## Open questions
1. Should the unmark and disable reasons be distinct audit reasons (`lobby_unmarked`, `room_disabled`)? I assume yes.
2. A move to a lobby when the member has a seat in it is impossible (lobbies have no seats), so no ambiguity. But a move from lobby to a seat room where the member also has an open row reopened today: assume the same row, no `todayRow` logic.
3. Should a lobby check-in on a day where the member already checked out reopen the row (D81, no new points)? I assume yes, as in `decideCheckIn`.
4. Should `delete-impact` count check-ins at all, given Ming's spec says delete ends them silently? I recommend a count for the UI only.
