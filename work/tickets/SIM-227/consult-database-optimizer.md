# Consult — database-optimizer (2026-12-17)

**Findings**

- `sql.ts` is the only place that joins seats→rooms: `join seats` (inner) then `rooms on s.room_id`. A seatless row drops out of every `${PRESENCE_FROM}` query. Every site that uses `s.room_id`, `s.code` or `s.occupant_id` needs a change.
- Sites that use PRESENCE_FROM and read `s.*`:
  - `ACTIVE_COLUMNS` (`s.room_id`, `s.code`).
  - `read.ts:30-35` (`s.id`, `s.code`, `s.room_id`, and `order by s.code`).
  - `positions.ts:99-102` and `:147` (`s.room_id`).
  - `near.ts:42` (`s.room_id`; line 58 indexes `spots[a.seat_id]`, which is null for a lobby row).
  - `emotes.ts:66` and `lounge.ts:313` (`select s.room_id`).
  - `presence.ts:111` (loadActive) and `presence.ts:504` (getMyPresence "recent").
- `getMyPresence` has no `activeWhere`, so it needs only the join change. With the left join and `r` on `p.room_id`, lobby rows show up in "recent" automatically. That is intended, but write a test for it.
- Standalone `from seats s` sites:
  - `end.ts:42` (`update … from seats s`) is an inner join. It would skip lobby rows, and it returns `s.room_id`.
  - `end.ts:102` (`endPresenceForRoom`) filters `p.seat_id in (select … seats)`. That misses lobby rows, so it must become `p.room_id = $4`.
  - `presence.ts:469` (setPresenceStatus) has the same `from seats s` pattern.
  - `disable.ts:36` (impact count) joins seats and also sits in a query whose outer `from seats s` returns zero rows for a lobby. See Risks.
- Outside your list, check these as well:
  - `disable.ts:115` ends or deletes presence via `seat_id in (select … seats)`. Line 148 has another `from seats s`.
  - `rooms.ts:322` does `where seat_id in (select id from seats …)`, which is the room-delete path. Room delete cascades through `presence_room_fkey`, but any explicit presence delete or end there must use `room_id`.
  - `manage.ts:451` ends presence via `seat_id in (select … occupant_id = $2)`. A lobby row is not found by that. The member-deactivation test below depends on `endPresenceForMember`, which uses `member_id`, so it is fine if it goes through that function.
  - `presence.ts:362`, `:394` and `:429` are seat lookups for check-in and move. They are fine to leave unchanged.
- `rules.ts` `isActive` takes `seatOccupantId`. It needs `seatId: string | null`, `lobby: boolean` and `seatOccupantId` (the `isActive` mirror of the SQL rule). Update `ActiveRef.seatId` to `string | null`. `decideMove` and `decideCheckIn` stay valid, because `same` compares room ids only.

**Recommendations**

1. `PRESENCE_FROM`:
   ```
   presence p
   join rooms r on r.org_id = p.org_id and r.id = p.room_id
   left join seats s on s.org_id = p.org_id and s.id = p.seat_id
   ```
   Keep `s.room_id` out of it. Use `r.id` or `p.room_id` everywhere.
2. `activeWhere`: `p.work_date = $::date and p.checked_out_at is null and ((p.seat_id is null and r.lobby) or s.occupant_id = p.member_id)`. Parenthesise the whole expression, because callers append `and …`. Seatless and not lobby gives false. A seat row with a null occupant gives null, which is falsy, so it behaves as before.
3. `ACTIVE_COLUMNS`: `p.room_id`, `s.code as seat_code` (null for a lobby row), `p.seat_id`. DTO `seatId` and `seatCode` become nullable and `roomId` is added. Fix the null handling in `near.ts:58` (return no spots or a lobby default) and in `positions.ts`.
4. `end.ts`: drop `from seats s`. Use `where p.org_id = $1 and ${cond} …` and `returning p.id, p.seat_id, p.member_id, p.room_id`. `endPresenceForRoom` uses `p.room_id = $4`. The audit `meta.seat` is null for a lobby row, which is acceptable.
5. `setPresenceStatus`: `update presence p … from rooms r, left join` doesn't work in an UPDATE FROM. Instead use `from rooms r left join seats s on …` with the `where` conditions that tie them to p, or use `where exists (select 1 from ${PRESENCE_FROM} …)`. Return `p.room_id`.
6. `disable.ts` impact: move `check_ins` out of the `from seats s` scope into a scalar subquery. `(select count(*) from presence p join rooms r … left join seats s … where p.org_id=$1 and p.room_id=$2 and activeWhere)` already works as a subquery and is not correlated. The outer `from seats s` still returns one row for aggregates, because it has no `group by`. Counts of 0 are returned for a lobby. Verify the outer query still returns a row. `count(...)` aggregates always do, so this is fine.
7. `positions`: the `Active` key gains `roomId`. Key `(id, roomId, seatId, checkedInAt)`, with `seatId` nullable.
8. Grep check for the acceptance criterion: no `seats` in `src/server/presence`, `positions`, `lottery`, `emotes` or `music` queries that reach presence through `s.room_id`.

**Index use**

- `presence_org_room_date_idx (org_id, room_id, work_date)` is a good fit. The queries filtered by room (`read.ts`, `positions.ts`, `disable.ts`, `endPresenceForRoom`) now use `p.org_id = $1 and p.room_id = $2 and p.work_date = $3`. The leading `org_id` plus `room_id` equality is what makes it usable.
- Queries by member (loadActive, `endPresenceForMember`, getMyPresence) use the existing member index. Check it exists on `(org_id, member_id, …)`.
- `presence_org_seat_date_idx` stays. `endPresenceForSeat` still uses `p.seat_id`.
- The joins to `rooms` (on the `(org_id, id)` unique key) and to `seats` (primary key plus org_id) are fine.
- Run EXPLAIN on the `read.ts` query with a few thousand rows once, as a sanity check.

**Risks**

- A missed `from seats s` silently skips lobby rows. The grep check and the tests below are the guard.
- A two-step `left join seats` plus `where s.occupant_id = p.member_id` is only safe inside the `or` branch. Placing it outside turns the join into an inner join.
- `r.lobby` is read at query time. If a room is changed from lobby to non-lobby, its seatless rows go inactive without being ended. Also decide whether disabling or converting is blocked. `presence_seat_room_check` allows seatless rows in any room (a SIM-226 follow-up). Writers (SIM-228) must validate the room as a lobby in the token's org.
- `rooms.lobby` could be set on a room that still has seats. Out of scope here, but SIM-230 and SIM-228 should refuse it.
- The SIM-226 follow-up about `seats.room_id` updates (no `on update cascade`) is unchanged here.

**Tests to add** (in the DB test file, using direct `insert into presence (org_id, member_id, room_id, work_date, …)` with `seat_id` null):

1. A lobby seatless row is active: `loadActive` and `readRoom` return it with null seat fields.
2. A seatless row in a non-lobby room is not active, in `read`, `loadActive` and the count.
3. `endPresenceForMember` (member deactivation) ends it as `system`. Check `checked_out_by` and the audit row with `meta.seat` null.
4. Room disable ends it, and room delete removes it by cascade or ends it with `system` first. Check the audit.
5. `setPresenceStatus` works on it, and returns `not_checked_in` on a non-lobby seatless row.
6. The disable impact preview counts it (`check_ins`).
7. The positions key includes `roomId`, and a position from an earlier room does not return.
8. Another org's lobby row is never read (R6).
9. A seated row regression: run the existing suite unchanged. Add one case where a seated row has a seat occupied by someone else, so it is inactive.
10. `getMyPresence` "recent" includes a lobby room.
11. Unit: `isActive` truth table (seated, seatless lobby, seatless non-lobby).

**Open questions**

- What should `near.ts` and the positions walk do for a seatless lobby member (no `ownSeatId`, no seat spot)? Return empty or a fixed spawn? SIM-228 or SIM-229.1 may own this.
- Does a lobby room with `lobby=true` and leftover seats remain valid?
- Should `meta.seat` be omitted or null in the audit for lobby rows?
