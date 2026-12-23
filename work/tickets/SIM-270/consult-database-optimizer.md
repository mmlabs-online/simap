## SIM-270 DB consult (read-only; nothing run or edited, so plans and timings are reasoned from the code, not measured)

All paths are under `/home/user/simap/`.

### Findings

**Counting openings**
- Every successful open is one `pet_battles` row (`src/server/pet-battle/challenge.ts:203-211`). Cancel, expiry and accept-time cancel only update `status`/`ended_at` (`challenge.ts:244-254`, `:332-340`, `settle.ts:41-49`). Accepted rows go `running` then `finished` (`challenge.ts:354-361`, `store.ts:175-181`).
- I found no `delete from pet_battles` and no member delete in non-test server code. A count of rows by `opened_at` therefore covers all outcomes. Refused opens write no row and do not count.
- No existing index fits. `pet_battles_open_request_key (org_id, challenger_id, open_request_id)` would read the member's whole history. `pet_battles_org_challenger_started_idx` is partial on `started_at is not null` (`db/migrations/20261223120000_pet_battles.sql:84-85`), so it misses cancelled and expired rows.
- The existing lock makes a count race-free per (org, member). The `for no key update` on the own member row is the first statement (`challenge.ts:176-181`), and `withTx` uses a plain `begin` (`src/server/db/tx.ts:13`). Under READ COMMITTED, a second open waits, and its later count statement sees the first insert. The count must be its own statement after the lock. `opened_at` is the DB clock read under that lock (`challenge.ts:189,210`).

**Recent finished matches**
- The history query (`read.ts:76-79`) has no suitable index. The live query (`read.ts:68-69`) is already served by `pet_battles_org_room_live_key`.
- On the other hot queries:
  - `stakedToday` (`store.ts:227-230`) has its two partial indexes.
  - The settle probe (`settle.ts:32-36,95`) can use the live index.
  - `inBattle` and the rounds reads use primary keys.
  - `readMyBattle` (`read.ts:132-134`) can only BitmapOr the member's whole history through the two unique keys, then sort. It grows per member, not per room. This ticket does not cover it; make it a follow-up if wanted.

**Migrator**
- Each file runs in `begin`/`commit` with `lock_timeout` 10s and `statement_timeout` 5min, and transaction control is refused (`db/migrator.js:181-187,264-279`). `CONCURRENTLY` is not possible.

**Existing tests and checks that this change breaks**
- `challenge.db.test.ts:654` and `:666` open again with the same member almost at once, and `:575-577` probably does too. These would get 429.
- Ended rows cannot be backdated: any UPDATE on them raises 55000 from `pet_battles_sync_fighters` (migration `:127-133`).
- `scripts/schema-check.mjs:8144-8196` asserts the exact list of pet_battle constraint and `_idx` names. New indexes must be added there.

### Recommendations

1. **Count in the database, not in process (AC 1-3).** It survives restarts, gets replay and rollback right for free, and is already serialised by the lock.
   ```sql
   select opened_at from pet_battles
   where org_id = $1 and challenger_id = $2 and opened_at > $3   -- $3 = now - 10 min
   order by opened_at desc limit 10
   ```
   - Run it right after the replay return (`challenge.ts:185`), moving `dbNow` up.
   - Decide in a pure function like `decideImageRate` (`src/lib/chat/rate.ts:42-52`). Refuse if `now - newest < 3000`, or if there are 10 rows in the window.
   - When both apply, `Retry-After` is the larger wait, in whole seconds, at least 1. Do not copy the short-circuit order of `decideChatRate`.
   - Return the refusal normally. Set the header in `battleResponse` (`src/server/pet-battle/respond.ts:14-27`).
2. **One migration with two indexes (AC 4-5).**
   ```sql
   set local lock_timeout = '5s';
   create index pet_battles_org_challenger_opened_idx on pet_battles (org_id, challenger_id, opened_at);
   create index pet_battles_org_room_finished_idx on pet_battles (org_id, room_id, ended_at) where status = 'finished';
   ```
   - The room index is the review's suggestion and matches the query: two equalities, then range and order on `ended_at`. A backward scan gives `desc`, so no `DESC` or `INCLUDE` is needed. The literal `status = 'finished'` matches the predicate.
   - It is expand-only, and the previous image is unaffected (R2).
   - A plain `create index` takes a SHARE lock: reads continue and writes wait for the build. On an empty or small table that should be milliseconds. A lock timeout rolls the file back cleanly.
   - The version must sort after `20261223160000` and after anything on `origin/main` or in open PRs (I could not check either), e.g. `20261223170000_pet_battle_indexes.sql`. Do not edit the SIM-260 file.
3. **EXPLAIN test (AC 4).** Follow `src/server/points/ranking.db.test.ts:705-753`.
   - Export both SQL constants and test those exact strings.
   - Seed a few thousand finished rows in one room with `generate_series` (`outcome = 'draw'`, with opponent, pet, accept id and `started_at` to satisfy the checks), then `analyze pet_battles`.
   - In a transaction that is always rolled back: `set local lock_timeout`, `set local enable_seqscan = off`, drop the competing org_id-leading constraints (`pet_battles_pkey cascade`, `pet_battles_open_request_key`, `pet_battles_accept_request_key`), then `explain (format json)`.
   - For the room query, also drop `pet_battles_org_challenger_opened_idx`, which also leads with `org_id`.
   - Assert the expected `Index Name` and no `Sort` node. Do not assert costs, timings or `analyze` output.
   - As a control, also drop the target index and assert that it disappears from the plan.
4. **Tests for the limit.** Add one helper that ages a member's `opened_at`, disabling `pet_battles_sync_fighters_trg` around the update inside one transaction (test database only). Use it in the affected tests. At the boundaries, exactly 3 s and exactly 10 min are allowed; test this in the pure function, not against the DB clock. DB cases:
   - two parallel opens with different request ids leave one row;
   - a replay while limited still returns 200;
   - a second member and a second org are unaffected.
5. **Message and spec (AC 1, 6).** Add a code such as `too_many_challenges` in `src/lib/api/error.ts`, `src/ui/copy/api.ts` and `src/ui/copy/pet-battle.ts:7-50` (the sheet copy exists). The last decision row I saw is D243, so the new one is probably D244; check `origin/main`.

### Risks
- "Nothing is written and no signal is sent" holds for `openChallenge` only. The POST route runs `settleBattlesQuietly` first (`src/app/api/pet-battles/route.ts:37`), which may expire or settle overdue matches and notify. Assert the AC at service level.
- Refused opens (e.g. `arena_busy`) are not limited. They write and signal nothing, but still cost a transaction. That matches the ticket scope.
- A user who cancels to fix the stake and reopens within 3 s now sees the 429. This is intended and belongs in the spec text.
- The two indexes add a little write cost, negligible at this volume.

### Open questions
- None blocking. One choice for the planner: placing the limit right after the replay lookup, as the ticket says, means a limited caller gets 429 even when another refusal (e.g. `battles_off`) would also apply. I recommend keeping that.
