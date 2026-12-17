# Consult — database-optimizer (2026-12-17)

**Findings**

- The `seats (org_id, id)` unique key already exists (`seats_org_id_key`). The composite FK still needs its own target, so add a new unique on `(org_id, id, room_id)`.
- Nothing under `src/` references `presence_seat_fkey`. Only `scripts/schema-check.mjs:1668-1669` does (case "14 cross-org seat refused").
- Nothing in `src/server` updates `seats.room_id`, so the composite FK never blocks a seat move.
- Postgres runs BEFORE triggers, then CHECK constraints, then FKs, so the trigger can fill `room_id` before the FK is evaluated.
- **Trap 1:** a cross-org or unknown seat makes the trigger find no seat, so `room_id` stays null. The composite FK then passes (MATCH SIMPLE with a null column), and a dangling seat gets through.
- **Trap 2:** a trigger that always overwrites `room_id` when a seat is given makes the "mismatched room_id rejected" criterion untestable on insert. It also makes a plain mismatch on update silently "fixed".

**Recommendations**

Exact DDL order (one file, `db/migrations/<ts>_lobby_expand.sql`, no begin/commit). Per the README convention, put `set local lock_timeout = '5s';` first, as earlier migrations do.

1. `alter table rooms add column lobby boolean not null default false;`. This is a fast default on PG 11+, with no rewrite.
2. `alter table seats add constraint seats_org_id_room_key unique (org_id, id, room_id);`
3. `alter table presence add column room_id uuid null;`
4. Create function `presence_fill_room()` and trigger `presence_fill_room_trg` (before insert or update of seat_id, for each row), before the backfill. The function:
   - If `seat_id` is null, return NEW unchanged.
   - On insert with `room_id` null, set `room_id` from `select room_id from seats where org_id = new.org_id and id = new.seat_id`.
   - On update where `seat_id` is distinct from the old value and `room_id` is not distinct from the old `room_id`, set `room_id` from the seat. The old image changes only the seat, so it needs this.
   - Otherwise leave `room_id` as given. A mismatch then reaches the FK and is rejected.
   - Keep it `language plpgsql`, not security definer, and document it in the header.
5. Backfill: `update presence p set room_id = s.room_id from seats s where s.org_id = p.org_id and s.id = p.seat_id and p.room_id is null;`. The table is small, so one statement is fine.
6. `add constraint presence_room_fkey foreign key (org_id, room_id) references rooms (org_id, id) on delete cascade;`. Check that `rooms_org_id_key` exists before relying on it.
7. `drop constraint presence_seat_fkey;`, then `add constraint presence_seat_room_fkey foreign key (org_id, seat_id, room_id) references seats (org_id, id, room_id) on delete cascade;`.
8. `add constraint presence_seat_room_check check (seat_id is null or room_id is not null);`. This closes trap 1. A cross-org seat is now refused with 23514 instead of 23503.
9. `alter table presence alter column seat_id drop not null;`
10. `create index presence_org_room_date_idx on presence (org_id, room_id, work_date);`. Keep `presence_org_seat_date_idx`, because the previous image uses it.

**Lock impact**
- Steps 2, 6 and 7 take SHARE ROW EXCLUSIVE or ACCESS EXCLUSIVE briefly on `seats`, `rooms` and `presence`, and validate the FKs with a scan. These tables are small.
- Step 5 is a row-locking update on `presence`.
- `lock_timeout` turns a stuck lock into a failed deploy, not a stall.

**Previous image**
- It inserts and updates `seat_id` without `room_id`, and the trigger fills `room_id`.
- Its `on conflict (org_id, member_id, work_date) do update set seat_id` goes through the insert trigger and then the update trigger. Both paths work with the rules above.
- It never writes a null `seat_id`, and it ignores `lobby`.
- Its reads (joins on seat) are unaffected.
- Deleting a seat still cascades to its presence rows, through the composite FK.

**Test updates**
- `scripts/schema-check.mjs`:
  - Add the `rooms.lobby` default, `seats_org_id_room_key`, `presence_room_fkey`, `presence_seat_room_fkey`, `presence_seat_room_check`, the trigger (`pg_trigger` by `tgrelid` and `tgname`) and the new index to the presence section (~1600-1720).
  - Change case 14 "cross-org seat" (line 1668) to expect the new refusal.
  - Assert that `presence_seat_fkey` is gone.
  - Assert that `seat_id` is nullable.
  - Add a backfill check.
- `src/server/presence/presence.db.test.ts`:
  - Insert without `room_id` gets the seat's room.
  - Update `seat_id` only, and `room_id` follows.
  - Insert with a mismatched `room_id` fails with 23503 `presence_seat_room_fkey`.
  - Deleting a seat cascades to its presence rows.
  - Deleting a room cascades to its seatless rows. The room must have no seats, since `seats_room_fkey` is restrict.
  - A seatless row with a valid `room_id` inserts.
  - A seatless row with a null `room_id` is allowed until SIM-230 (pin this as expected).
- The old image's own tests should run against the migrated DB.
- Add a SIM-226 entry to `db/migrations/README.md`, including the forward-only rollback note.

**Risks**
- With the fill-only trigger, an UPDATE of `seat_id` and `room_id` together to a mismatched pair is rejected. That is intended.
- `presence_seat_room_check` is a new rule the ticket didn't list. It is needed for cross-org safety, and SIM-230 makes it redundant with `room_id` not null.
- The trigger adds a seat lookup per insert, which is negligible.

**Open questions**
- Is 23514 for a cross-org seat acceptable, or must it stay 23503? If it must stay 23503, the trigger could raise `foreign_key_violation` when the seat isn't found.
- Should the trigger also reject a mismatched explicit `room_id` on insert itself? I recommend the FK does it.
