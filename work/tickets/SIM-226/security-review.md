# Security review — SIM-226

## Attempt 1

## SIM-226 security review, attempt 1: PASS (no 🔴, no 🟠)

I only read files; I had no Bash, so I did not run `git diff` or any checks. I reviewed `db/migrations/20261217120000_lobby_expand.sql` in full, compared it with the earlier `init.sql` and `presence.sql` migrations, and grepped the new tests in `src/server/presence/presence-schema.db.test.ts` and `scripts/schema-check.mjs`.

### Org scoping (R6): no way for a presence row to point at another org's seat or room
Every path I tried ends in a refusal:
- **Room link** (`presence_room_fkey`, lines 49-50): it matches on both `org_id` and `room_id` against `rooms`, which has `rooms_org_id_key unique (org_id, id)` (init.sql:74). A row with no seat and another org's room is refused with 23503.
- **Seat-and-room link** (`presence_seat_room_fkey`, lines 53-54): it matches `org_id`, `seat_id` and `room_id` together against the new `seats_org_id_room_key` (line 23). So the seat and the room must both belong to the row's org and must agree with each other. A row with its own org's seat and a different room (from this org or another) is refused with 23503.
- **Null gap:** with MATCH SIMPLE, a row with a seat and a null room would skip the seat-and-room check entirely. `presence_seat_room_check` (line 56) closes that gap: a row with a seat must have a room.
- **Old link swapped safely:** `presence_seat_fkey` is dropped and its replacement added in the same migration transaction (`set local` at line 19 implies one), so there is no moment with no seat link. The old link already matched on `org_id` (presence.sql:23).
- **Backfill** (lines 45-47) joins on `s.org_id = p.org_id`. It only sets `room_id`, so the trigger (`update of seat_id`) does not fire.

### Trigger security
- `presence_fill_room()` (lines 27-40) is not `security definer`, so it runs with the caller's rights and adds no privilege.
- Both of its lookups filter on `s.org_id = new.org_id`. For an unknown or other-org seat, `SELECT INTO` finds no row and sets `room_id` to null, and `presence_seat_room_check` then refuses the row with 23514. The test file (line 109) and schema-check case 14 (line 1732) both cover this.
- It only ever fills `room_id`; it never overwrites one the caller gave. A wrong explicit room still reaches the seat-and-room check. An update that changes only `room_id` does not fire the trigger but is still checked by both links.
- The dynamic-SQL / injection surface is nil.

### Findings
- 🟢 `db/migrations/20261217120000_lobby_expand.sql:27,34,37`: the function has no fixed `search_path`, and `seats` is not schema-qualified.
  - Risk: low. Because it runs with the caller's rights, a session that shadows `seats` (for example with a temp table, since the temp schema is searched first) only fools itself and gains nothing. The constraints check the real tables anyway.
  - Fix (hardening, optional): add `set search_path = pg_catalog, public` to `create function ... language plpgsql`, or write `public.seats`. Since this is the first trigger in the repo, the choice also sets the convention for later ones.
- 🟢 `db/migrations/20261217120000_lobby_expand.sql:56`: until SIM-230, a presence row with no seat and no room passes every constraint.
  - Risk: it is not cross-org, but nothing ties such a row to a place. The previous image never writes seatless rows.
  - Fix (code that writes lobby check-ins): SIM-227/228 must always set `room_id` and validate it as a lobby room in the token's org before writing. Alternatively, tighten the check now to `check (seat_id is not null or room_id is not null)`; the previous image always sets a seat, so it would not break.
- 🟢 `scripts/schema-check.mjs:~1781`: the trigger check confirms the trigger's timing and events but not that the function stays non-`security definer` (`pg_proc.prosecdef = false`).
  - Fix (optional): add that assertion so a later edit cannot quietly switch it to `security definer`.

### Follow-ups (outside this ticket)
- Integrity, not security: `presence_seat_room_fkey` has no `on update cascade`, so any later feature that moves a seat to another room (updates `seats.room_id`) will be blocked while presence rows point at that seat. Today nothing updates `seats.room_id`; whichever ticket adds seat moves must handle this.
- SIM-230 (contract): when the trigger goes, drop the function together with it, and keep a test that refuses an other-org room on lobby rows.
