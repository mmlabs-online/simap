# Consult — database-optimizer (2026-12-17)

**Findings**
- `writeCheckIn` (presence.ts:168-201) only handles reopen (sets room_id, seat_id, source, checked_in_at, clears checkout) and insert. It cannot be reused for a move, because it overwrites source and checked_in_at. Write a separate `update presence set room_id=$, seat_id=$, updated_at=now() where org_id=$1 and id=$2`.
- Trigger (lobby_expand.sql:36): it fires only when seat_id changes AND room_id is unchanged. A move sets both, so the trigger does not override.
  - A seat room to lobby move sets seat_id=null. The trigger returns at line 29, which is fine.
  - Lobby to seat room sets both fields, so the trigger is skipped. The composite FK (lines 53-54) then checks that the seat belongs to the room.
  - Never set only seat_id.
- Lock order: `checkIn` already locks the member with `lockOwnMember(c, scope, sub, true, true)` (line 215) and then the room `for share`. `applyProviderCheckIn` takes `for no key update` on members (line 363).
  - `moveRoom` should lock the member first, then take the current and target rooms in one statement: `select ... from rooms where org_id=$1 and id = any($2) order by id for share`. Take the seat after that, with `lowestSeat`'s `for share`.
  - The current room comes from `loadActive`, which runs after the member lock. It is stable because the member lock serializes that member's own writes.
  - `rooms.ts:156` and `save.ts:74` take `for update` on the room, so those already conflict with the share locks.
- decideLobbyCheckIn (rules.ts:25) is built for check-in. Add a pure `decideMoveRoom` in `src/lib/presence/rules.ts` and unit-test the refusal order. Suggested order: no active (409 not_checked_in), then 404 or 422 room_disabled, then same room (200, no write), then seat room to seat room (409 already_checked_in), then lobby target needing a spawn (409 lobby_no_space), then seat room target needing a seat (422 no_seat_in_room).
- `lobby_no_space` must come only from `lobbySpawn` returning null (spawn.ts:14-27, the OQ-289 no-door/no-walkable-tile case). Add no headcount query (OQ-282).
- Unlike `checkIn`, `lobbySpawn` takes a `sub` and reads the layout through `readLayoutRows`. Call it after the room locks.
- Points: `grantAuto` is called only when `reopenId === null` (presence.ts:312-320). `moveRoom` must not call it. The ledger is also idempotent per `(source, ref=today)`, so even an accidental call would not duplicate.
- Provider: `applyProviderCheckIn` looks up the room by `item.roomCode` (line 369), then `lowestSeat` gives `skip_no_seat` (line 49 of rules.ts). The room disabled/unknown refusals stay as they are.
  - If the named room is a lobby (needs `lobby` added to the select at line 372), insert with seatId null and run the spawn check. With no spawn, return `skip_no_seat` or a new outcome. Decide which.
  - For a seatless member, the fallback query is `select id, code from rooms where org_id=$1 and lobby and disabled_at is null order by code limit 1 for share`. It runs only when the member has no seat anywhere in the org: `not exists (select 1 from seats where org_id=$1 and occupant_id=$2)`. Without that check, a member with seats elsewhere would wrongly be routed to a lobby.
  - Writing is the same `writeCheckIn(..., seatId:null, source:"provider")`. The existing `grantAuto` calls at 404-415 apply unchanged. The audit meta has `seat: null`.
- Kiosk reach (near.ts:54-61): the seat spot is read only when `a.seat_id !== null`. Add an `else` branch: if the seat is null and the room is a lobby, `tile = await lobbySpawn(c, scope, sub, kiosk.roomId, memberId)`. This runs only when `memberTile` returns null (no stored position). Keep the module read-only.
- `moveRoom` must clear the PRE-09 position. `positions.ts:69` has `clear(org, room, memberId)`. Call it for the old room, and call `notifyRoom` for both rooms.

**Recommendations**
1. Add `moveRoom` in presence.ts, `PUT /api/me/presence/room/route.ts` and a validator in `src/lib/validate/presence.ts`. Run all refusals inside `inTx` after the auth wrapper (R7).
2. Add an `audit.ts` copy entry for `presence.move_room`, with meta `{from, to, seat}`.
3. DB deadlock test: member A moves X to Y and member B moves Y to X at the same time, run with `Promise.all` over several iterations. Ordering the room locks by id makes both transactions lock in the same order.
4. DB tests also cover: `checked_in_at` and source unchanged after a move; zero new ledger rows; one audit row per move; same-room move writes nothing (no `updated_at` bump); and a lobby with no spawn gives `lobby_no_space`.
5. Add a second org's tests for the provider fallback to show it stays inside the token's org (R6).

**Risks**
- A move that updates only `seat_id`, or `room_id` with a stale `seat_id`, trips the composite FK with a 23503 error that surfaces as a 500. Always set both.
- Taking the rooms one at a time, or in current-then-target order, brings back the deadlock.
- `activeWhere` (sql.ts:18) requires `(seat_id is null and r.lobby) or occupant match`. Check that a seat room to lobby move also works if a room is un-marked as a lobby concurrently. The room share locks prevent that.
- The provider fallback runs a seat-anywhere existence query for every skipped row. Use the existing seats occupant index, or confirm it exists.

**Open questions**
- Provider names a lobby with no spawn: `skip_no_seat` or a new outcome? A new outcome changes the API contract.
- Should a fallback lobby with no spawn be skipped, or should the next open lobby by code be tried?
- Does `moveRoom` to a disabled lobby from a lobby return `room_disabled` (422) before the same-room check? Suggested: the same room returns 200 first.
