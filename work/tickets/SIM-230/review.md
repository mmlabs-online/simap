# Review — SIM-230

## Attempt 1 — 2026-12-17
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0. "All matched files use the correct format" (2685 files).
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: exit 0. "check-layers: 2560 files, no violations".
- `pnpm test` (full): exit 0. "Test Files 1009 passed | 1 skipped (1010); Tests 10765 passed | 7 skipped (10772)".
- `pnpm build`: exit 0.
- DB checks on a local PG 16 cluster (started for this review, temporary superuser role and database; both dropped and
  the cluster stopped afterwards; the pre-existing `simap` database was not touched):
  - `pnpm migrate` on a fresh database: exit 0. The last lines are `applied 20261217190000_lobby_contract_check` and
    `applied 20261217190100_lobby_contract`. A second run prints "up to date".
  - Catalog after migrate: `presence.room_id` is_nullable `NO`; 0 non-internal triggers on `presence`;
    `presence_seat_room_check` and `presence_room_not_null_check` gone; `presence_room_fkey` and `presence_seat_room_fkey`
    present; indexes `presence_org_room_date_idx`, `presence_org_seat_date_idx`, `presence_org_member_date_key`,
    `presence_org_id_key` and `presence_pkey` all present (no index dropped).
  - Pre-check, scripted: in a rolled-back transaction I restored the pre-contract shape, inserted a pre-existing row with
    a null `room_id`, then ran file 1 and file 2 verbatim. Result: `ERROR: 55000: SIM-230: presence rows with null
    room_id`. After the rollback the table was unchanged.
  - `pnpm schema:check`: exit 0, "schema check ok". The new lines pass: "1 later run applies lobby_contract_check,
    lobby_contract", "14 cross-org seat refused (23502 room_id not null)", "14 cross-org seat with an own-org room
    refused (23503 presence_seat_room_fkey)", "14 presence insert without room_id refused (23502)" and "14 trigger
    presence_fill_room_trg and function presence_fill_room gone".
  - `pnpm migrate:smoke`: exit 0, "migrate smoke ok".
  - `pnpm test:db` (full): exit 0. "Test Files 95 passed (95); Tests 1592 passed (1592)". This matches impl-log.
- impl-log vs my run: no mismatch. impl-log did not record `pnpm test` or `pnpm build` (see Nits). I ran both and they
  are green.

### Acceptance criteria
- [x] AC1 Runs only after an image with SIM-228 is live. Evidence:
  - The plan records the precondition (release/0.5.4, deployment 8636149748), and the ticket Notes hold Ming's "đã release".
  - I verified `origin/release/0.5.4`: every presence write in `src/server/**` (non-test) sets `room_id` or keeps it
    valid. `presence.ts:189` (reopen) sets `room_id = $6`; `presence.ts:199` (insert) sets `room_id` from `$7`;
    `presence.ts:544` (move room) sets `room_id = $3`; `presence.ts:664` (moveSeat) is seat-only, but `decideMove`
    (`src/lib/presence/rules.ts:102`, the same in 0.5.4) refuses unless `t.roomId === i.active.roomId`, so the
    composite FK holds without the trigger. The other presence updates (`end.ts:41` and `presence.ts:589` checkout,
    `presence.ts:710` status) do not touch `seat_id` or `room_id`. `db/seed-dev.js` has no presence writes.
  - Migration header `20261217190100_lobby_contract.sql:1-10` names the previous image (0.5.4 or later) and the
    rollback note. The 55000 pre-check works (scripted run above).
- [x] AC2 Presence insert without `room_id` is rejected. Evidence: `presence-schema.db.test.ts` › "insert without
  room_id -> 23502 not null on room_id" and "seatless row with a null room_id -> 23502" (green in the full `test:db`);
  schema:check "14 presence insert without room_id refused (23502)".
- [x] AC3 Trigger gone; schema check updated. Evidence: `presence-schema.db.test.ts` › "contract: room_id not null;
  fill trigger, presence_fill_room() and presence_seat_room_check gone; FKs and both indexes kept"; schema:check 14a
  lines listed above; catalog query above.
- [x] AC4 Current-image tests pass on the contracted schema. Evidence: full `pnpm test:db` 1592/1592 on the migrated
  schema, including the 9 updated fixtures and `presence-schema.db.test.ts` › "checkIn, reopen in another room and
  moveSeat write room_id"; `pnpm test`, typecheck, check:layers, format:check and build are all green.

Ming verification after merge (from plan.md, for the PR body):
1. Before the release that carries this migration, run `select count(*) from presence where room_id is null;` on
   production. It must be 0. Otherwise do not release.
2. Confirm that production still runs 0.5.4 or later at release time.
3. Rollback: never roll the app back below 0.5.4 after this migration. The undo is a new forward migration (recreate
   `presence_fill_room()` and its trigger from `20261217120000_lobby_expand.sql:27-43`, then drop not null).
4. After the deploy, check in, move seat, move room and check out once in production.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R2: two new forward-only files; no applied migration edited (`git diff --name-status` shows only `A` for the two SQL
  files plus an append to `README.md`). Expand (SIM-226) then contract. The previous image 0.5.4 keeps working (writers
  verified above). Locks: `set local lock_timeout = '5s'` in both files. The NOT VALID add is in its own file. VALIDATE
  scans under SHARE UPDATE EXCLUSIVE before `set not null` takes ACCESS EXCLUSIVE, and `set not null` skips its scan
  (PG12+). The function is dropped without CASCADE. No index is dropped: `presence_org_seat_date_idx` is kept per the
  ticket's "only if nothing uses it" (`end.ts:75` filters on `p.seat_id`).
- R4: every changed file is in the plan's file table. `ticket.md` changes only state. No product code changed.
- R5: green checks; the new constraints have DB tests and schema-check lines.
- R1, R3, R6 and R7 are untouched.

### Blockers from review agents
None.

### Nits (do not block)
- `presence-schema.db.test.ts` contract test: `count("pg_trigger where tgrelid = 'presence'::regclass and not
  tgisinternal") === 0` asserts that presence has no triggers at all. A future unrelated trigger would break it. Filtering
  by `tgname = 'presence_fill_room_trg'` (as schema-check does) would be narrower. The `information_schema.columns`
  queries also do not filter by `table_schema`, and one uses `column_name in ('room_id') ` where `=` would do.
- impl-log records `build: not run` and `test: see final run …`. Record the actual summaries next time.
- schema:check does not assert that `presence_room_not_null_check` is gone (the DB test does).

### Follow-ups (out of scope)
- None. The GAME-048 rebase conflict that the plan expected does not arise: `origin/main` already holds
  `20261217180000_wardrobe_pets_boys` and this branch is based on it, so `…190000` and `…190100` sort after it.
