# Consult — database-optimizer (SIM-230)

**Findings**

1. **Migrator and locks.** Each file runs in one transaction and `begin`/`commit` are refused (README). A lock taken in a file is held until the file commits. If NOT VALID, VALIDATE and SET NOT NULL share one file, the ACCESS EXCLUSIVE from the first ALTER lasts through the VALIDATE scan. So the "no scan under ACCESS EXCLUSIVE" benefit is lost, and the README documents this. The precedent is SIM-202 / SIM-119.6d: two files, the first adds NOT VALID and the second validates. SET NOT NULL skips its scan only when a validated `room_id is not null` check already exists (PG12+, and the repo needs PG13+ for `gen_random_uuid`). Run in order inside file 2, VALIDATE takes SHARE UPDATE EXCLUSIVE and scans, then SET NOT NULL takes a brief ACCESS EXCLUSIVE with no scan. `presence` is small (one row per member per day), so this is cheap either way. Two files still follow the precedent.

2. **No null `room_id` can exist.** Before the expand, `seat_id` was NOT NULL with a cascading FK, so every old row had a live seat. The expand's backfill `update` set all of them, in the same transaction as the `add column` (ACCESS EXCLUSIVE), so no row could slip in between. Since then:
   - The old image's inserts, reopens and moves were filled by the trigger.
   - Release 0.5.4 writes `room_id` in `presence.ts` lines 189, 199 and 544.
   - The old image never wrote seatless rows.
   - Nothing updates `seats.room_id`.
   - `presence.ts:664` (`update presence set seat_id`) is the only seat-only update, in `moveSeat`. The trigger fills `room_id` on it today. After the contract it leaves `room_id` stale, and the composite FK rejects a changed seat in another room (23503). So `moveSeat` must only move within a room. See Open questions.
   - Still run `select count(*) from presence where room_id is null` on production before release. The file-2 pre-check and VALIDATE both fail safe and roll the file back.

3. **Trigger and function.** `presence_fill_room()` is plain plpgsql, invoker rights, with no SECURITY DEFINER and no `search_path` setting. It reads `seats` unqualified, but it is being dropped, so there is no hardening concern. Use `drop trigger presence_fill_room_trg on presence; drop function presence_fill_room();` with no CASCADE. Nothing else depends on the function.

4. **`presence_seat_room_check`** (`seat_id is null or room_id is not null`) becomes redundant once `room_id` is NOT NULL. Drop it, because it is part of the expand's scaffolding. The ticket does not list it, but OQ-290 and the expand header say SIM-230 drops it. The composite FK `presence_seat_room_fkey` and `presence_room_fkey` stay and are not seat_id-only leftovers. `presence_seat_fkey` was already dropped in the expand. There is nothing else to clean up.

5. **`presence_org_seat_date_idx` is still used. Keep it and drop nothing.**
   - `end.ts:75` (`endPresenceForSeat`: `org_id`, `work_date`, `p.seat_id = $4`) uses it.
   - The seat-delete cascade through `presence_seat_room_fkey` (org_id, seat_id, room_id) needs an index with the leading prefix (org_id, seat_id), and this is the only one. Dropping it would make every seat delete scan `presence`. The room-delete cascade is served by `presence_org_room_date_idx`.
   - `layout.ts:177`, `dashboard.ts:44` and `PRESENCE_FROM` (`sql.ts`) do not need it. `seat-history.ts` reads no presence.
   - So the ticket's "only if nothing uses it" resolves to keep.

6. **DB tests and schema-check that break or must change.** With the trigger gone, every insert that omits `room_id` fails 23502.
   - These insert without `room_id` and need it added (the seat's room, or `insert … select s.room_id`):
     - `src/server/chat/chat.db.test.ts:45`
     - `src/server/lottery/buy.db.test.ts:94`
     - `src/server/music/lounge-drop.db.test.ts:81`
     - `src/server/music/lounge-skip.db.test.ts:76`
     - `src/server/music/lounge-upload.db.test.ts:48`
     - `src/server/music/lounge.db.test.ts:56`
     - `src/server/positions/positions.db.test.ts:37`
     - `src/server/presence/lobby-read.db.test.ts:94`
     - `src/server/rooms/disable.db.test.ts:67`
     - `scripts/schema-check.mjs:436` and `:1852` (the `pIns` helper)
   - `presence-schema.db.test.ts` (lines 54–66 and 109–115):
     - "insert without room_id gets the seat's room" becomes a 23502 refusal (acceptance criterion 2).
     - The seat_id-only update test (R1 to R2) becomes a 23503 `presence_seat_room_fkey` refusal.
     - The "seat of another org" test, which expects 23514 `presence_seat_room_check`, becomes 23503 on the composite FK when it is given a room.
     - The pinned "null room_id accepted until SIM-230" test (line 147) becomes a 23502 refusal.
   - `schema-check.mjs` 14a (lines 1949–1984):
     - Assert `room_id` is_nullable `NO`.
     - Assert the trigger and `presence_fill_room` (pg_proc) are gone.
     - Assert `presence_seat_room_check` is gone.
     - Assert `seats_org_id_room_key`, both FKs and both indexes are present.
     - Line 1920–1921 (23514 `presence_seat_room_check`) becomes 23502.
     - The "no presence row with a seat has a mismatched room" check can stay.

7. **Rollback.** The migration is forward-only. Rolling the app back to an image below 0.5.4 after the contract makes its check-ins and moves fail 23502 (a 500). Rolling back to 0.5.4 or later is safe. Fixing forward means a new migration that recreates the function and trigger (bodies in `20261217120000_lobby_expand.sql` lines 27–43) and runs `alter column room_id drop not null`.

**Recommendations (SQL outline)**

File 1, `20261217190000_lobby_contract_check.sql`:
```sql
set local lock_timeout = '5s';
alter table presence add constraint presence_room_not_null_check check (room_id is not null) not valid;
```

File 2, `20261217190100_lobby_contract.sql`:
```sql
set local lock_timeout = '5s';
do $$ begin
  if exists (select 1 from presence where room_id is null) then
    raise exception 'SIM-230: presence rows with null room_id' using errcode = '55000';
  end if;
end $$;
alter table presence validate constraint presence_room_not_null_check;
alter table presence alter column room_id set not null;
alter table presence drop constraint presence_room_not_null_check;
alter table presence drop constraint presence_seat_room_check;
drop trigger presence_fill_room_trg on presence;
drop function presence_fill_room();
```
- Header comment: expand-then-contract, the previous image is 0.5.4 or later, and the rollback note.
- Add a README "Lobby contract" entry.
- Keep both indexes.
- The plan needs a line recording that release/0.5.4 (deployment 8636149748) is live; Ming's "đã release" is in the ticket.

**Risks**
- Rolling back below 0.5.4 breaks check-in (item 7).
- Any production writer of `presence` outside this repo's `src` would break. The grep found none; `seed:dev` is not in the matches either.
- The 5s lock_timeout can fail the deploy if a long transaction holds `presence`. Retrying is safe, because each file is atomic and file 1 is idempotent only if it did not apply, so re-run the whole migrate.

**Open questions (defaults)**
1. Do `moveSeat` and the `presence.ts:664` path only move within one room? Default: check before coding. If a cross-room seat move is possible, that update must set `room_id` too. I did not verify this, and it is the one real behaviour risk, so verify it in the plan.
2. One file or two? Default: two, as above.
3. Drop `presence_seat_room_check` as well? Default: yes.
