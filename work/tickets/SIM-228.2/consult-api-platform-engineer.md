# Consult — api-platform-engineer (2026-12-17)

**Findings**
- `moveSeat` (presence.ts:468-530) refuses `seat_id === null` with `not_checked_in` (:488). Leave it unchanged, so PATCH `{seatId}` stays additive.
- `checkIn` (:204-278) already has the lobby branch, `decideLobbyCheckIn`, `lobbySpawn` and `finishCheckIn`. Its lock order is member, then room `for share`.
- `writeCheckIn` (:168) already takes `roomId` and a nullable `seatId`.
- `applyProviderCheckIn` (:340-420) calls `lowestSeat` in the named room only. It has no lobby branch and never reads `rooms.lobby`.
- The kiosk reach spawn fallback is not implemented. `checkKioskReach` (near.ts:55) falls back to the seat spot only when `a.seat_id !== null`, so a lobby member with no stored position gets `too_far`.
- The position store has `clear(org, room, member)` (positions.ts:69). The map is in process memory.

**Recommendations**
1. **Route.** `PUT /api/me/presence/room`, body `{roomId}`, with `validateMoveRoom` accepting a uuid only (unknown keys rejected, like the other validators). Success returns `{presence: MyPresenceDto}`, the same shape as PATCH. Same room returns 200 with no write, no audit and no signal.
2. **Refusal order.** The auth wrapper runs first and is the only source of 401/403 (R7). Inside the transaction:
   - Lock the member (`lockOwnMember`). A super-admin or a member with no row gets 422 `not_allowed`, before any write.
   - `loadActive`. None gives 409 `not_checked_in`.
   - Same room: return 200 right away. Do this before locking the target, so it works even if the room was disabled after check-in.
   - Lock the active room and the target room in ONE statement, `select ... from rooms where id = any($) order by id for share`. A missing target gives 404 `not_found`.
   - Target disabled gives 422 `room_disabled`.
   - Active room is a seat room and the target is a seat room gives 409 `already_checked_in` with `room`. Keep this check ahead of `no_seat_in_room`.
   - Target is a seat room (from a lobby): `lowestSeat` gives the lowest `seq`. None gives 422 `no_seat_in_room`. The ticket says "lowest seat code", but D77 and `lowestSeat` order by `seq`. Keep `seq` and note it as the spec reading.
   - Target is a lobby: `lobbySpawn`. None gives 409 `lobby_no_space`. Add a pure `decideMoveRoom` in `src/lib/presence/rules.ts` for unit tests.
3. **Write.** One `update presence set room_id, seat_id, updated_at` on the active row. Set both columns together, because the trigger only fills `room_id` from `seat_id`. Leave `checked_in_at`, `source` and `status_key` unchanged, and grant no points.
4. **Audit.** `presence.move_room`, meta `{from: roomCode, to: roomCode, fromSeat, toSeat}` (null for a lobby), entity `presence`. Add the label to `src/ui/copy/audit.ts`.
5. **SSE.** After the write, `notifyRoom` for the old room and the new room, once each. They are two distinct rooms because the same-room case returned earlier.
6. **PRE-09 position.** Call `positions.store.clear(org, fromRoom, memberId)` after commit, not inside the transaction, so a rollback keeps the position. Clearing it in memory is harmless to repeat. `memberTile` also stamps by presence, but a lobby-to-lobby move keeps the same presence id, so clear it explicitly.
7. **Idempotency under apiFetch re-send.** The write is naturally idempotent, because a re-send finds the same room and returns 200 with no audit and no second signal. No Idempotency-Key is needed. The remaining double-send risk is a late 401/403 after the write, which R7 already forbids. Add a DB test that does the same move twice and expects one audit row.
8. **Provider lobby fallback.** The order in `applyProviderCheckIn`:
   - If the named room is a lobby, check in there. Reuse `lobbySpawn`. No spawn gives `skip_no_seat`, or `skip_lobby_full` if you want it distinct (open question). Do not use `lowestSeat`.
   - Otherwise, look at `lowestSeat` in the named room. A seat there means a normal insert.
   - Otherwise run `select 1 from seats where org_id=$1 and occupant_id=$2 limit 1`. A seat anywhere means `skip_no_seat`.
   - Otherwise pick `select id, code from rooms where lobby and disabled_at is null order by code limit 1 for share`, and require a spawn there. None gives `skip_no_seat`.
   - Insert with `seat_id` null, source `provider`, and the existing `when` guards for points (:408, :414).
   - Meta gets `seat: null`. Keep the audit free of names and emails (G4).
   - Skip rooms with no spawn when choosing the "first open lobby".
9. **Kiosk reach (near.ts).** When there is no stored position and `a.seat_id === null`, call `lobbySpawn` and use that tile. `lobbySpawn` is server-side and its signature is `(c, scope, sub, roomId, memberId)`. Pass `kiosk.roomId` and `memberId`. It is a read, and R1 allows it, because both files are in `src/server`. Reuse the `readLayoutRows` result when possible. A null spawn gives `too_far`.

**Risks**
- A concurrent last-lobby-place race: `lobbySpawn` is computed under the room `for share`, so two members can land on the same tile. Spawn is a tile hint, not capacity. Confirm that is acceptable.
- Locking the target room for share after the member lock, while `updateRoom` and disable take rooms `for update`, is fine. Always lock by id order.
- A provider check-in into a lobby with a stale layout version: the spawn is not stored, so there is no stale-position problem.

**Open questions**
- Should a provider lobby with no space be `skip_no_seat` or a new outcome? I assume `skip_no_seat`.
- Is a missing target (404) really `not_found`, or `unknown_room`? I assume `not_found`, as in `checkIn`.
- Is `seq` or code order meant for "lowest seat"?
