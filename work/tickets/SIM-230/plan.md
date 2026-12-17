Status: READY

# Plan — SIM-230: Lobby contract migration: presence.room_id not null, drop the trigger

## Scope summary
- `docs/spec-v1.md` PRE-16 *Data* (D216), lines 2544–2548: "Presence gains `room` (§4): expand migration adds the
  column, backfills it from each row's seat's room and makes `seat` optional; every read of the check-in's room uses
  `room`. The previous image keeps working on the expanded schema (it never writes a seatless row). Contract steps
  (constraints, dropping reads through the seat) follow in a later migration (R2)."
- `docs/spec-v1.md` OQ-290, line 5033 (accepted 2026-12-17): "the expand migration adds a `before insert or update of
  seat_id` trigger on Presence that sets `room` from the seat's room when a seat is given, so the previous image's
  inserts, reopens and moves keep `room` correct; the contract migration (one release after the lobby API) drops the
  trigger and makes `room` not null."
- `work/decisions.md` D216 (5): "Presence gains `room` by an expand migration (add, backfill from the seat's room, `seat`
  optional; room read from `room`); contract later (R2)." D3: "forward-only, checksummed, expand/contract".
- CLAUDE.md R2: "Every schema change ships with a reviewed forward-only SQL migration (… expand then contract, so the
  previous image keeps working); never edit an applied migration (D3)."
- The expand migration header names this cleanup (`db/migrations/20261217120000_lobby_expand.sql:14-15`): "SIM-230
  (contract) drops the trigger and function, makes room_id not null and drops presence_seat_room_check."
- "Dropping reads through the seat" is already done: every presence read joins `rooms` on `p.room_id`
  (`src/server/presence/sql.ts:8-10`, `read.ts:37`, `positions.ts:98`, `end.ts:97`, `disable.ts:37`). Nothing to change.

**Precondition (AC1), recorded here:** release/0.5.4 is live in production (deployment 8636149748, success
2026-12-17 15:09 UTC). It contains SIM-228 (#517) and the later lobby tickets, so every running writer sets `room_id`
(`presence.ts:189` reopen, `:199` insert, `:544` move room). Ming: "đã release" (ticket Notes, 2026-12-17).

**moveSeat (consult open question 1): resolved. It moves only within one room, so the server needs no change.**
- `presence.ts:664` (`update presence set seat_id = $3 …`) runs only when `decideMove` returns `"move"` (`presence.ts:654-660`).
- `decideMove` (`src/lib/presence/rules.ts:95-104`) returns `"refuse_not_yours"` unless `t.roomId === i.active.roomId`
  (line 102). `i.active` is `ref(active)`, and its `roomId` is the presence row's own `room_id` (`presence.ts:88-89`).
- The target seat's `room_id` comes from a row read `for share` in the same transaction (`presence.ts:631-636, 650`).
  Nothing in `src/server` updates `seats.room_id` (grep), and the composite FK has no ON UPDATE action, so such an
  update would fail anyway.
- Existing tests pin the behaviour: `src/lib/presence/rules.test.ts:42-46` ("… other room are refused") and
  `presence-schema.db.test.ts:85-87` (moveSeat inside R2 keeps `room_id = r2`).
- After the contract, the seat-only update therefore always writes a seat in the row's current room. The composite FK
  `presence_seat_room_fkey` holds without the trigger.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Runs only after an image with SIM-228 is live in production (recorded in the plan; Ming confirms). | The precondition paragraph above. The migration header states that the previous image is 0.5.4 or later. Ming has confirmed "đã release". The production null-count pre-check is under *Ming verification*. File 2 also refuses to run while a null `room_id` exists (55000) and rolls back. |
| 2 | After the migration a presence insert without `room_id` is rejected (DB test). | `pnpm test:db src/server/presence/presence-schema.db.test.ts` › "insert without room_id -> 23502 not null on room_id" and "seatless row with a null room_id -> 23502". `pnpm schema:check` line "14 presence insert without room_id refused (23502)". |
| 3 | The trigger no longer exists; schema check updated. | `presence-schema.db.test.ts` › "contract: room_id not null; fill trigger, presence_fill_room() and presence_seat_room_check gone; FKs and both indexes kept". `pnpm schema:check` 14a lines (listed below) are green, including "1 later run applies lobby_contract_check, lobby_contract". |
| 4 | Current-image tests pass against the contracted schema. | `pnpm test:db` is fully green (CI). This covers every fixture listed below, which now inserts `room_id`, plus `presence.db.test.ts`, `move-room.db.test.ts`, `lobby-read.db.test.ts`, `lobby-flag.db.test.ts` and `positions.db.test.ts`. Run `pnpm test`, `pnpm typecheck && pnpm check:layers`, `pnpm format:check` and `pnpm build` as well. Run `pnpm migrate` and then `pnpm schema:check` on a local DB. |

## Ming verification after merge
1. **Before the release that carries this migration**, run on production
   `select count(*) from presence where room_id is null;`. It must be `0`. If it is not, do not release; tell the
   orchestrator. File 2 would also refuse with 55000 and roll back, so the failure is safe, but the deploy would fail.
2. Confirm that production still runs 0.5.4 or later at release time. This is already recorded: deployment 8636149748.
3. **Rollback note:** after this migration, never roll the app back to an image below 0.5.4. Older images omit
   `room_id`, so their check-ins and moves fail with 23502 (HTTP 500). Rolling back to 0.5.4 or later is safe. The
   only undo is a new forward migration that recreates `presence_fill_room()` and its trigger (bodies at
   `20261217120000_lobby_expand.sql:27-43`) and runs `alter table presence alter column room_id drop not null`.
4. After the deploy, check in, move seat, move room and check out once in production. All four should work as before.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261217190000_lobby_contract_check.sql` (new) | `set local lock_timeout = '5s'`; add `presence_room_not_null_check check (room_id is not null) not valid`. Header comment: what the file does and why it is split. | AC2, scope bullet 1 (NOT VALID in its own file, so no scan runs under ACCESS EXCLUSIVE; precedent SIM-202 / SIM-119.6d) | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/20261217190100_lobby_contract.sql` (new) | Header: SIM-230 contract of SIM-226 (PRE-16, D216, OQ-290, R2). States that the previous image is 0.5.4 or later and writes `room_id` on every path, that `moveSeat` moves only within a room, and the rollback note. Body: `lock_timeout`; a null pre-check `do` block (55000); `validate constraint`; `set not null`; drop `presence_room_not_null_check`; drop `presence_seat_room_check`; `drop trigger presence_fill_room_trg on presence`; `drop function presence_fill_room()` (no CASCADE). Keeps both indexes and both FKs. | AC2, AC3, scope bullets 1–3; OQ-290 cleanup named in the expand header | **Yes** |
| `db/migrations/README.md` | Append a "Lobby contract (SIM-230 …)" entry after the Lobby expand entry (line 479-489). The entry covers both files and why there are two, what is dropped, what is kept (`presence_org_seat_date_idx` and why), the previous image (0.5.4 or later), and the rollback note. | R2 documentation convention | No (`.md`; the folder is High through `db/migrations/**`, so treat it as **Yes**) |
| `scripts/schema-check.mjs` | (a) `pIns` (l.1845-1863): add `room_id` as `(select s.room_id from seats s where s.org_id = $1 and s.id = $3)`. (b) l.1919-1922: the cross-org seat check becomes "14 cross-org seat refused (23502 room_id not null)" (`refused(…, "23502")`). (c) Add "14 cross-org seat with an own-org room refused (23503 presence_seat_room_fkey)", a direct insert with `seat = b14.uid("6", 11)` and room = seatA's room. (d) 14a l.1948-1953: room_id is_nullable `NO`, seat_id still `YES`. (e) l.1954-1966: `presence_seat_room_check` is gone (`=== undefined`); the others are still present. (f) l.1967-1974: replace the trigger-shape check with "14 trigger presence_fill_room_trg and function presence_fill_room gone" (`pg_trigger` 0 rows and `pg_proc where proname = 'presence_fill_room'` 0 rows). (g) Add "14 presence insert without room_id refused (23502)". (h) Next to l.646-649, add "1 later run applies lobby_contract_check, lobby_contract". **Leave l.436 (stage 9) unchanged:** it runs before the expand, when `room_id` does not exist yet. The consult listed it by mistake. Keep the index and mismatched-room checks (l.1975-1992). | AC3 | No |
| `src/server/presence/presence-schema.db.test.ts` | Rewrite for the contracted schema (see *Tests to write*). Header comment l.6 changes to "SIM-226 expand + SIM-230 contract". `failure` also returns `column`. | AC2, AC3 | No |
| `src/server/chat/chat.db.test.ts` (l.45-46) | Add `room_id` to the insert: `(select room_id from seats where org_id = $1 and id = $3)`. | AC4 (23502 otherwise) | No |
| `src/server/lottery/buy.db.test.ts` (l.94-96) | Same, or pass `room` (in scope at l.90) as an explicit `room_id`. | AC4 | No |
| `src/server/music/lounge-drop.db.test.ts` (l.81-83) | Same (`room` in scope at l.77). | AC4 | No |
| `src/server/music/lounge-skip.db.test.ts` (l.76-78) | Same (`room` in scope at l.72). | AC4 | No |
| `src/server/music/lounge-upload.db.test.ts` (l.48-50) | Same (`roomId` in scope). | AC4 | No |
| `src/server/music/lounge.db.test.ts` (l.56-58) | Same (`roomId` in scope). | AC4 | No |
| `src/server/positions/positions.db.test.ts` (l.37-39, `checkIn` helper) | Same, using the scalar subquery (the helper has no room argument). The seat-only updates at l.224 and l.365 move `s1 → s2`, both in R1 (l.70-71), so they stay valid. | AC4 | No |
| `src/server/presence/lobby-read.db.test.ts` (l.94-96, `seated`) | Same (scalar subquery). | AC4 | No |
| `src/server/rooms/disable.db.test.ts` (l.67-69) | Same (scalar subquery, or the room of `seat1`). | AC4 | No |

Implementer's choice per file: use an explicit room variable when one is in scope, otherwise use the scalar subquery
`(select room_id from seats where org_id = $1 and id = <seat param>)`. Both keep the fixtures' behaviour.
No product code (`src/server/**` non-test, `src/lib/**`, `src/app/**`, `src/ui/**`) changes.

## Data model / migration
Table `presence` (org data, R6 unaffected):
- `room_id uuid` changes from nullable to **NOT NULL**. There is no default.
- Dropped: the `presence_seat_room_check (seat_id is null or room_id is not null)` constraint, the `presence_fill_room_trg`
  trigger and the `presence_fill_room()` function. The temporary `presence_room_not_null_check` is added in file 1 and
  dropped in file 2.
- Kept unchanged:
  - `presence_room_fkey (org_id, room_id)` on delete cascade.
  - `presence_seat_room_fkey (org_id, seat_id, room_id)` on delete cascade.
  - `seats_org_id_room_key`.
  - `presence_org_room_date_idx`.
  - `presence_org_seat_date_idx`, which is still used by `end.ts:75` (`endPresenceForSeat`) and is the only index with
    the `(org_id, seat_id)` prefix that the seat-delete cascade through `presence_seat_room_fkey` needs. Per the
    ticket's "only if nothing uses it", it stays.
  - `seat_id` stays nullable.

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
- Each file runs in one transaction, and the migrator refuses `begin`/`commit`.
- VALIDATE takes SHARE UPDATE EXCLUSIVE and scans the table. SET NOT NULL then skips its scan, because a validated
  `is not null` check exists (PG12+).
- Downgrade: none (forward-only, D3). The undo path is in *Ming verification* step 3.
- Previous image (R2): 0.5.4 or later writes `room_id` on every insert and update path (`presence.ts:189, 199, 544`).
  `moveSeat` changes only `seat_id` within the same room (see above), so the composite FK holds.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `presence-schema.db.test.ts` › "insert without room_id -> 23502 not null on room_id" (replaces l.54-58, uses the `room === undefined` path) | AC2 |
| `presence-schema.db.test.ts` › "seatless row with a null room_id -> 23502" (replaces the pinned test at l.147-151) | AC2 |
| `presence-schema.db.test.ts` › "seat-only update within the room keeps room_id; to a seat in another room -> 23503 presence_seat_room_fkey" (replaces l.60-67; adds a second R1 seat `s1b`, inserts with `(s1, r1)`, updates `seat_id = s1b` and expects room r1, then updates `seat_id = s2` and expects 23503) | AC3, the contract without the trigger, and the moveSeat invariant |
| `presence-schema.db.test.ts` › "checkIn, reopen in another room and moveSeat write room_id" (l.69-88, kept; the title drops "(current server code)") | AC4 |
| `presence-schema.db.test.ts` › "insert with a seat of another org and an own room -> 23503 presence_seat_room_fkey; another org's room and no seat -> 23503 presence_room_fkey" (replaces l.109-120; the first case is `insertPresence(w, other.s1, w.r1)`) | AC3 (the coverage of the dropped check moves to the FK) |
| `presence-schema.db.test.ts` › "contract: room_id not null; fill trigger, presence_fill_room() and presence_seat_room_check gone; FKs and both indexes kept" (new; checks `information_schema.columns`, `pg_trigger`, `pg_proc`, `pg_constraint` and `pg_indexes`) | AC3 |
| `presence-schema.db.test.ts`: the mismatched insert (l.90-96), the mismatched pair update (l.98-107), the seat-delete cascade (l.122-127), the lobby room cascade, the seatless valid row (title drops "the trigger leaves it unchanged") and lobby = false. Each `insertPresence(w, w.s1)` gains `w.r1`. | AC4 (unchanged behaviour) |
| `scripts/schema-check.mjs` lines (a)–(h) in the file table | AC3, AC2 |
| Fixture updates in the 9 listed DB test files: no new cases; existing suites green | AC4 |

No unit (Vitest) test: there is no new pure logic. `rules.test.ts:42-46` already pins the moveSeat room guard.

## Approach
1. Write the two migration files exactly as above, with header comments in the expand file's style: purpose, the
   previous image, why there are two files, and the rollback note.
2. Append the README entry.
3. Update the fixtures in the 9 DB test files (insert `room_id`). Run `pnpm test:db` on the pre-contract schema
   first. It should be green, since giving `room_id` is valid before the contract too. Then apply the migrations.
4. Rewrite `presence-schema.db.test.ts` as described in *Tests to write*.
5. Update `scripts/schema-check.mjs` (a)–(h). Run `pnpm migrate` and then `pnpm schema:check` on the local compose DB.
   Stage 9 covers the path where pre-expand rows are backfilled and the contract then validates.
6. Run the checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` and `pnpm test:db`.

Rules:
- R2: two forward-only files, no applied migration edited, expand then contract (the previous image is 0.5.4 or later).
- R1, R3, R6 and R7: untouched, because no product code changes.
- R4: the plan is limited to the ticket scope plus the `presence_seat_room_check` drop that OQ-290 and the expand
  header name.
- R5: tests are listed above.

## Specialist input used
`consult-database-optimizer.md`:
- Adopted:
  - Item 1, the two-file split (open question 2, default: two).
  - Item 2, the pre-check and the null-count step for Ming.
  - Item 3, drop the trigger and function without CASCADE.
  - Item 4, drop `presence_seat_room_check` (open question 3, default: yes).
  - Item 5, keep `presence_org_seat_date_idx`.
  - Item 6, the list of fixtures and schema-check lines.
  - Item 7, the rollback note.
  - The SQL outline, verbatim.
- Corrected: item 6 lists `scripts/schema-check.mjs:436`. That insert runs in stage 9 before `lobby_expand`
  (l.400-409), when `room_id` does not exist, so it must stay as it is.
- Corrected: the "seat of another org" case. With `pIns` resolving the room inside the row's own org, it yields 23502.
  The 23503 composite-FK case is a separate line or test that gives an own-org room, so the reported constraint is
  deterministic (`presence_room_fkey` then passes).
- Open question 1 is resolved: moveSeat moves only within a room (evidence above). No server change.

## Assumptions
- The production null count is 0, based on the consult's item 2 reasoning. Ming checks it (step 1). File 2 fails safe
  if it is not.
- No production writer of `presence` exists outside this repo's `src` (consult risk; the grep found none, including
  `seed:dev`).
- Hotspots:
  - GAME-048 (DONE, PR open) added `20261217180000_wardrobe_pets_boys.sql`, a README entry and the schema-check line
    "1 later run applies wardrobe_pets_boys" (l.668-669).
  - This plan edits the same two files (`db/migrations/README.md`, `scripts/schema-check.mjs`). Expect a rebase
    conflict at the append points. The new versions (`…190000`, `…190100`) sort after `…180000`.
- `lock_timeout = '5s'` can fail the deploy if a long transaction holds `presence`. Re-running `migrate` is safe
  because each file is atomic and file 1 is recorded once it has applied.

## Blocking questions
None.

## Split proposal
None. About 150–250 changed lines, mostly test fixtures and schema-check.
