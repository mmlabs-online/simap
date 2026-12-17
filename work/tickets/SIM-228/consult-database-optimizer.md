# Consult — database-optimizer (2026-12-17)

**Findings**

- The schema is ready. `presence.room_id` is filled by a trigger only when `seat_id` is set (db/migrations/20261217120000_lobby_expand.sql:27-43). A lobby write must give `room_id` explicitly with `seat_id` null. Unique `(org_id, member_id, work_date)` exists (20261126150000_presence.sql:21).
- `checkIn` today (presence.ts:176-236) already runs under the member lock. It takes the room `for share`, then `lowestSeat`, then `todayRow`, then `decideCheckIn`. It inserts or reopens in `writeCheckIn` (:141-173), which is seat-only: `seatId: string`, and the insert has no `room_id`. The `insert ... on conflict` suggested in the prompt is not needed. The member lock plus `todayRow` already serialises it, and a plain insert would raise 23505 only if the lock were skipped.
- `moveSeat` (:381) refuses seatless rows with `not_checked_in` (:401). This is correct and must stay.
- `ProviderOutcome.skip_no_seat` (:241) and `applyProviderCheckIn` (:254-333) use `lowestSeat` in the named room. The OQ-281 fallback needs a new lobby pick there.
- `endPresenceForRoom` (end.ts:89-96) matches `p.room_id`, so it already ends lobby rows. `EndReason` (:9-15) has no `lobby_unmarked`. Disable (disable.ts:118) and delete (rooms.ts:325) already call it. Delete does so before the `delete from rooms`, which is required because the FK cascades.
- `updateRoom` (rooms.ts:158-) takes the room `for update` first (:167, `lockRoom` :141-154). The `lobby` patch fits there: check `room_has_seats` after the lock, using `exists(select 1 from seats ...)`. Unmarking calls `endPresenceForRoom`.
- Seat writes:
  - `seats.ts` has two paths. `lockRoom(..., "update")` at :373 is the create path with the insert at :396. A shared `lockRoom` at :243 serves occupant changes.
  - `saveRoomLayout` locks the room `for update` at save.ts:67-72. Seats are never created there, so a lobby has no seats and the check is cheap. It is still needed because the layout could write fixtures.
  - ROO-04 import (import.ts:105-178) and LAY-08 `createRoomFromPlan` (from-plan.ts) only create new rooms. Those are `lobby = false` by default, and the import CSV has no lobby column. A lobby check on those paths would never trigger today. A per-org advisory lock does not protect an existing room.
- `grantAuto` is idempotent per `(source, ref)`. `insertLedgerRow` returns `inserted` (auto.ts:65-75), and the work-date sources are keyed by `ref = today`. `checkIn` pays only on `decision === "insert"` (presence.ts:225).

**Recommendations**

1. Refactor `writeCheckIn` to take `roomId` and a nullable `seatId`. Insert with an explicit `room_id`. On reopen, also set `room_id`, and keep `seat_id = $3` (null for a lobby). A reopen of a seat room that follows a lobby row must overwrite both columns together. The trigger only fills `room_id` when `room_id` is unchanged (migration :36), so always pass both.
2. Lobby check-in: after the member lock, lock the room `for share` and read `lobby`, `disabled` and the capacity count. Then run `decideCheckIn` with a new `lobby` input:
   - a lobby with no active check-in gives `insert` or `reopen`;
   - the same room gives `same`;
   - any other active room gives `already_checked_in`.
   `lobby_no_space` needs a capacity definition. Count the active rows in the room after the lock. The room share lock does not stop two members racing, so either lock the room `for update` on the lobby check-in path or use an advisory xact lock per room, taken after the room lock. Raise this with Ming (see Open questions).
3. D86 super-admin: refuse before any write with 422 `not_allowed`, from the same member-state check as the lobby check-in.
4. Move room: one new `moveRoom` function with this lock order:
   - lock the member (`for no key update`);
   - load the active row;
   - take both rooms `for share` in one statement ordered by id (`where id = any($2) order by id for share`), never two separate selects;
   - lock the seat `for share` only after that.
   - For lobby to seat room, `lowestSeat` gives the lowest seat by `seq`. The ticket says "lowest seat code". Check which one is meant: `lowestSeat` orders by `seq`, and codes may sort differently.
   - The `update presence` sets only `room_id`, `seat_id` and `updated_at`. It does not touch `checked_in_at` or `source`, and it clears the position columns.
   - Same-room target is a no-op: no audit, no signal, no points.
   - Seat room to seat room stays 409; a member in a seat room cannot go through `moveSeat` to another room.
   - Do not call `grantAuto` anywhere in the move. Add a DB test that asserts the ledger count is unchanged.
5. Seat refusal: add a helper `refuseIfLobby(room)` that reads `lobby` from the room row the path already locks (`for update`). Call it in `seats.ts` create (:373-396), in `saveRoomLayout` (save.ts:67, extend the select to include `lobby`) and in any import or from-plan path that writes seats into an existing room. The SQL for unmarking a lobby can come from `updateRoom` under the same `for update`. A check-in on a lobby also takes the room `for share`, so mark and check-in serialise, and there is no race with marking a room that holds seats.
6. Unmark, disable and delete: call `endPresenceForRoom` with new `EndReason` values (`lobby_unmarked`, plus the existing `room_disabled` and `room_deleted`) before the write. Do it in the same transaction, after the room lock and before the delete.
7. Provider fallback: when `lowestSeat` is empty, `select ... from rooms where lobby and disabled_at is null order by code limit 1 for share`. If there is none, return `skip_no_seat`. Insert with `seat_id` null, and pay points only on the first insert (same `grantAuto` calls, with the same `when` guard at :321).
8. Spawn tile: a pure function in `src/lib` (the deterministic pick: nearest `door` entry by distance, with a tie broken by tile order, else a free walkable tile chosen by a hash of `memberId`). The server reads the map items and passes them in. Unit-test it.
9. Add `presence.move_room`, `room.lobby` and the new refusal codes (`lobby_no_space`, `lobby_no_seats`, `room_has_seats`) to `Refusal` (presence.ts:23-37), the validators and `src/ui/copy/audit.ts`.

**Risks**

- Two members racing for the last lobby place pass a count taken under `for share`. See Recommendation 2.
- Reopen after a move: `checked_in_at` is kept, so ranking and early-check-in logic must read the first value. That is correct for PRE-16 but needs a test.
- `loadActive` and `activeWhere` join `seats` through `s`. Check that SIM-227 handles a null `seat_id` in every read of `presence` (`getMyPresence` uses `PRESENCE_FROM`, which is already lobby-aware, sql.ts:6-18).
- Provider check-in at :321 uses a different `when`. Keep it identical for lobby inserts so a day is paid once.

**Open questions**

- Capacity: what is the limit for `lobby_no_space`, and should the count include only today's active rows?
- "Lowest seat code" in Move room versus the `seq` ordering of `lowestSeat` (presence.ts:123).
- Is there an upstream guard that ROO-04 or LAY-08 can ever target a lobby? If not, a test-only check is enough.
