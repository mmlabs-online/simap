Status: READY

# Plan — SIM-226: Lobby expand migration: rooms.lobby and presence.room_id

## Scope summary
- `docs/spec-v1.md` §4 Room row: "lobby (yes/no, default no; PRE-16) ... Lobby (D216) is added by an expand migration;
  a lobby has no seats (OQ-280) and may also be a music lounge; an org may have many."
- `docs/spec-v1.md` §4 Presence row: "org, member, room (D216), seat (optional since D216; empty = lobby check-in,
  PRE-16) ... Expand migration (R2): add `room`, backfill it from each row's seat's room, then make `seat` optional; a
  non-lobby check-in still has a seat in `room` (server check). Contract steps (e.g. a constraint tying seat and room)
  come in a later migration once the previous image is gone."
- `docs/spec-v1.md` PRE-16 *Data* (line 2444): "Presence gains `room` (§4): expand migration adds the column, backfills
  it from each row's seat's room and makes `seat` optional ... The previous image keeps working on the expanded schema
  (it never writes a seatless row). Contract steps ... follow in a later migration (R2)."
- `docs/spec-v1.md` OQ-290 (line 4731, accepted): "the expand migration adds a `before insert or update of seat_id`
  trigger on Presence that sets `room` from the seat's room when a seat is given, so the previous image's inserts,
  reopens and moves keep `room` correct; the contract migration ... drops the trigger and makes `room` not null."
- `work/decisions.md` D216 (5): "Presence gains `room` by an expand migration (add, backfill from the seat's room,
  `seat` optional; room read from `room`); contract later (R2)."; follow-up: OQ-290 trigger accepted.
- CLAUDE.md R2 (expand then contract, forward-only), R6 (`org_id` on every org table, org-scoped FKs).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The migration is forward-only and expand-only; the previous image passes its tests against the migrated schema. | Diff: one new file, no edit of an applied migration, no app code change. `pnpm test:db` (whole suite, i.e. the current = previous image's server code, incl. `presence.db.test.ts`, `rooms.db.test.ts`, `disable.db.test.ts`, `positions.db.test.ts`, music/chat/lottery tests that insert presence) and `pnpm test` green. `pnpm schema:check` green. |
| 2 | Every existing presence row has `room_id` equal to its seat's room after the migration. | `pnpm schema:check` stage 9 cases "1 stage 9: presence rows before lobby_expand get room_id from their seat" (rows created before the migration in two rooms and two orgs) and "14 no presence row with a seat has a room_id other than its seat's room". |
| 3 | An insert or seat change through the old code path (no `room_id` given) gets the seat's room from the trigger (DB test). | `presence-schema.db.test.ts` › "insert without room_id gets the seat's room", "update of seat_id only moves room_id to the new seat's room", "checkIn and moveSeat (current server code) write room_id". |
| 4 | A presence row whose `room_id` differs from its seat's room is rejected by the composite FK (DB test). | `presence-schema.db.test.ts` › "insert with a mismatched room_id -> 23503 presence_seat_room_fkey", "update of seat_id and room_id to a mismatched pair -> 23503 presence_seat_room_fkey". |
| 5 | Deleting a seat still deletes its presence rows; deleting a room deletes its presence rows, including seatless ones (DB test). | `presence-schema.db.test.ts` › "deleting a seat cascades its presence rows", "deleting a seatless room cascades its seatless presence rows"; existing `presence.db.test.ts` › "deleteRoom force ends the check-in, then the row is gone by cascade" stays green. |
| 6 | A presence row with `seat_id` null and a valid `room_id` can be inserted (DB test); no app code writes one yet. | `presence-schema.db.test.ts` › "seatless row with a valid room_id inserts"; `git diff --stat` shows no file under `src/` except the new test. |

## Ming verification after merge
- The deploy applies `20261217120000_lobby_expand.sql` without a `lock_timeout` failure and the app keeps working
  (check-in, move seat, check-out on production).
- Optional: on the production DB, `select count(*) from presence where seat_id is not null and room_id is null` returns 0.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261217120000_lobby_expand.sql` | create | The expand migration (all DDL below). Timestamp after the latest `20261217100000_lottery_kiosk_wide.sql`. | Yes (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | modify: append a "Lobby expand (SIM-226 ...)" entry after the SIM-224 entry (line 449-459) | Repo convention: every migration documented with previous-image behaviour and rollback note. | Yes (`db/migrations/**`) |
| `scripts/schema-check.mjs` | modify: new stage 9 before the final run (insert after stage 8, ~line 398, and add `...stage9Lines` to `laterOnly` at line 400-407); presence section 14 (lines 1591-1681) gets new cases; case at 1667-1670 changes its expected refusal | Ticket scope: "`pnpm schema:check` ... updated for the new columns, constraints and trigger"; AC2 needs rows that exist before the migration. | No |
| `src/server/presence/presence-schema.db.test.ts` | create | DB tests for AC3-AC6. A new file (precedent: `chat/chat-images-schema.db.test.ts`, `lottery/schema.db.test.ts`) instead of growing `presence.db.test.ts`, which SIM-227 will edit. | No |

## Data model / migration
File `db/migrations/20261217120000_lobby_expand.sql`, one file (the migrator runs it in one transaction; no
begin/commit). Header comment: SIM-226, PRE-16, D216, OQ-290; what each step does; the trigger contract (below); the
previous image behaviour; "forward-only; SIM-230 contracts". Statements in this order:

1. `set local lock_timeout = '5s';`
2. `alter table rooms add column lobby boolean not null default false;` (no rewrite on PG 11+).
3. `alter table seats add constraint seats_org_id_room_key unique (org_id, id, room_id);` (target of the composite FK;
   `seats_org_id_key` stays, other FKs use it).
4. `alter table presence add column room_id uuid null;`
5. Trigger (first presence trigger; OQ-290), `language plpgsql`, not security definer:
   ```sql
   create function presence_fill_room() returns trigger language plpgsql as $$
   begin
     if new.seat_id is null then
       return new;
     end if;
     if tg_op = 'INSERT' then
       if new.room_id is null then
         select s.room_id into new.room_id from seats s where s.org_id = new.org_id and s.id = new.seat_id;
       end if;
     elsif new.seat_id is distinct from old.seat_id and new.room_id is not distinct from old.room_id then
       select s.room_id into new.room_id from seats s where s.org_id = new.org_id and s.id = new.seat_id;
     end if;
     return new;
   end $$;
   create trigger presence_fill_room_trg before insert or update of seat_id on presence
     for each row execute function presence_fill_room();
   ```
   Rule: fill only. An explicit `room_id` (insert) or an explicit room change together with a seat change (update) is
   left as given, so a mismatch reaches the composite FK. An unknown or other-org seat leaves `room_id` null (a
   `select into` with no row assigns null), and step 9 rejects it.
6. Backfill: `update presence p set room_id = s.room_id from seats s where s.org_id = p.org_id and s.id = p.seat_id
   and p.room_id is null;` (does not fire the trigger: `seat_id` is not in the SET list).
7. `alter table presence add constraint presence_room_fkey foreign key (org_id, room_id) references rooms (org_id, id)
   on delete cascade;` (target `rooms_org_id_key`, init.sql:74, exists).
8. `alter table presence drop constraint presence_seat_fkey;` then `alter table presence add constraint
   presence_seat_room_fkey foreign key (org_id, seat_id, room_id) references seats (org_id, id, room_id) on delete
   cascade;`
9. `alter table presence add constraint presence_seat_room_check check (seat_id is null or room_id is not null);`
   (closes MATCH SIMPLE trap: a seat with a null room would skip the composite FK).
10. `alter table presence alter column seat_id drop not null;`
11. `create index presence_org_room_date_idx on presence (org_id, room_id, work_date);` (keep
    `presence_org_seat_date_idx`, the previous image uses it).

Not in this migration (SIM-230 contract): `room_id` not null, dropping the trigger and function, dropping
`presence_seat_room_check` (redundant once `room_id` is not null).

Downgrade: none (forward-only). Rollback = previous image, which works on this schema (see Approach step 4). If the
feature is withdrawn, a later migration drops the trigger, function, index, constraints and columns, after deleting
seatless rows and restoring `presence_seat_fkey` and `seat_id` not null.

Lock impact (small tables): steps 3, 7, 8 take brief SHARE ROW EXCLUSIVE / ACCESS EXCLUSIVE locks on `seats`, `rooms`,
`presence` and validate by scan; step 6 row-locks `presence`. `lock_timeout` turns a stuck lock into a failed deploy,
not a stall. Plain (not NOT VALID + VALIDATE) is fine (ticket technical notes, architect consult).

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `scripts/schema-check.mjs` › "1 stage 9: presence rows before lobby_expand get room_id from their seat" (stage 9: apply files `< "20261217120000"` into `stageDir` as stage 8 does; insert an org with a member, two rooms, a seat in each and two presence rows on different work dates, plus a second org with one row; after the final run every row's `room_id` equals its seat's `room_id`) | AC2 |
| `scripts/schema-check.mjs` › "1 later run applies lobby_expand" | AC1 |
| `scripts/schema-check.mjs` › "14 rooms.lobby is boolean not null default false; existing rooms read false" (stage 9 rooms) | scope: `rooms.lobby` |
| `scripts/schema-check.mjs` › "14 presence.room_id exists and is nullable; presence.seat_id is nullable" | scope |
| `scripts/schema-check.mjs` › "14 constraints present: seats_org_id_room_key, presence_room_fkey, presence_seat_room_fkey (on delete cascade), presence_seat_room_check; presence_seat_fkey gone" (`pg_constraint` by `conrelid`/`conname`, `confdeltype = 'c'`) | scope |
| `scripts/schema-check.mjs` › "14 trigger presence_fill_room_trg is a before insert or update of seat_id row trigger" (`pg_trigger` by `tgrelid` and `tgname`, not internal) | scope, OQ-290 |
| `scripts/schema-check.mjs` › "14 index presence_org_room_date_idx on (org_id, room_id, work_date); presence_org_seat_date_idx kept" | scope |
| `scripts/schema-check.mjs` › "14 no presence row with a seat has a room_id other than its seat's room" | AC2 |
| `scripts/schema-check.mjs` › case 1667-1670 renamed "14 cross-org seat refused (23514 presence_seat_room_check)" and expects `"23514", "presence_seat_room_check"` | Trap 1 (see Questions) |
| `scripts/schema-check.mjs` › "14 seat delete cascades presence" (existing, 1671-1681) unchanged and green | AC5 |
| `presence-schema.db.test.ts` › "insert without room_id gets the seat's room" | AC3 |
| `presence-schema.db.test.ts` › "update of seat_id only moves room_id to the new seat's room (R1 -> R2), and back" | AC3 |
| `presence-schema.db.test.ts` › "checkIn, reopen in another room and moveSeat (current server code) write room_id" (use `checkIn`/`moveSeat` from `./presence` with the `world()` shape of `presence.db.test.ts:40-52`) | AC1, AC3 |
| `presence-schema.db.test.ts` › "insert with a mismatched room_id -> 23503 presence_seat_room_fkey" | AC4 |
| `presence-schema.db.test.ts` › "update of seat_id and room_id to a mismatched pair -> 23503 presence_seat_room_fkey" | AC4 |
| `presence-schema.db.test.ts` › "insert with a seat of another org -> 23514 presence_seat_room_check; with another org's room and no seat -> 23503 presence_room_fkey" | R6, Trap 1 |
| `presence-schema.db.test.ts` › "deleting a seat cascades its presence rows" | AC5 |
| `presence-schema.db.test.ts` › "deleting a seatless room cascades its seatless presence rows" (room with no seats, deleted by raw SQL; `seats_room_fkey` is restrict) | AC5 |
| `presence-schema.db.test.ts` › "seatless row with a valid room_id inserts; the trigger leaves it unchanged" | AC6 |
| `presence-schema.db.test.ts` › "seatless row with a null room_id is accepted until SIM-230 (pinned)" | documents the expand window |
| `presence-schema.db.test.ts` › "a new room reads lobby = false" | scope |

No Vitest unit tests: no new pure logic (no app code). The ticket's generic "Unit" and "Manual: check-in view in dev
with a lobby room" lines do not apply to this schema-only slice (lobby UI is SIM-229); recorded under Assumptions.

## Approach
1. Write the migration exactly in the order of *Data model / migration*, with the header comment documenting the
   trigger contract (fill-only, when it fires, dropped by SIM-230) and the previous-image analysis. R2: expand-only,
   forward-only, no applied migration edited.
2. Add the README entry in the house style: file name, IDs (SIM-226, PRE-16, D216, OQ-290), the columns/constraints/
   trigger/index, "Expand-only (R2): previous image ...", "Rollback note: forward-only; ...".
3. Update `scripts/schema-check.mjs`: stage 9 (copy pattern of stage 8, lines 335-344; constant
   `LOBBY_EXPAND_VERSION = "20261217120000"`; raw inserts for members/rooms/seats/presence, seat columns as in the
   existing seed helper `seedRows`), add `stage9Lines` to `laterOnly`, then the new section-14 cases and the changed
   cross-org seat case.
4. Previous image (verify by running the existing suite, no code change): `presence.ts:167` plain insert without
   `room_id` -> insert trigger fills it; `presence.ts:157` reopen and `:423` move `set seat_id` -> update trigger fills
   it; `end.ts:40` and `presence.ts:348/469` do not touch `seat_id`; reads join through the seat and ignore `room_id`;
   nothing reads `rooms.lobby`; no `select *` consumer breaks on extra columns (tests that `select *` use
   `toMatchObject`). Nothing updates `seats.room_id` (grep: no `update seats ... set room_id` in `src/`), so the
   composite FK (no ON UPDATE action) never blocks app code. `deleteRoom` (`rooms.ts:326-327`) deletes seats then the
   room; both FKs cascade.
5. Write `presence-schema.db.test.ts` with raw SQL on the test pool (fixtures `newOrg`, `addRoom`, `addSeat`,
   `addMember`, `assertTestDb`, `testPool` from `@/test/db/fixtures`), asserting `code` and `constraint` on refusals.
6. Run `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test`, `pnpm migrate:smoke`, `pnpm test:db`,
   `pnpm schema:check` (local Postgres via `compose.dev.yml`).

Rules: R1 n/a (test file only under `src/server`; test files are exempt from `import "server-only"`). R2 as above.
R6: both new FKs are composite with `org_id`, so a row can never point at another org's room or seat. R3/R7 n/a.
R4: no app read/write of `room_id`/`lobby` (SIM-227/228). R5: every AC has a DB or schema-check case.

## Specialist input used
`consult-database-optimizer.md`:
- Adopted: DDL order 1-10, `lock_timeout` first, trigger before backfill, fill-only trigger rules (fixes Trap 2),
  backfill as one statement, keep `presence_org_seat_date_idx`, new unique `seats_org_id_room_key`.
- Adopted: `presence_seat_room_check` (fixes Trap 1); listed in Questions because the ticket did not name it.
- Adopted: test list for `schema-check.mjs` and the DB tests, incl. pinning "seatless + null room allowed until SIM-230".
- Adapted: DB tests go in a new `presence-schema.db.test.ts` instead of `presence.db.test.ts` (hotspot with SIM-227);
  backfill verified by a staged schema-check run (rows exist before the migration), not only by a post-run query.
- Adopted: README entry with the rollback note.
- Open questions 1 and 2: carried below with the consult's recommendations as defaults.

## Assumptions
- The migrator wraps each file in one transaction (as every migration since `20261201150000` with `set local
  lock_timeout` assumes), so a failure leaves the schema unchanged.
- Spec §4 Presence lists "a constraint tying seat and room" as an example contract step; the ticket brings it forward
  into expand. This is safe because the trigger fills `room_id` for every previous-image write, so the previous image
  never trips it. Not a conflict worth stopping for; noted for Ming.
- The ticket's generic test plan lines "Unit: Vitest for new pure logic" and "Manual: check-in view in dev with a lobby
  room and a seatless member" do not apply: this ticket adds no logic or UI, and no code can create a lobby check-in
  yet. They belong to SIM-227/SIM-229.
- Hotspots: no open ticket (`IN_PROGRESS`/`REVIEW`/`DONE`) edits these files; SIM-225 (DONE) is UI-only. SIM-227/228/230
  (BACKLOG) will edit `scripts/schema-check.mjs`, `db/migrations/README.md` and presence code after this merges.
- Production presence is small (one row per member per day), so plain backfill and FK validation are fine (architect
  consult 2026-12-17, ticket technical notes).

## Blocking questions
None that stop the plan. For the batch approval round (the plan follows each default unless Ming says otherwise):
1. **Cross-org or unknown seat error code.** With the fill-only trigger, such a seat leaves `room_id` null and the new
   `presence_seat_room_check` rejects it with **23514**, not today's 23503 `presence_seat_fkey`. No app code maps a
   presence 23503 (grep), so nothing user-visible changes. Default: accept 23514. Alternative: the trigger raises
   `foreign_key_violation` (23503) when the seat is not found.
2. **Extra constraint `presence_seat_room_check (seat_id is null or room_id is not null)`**, not listed in the ticket.
   Needed so a seat row can never skip the composite FK (MATCH SIMPLE passes when `room_id` is null); SIM-230 makes it
   redundant with `room_id` not null. Default: add it.
3. **Mismatched explicit `room_id` on insert**: rejected by the composite FK (23503 `presence_seat_room_fkey`), not by
   the trigger. Default: the FK does it (the trigger stays fill-only).

## Split proposal
None (about 60 lines of SQL, 15 lines of README, ~150 lines of schema-check, ~200 lines of DB tests).
