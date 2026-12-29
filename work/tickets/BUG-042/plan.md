Status: READY

# Plan — BUG-042: Chat retention DB tests fail now and then

No migration. Gate none. No High path.

## Scope summary
- ticket.md, Scope: "Fix the cause above; nothing else."
- ticket.md, 2026-12-23 note: "`delete … where id in (select … order by … limit 20 for update skip locked)` does not guarantee the limit" and "Fix idea: put the select in a `with … as materialized` clause, so it runs once."
- `docs/spec-v1.md` line 2180: "deletes the room's expired rows (bounded, as a text post) and up to 20 expired image messages of the whole org (OQ-223)". Line 2225: "Each successful POST also deletes that room's expired rows in the same transaction, bounded (about 500 rows per…".
- `docs/spec-v1.md` line 1762: "each write deletes the recipient's expired rows (bounded)".

### Root cause (confirmed by reading; the run that confirms it is the new test)
The `IN (select … limit n for update skip locked)` subquery can be the inner side of a Nested Loop Semi Join and be rescanned for each outer row. `FOR UPDATE` skips rows the same statement already deleted, so each rescan's LIMIT window moves on to further rows. It happens when statistics estimate very few rows for the org and there is no Materialize node.
- `src/server/chat/chat.ts:122-130` (`sweepRoom`, limit 500).
- `src/server/chat/images.ts:183-194` (org image sweep, limit 20).
- `src/server/notifications/write.ts:67-75` (limit 200).

The earlier guess (clock or cross-file rows) is not the cause: both tests use a fixed `NOW` and their own random org.

### Search of `src/server` for the shape
| Statement | Verdict |
|---|---|
| `chat/chat.ts:125` | In scope (ticket). |
| `chat/images.ts:186` | In scope (ticket). |
| `notifications/write.ts:70` | **Proposed in scope** (default 1): same cause, one statement, and `notifications.db.test.ts:504` asserts the same kind of limit, so it can flake the same way. |
| `push/subscriptions.ts:48` (`order by … offset N`, no `limit`, no locking) | Not affected, no follow-up. Without `FOR UPDATE`, a rescan in the same command still sees the rows that command deleted, so it returns the same set each time. |
| `presence/presence.ts:710` (`update … id in (select …)`, no limit, no locking) | Not affected (no bound to break). |
| `pet-battle/settle.ts:109`, `wardrobe/sheet.db.test.ts:147` | Not this shape (a `select`; a scalar `= (select … limit 1)` in a test). |

No other bounded delete or update was found (no `using (select`, no `update … from (select … limit)`, no `ctid`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | "The cause is found and recorded (confirmed by a repeatable run, e.g. a fixed clock or loop)." | `pnpm test:db src/server/db/bounded-delete.db.test.ts`: the control cases show the old SQL deletes more than the limit. impl-log records the run before the fix (all three product cases fail) and after it (all pass). |
| 2 | "Both tests are deterministic (pass in a loop of full runs), without skipping or loosening what they assert." | `git diff` of `chat.db.test.ts` and `chat-images.db.test.ts` is empty. Loops under *Stability runs* are recorded in impl-log with pass counts. |

## Ming verification after merge
None.

## Files to create / modify
All paths are under `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/`.

| File | Change | Required because | High path? |
|---|---|---|---|
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/src/server/chat/chat.ts` (lines 115-131) | Rewrite the delete in `sweepRoom` with a materialized CTE | cause | no |
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/src/server/chat/images.ts` (lines 182-194) | Same for the org image sweep | cause | no |
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/src/server/notifications/write.ts` (lines 67-75) | Same for the retention delete | cause (default 1) | no |
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/src/server/db/bounded-delete.db.test.ts` | New regression test | AC1, bug rule | no |
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/src/server/notifications/write.test.ts` (line 54) | New SQL shape in the regex. Still assert the table, `limit 200 for update skip locked`, and add `as materialized` | it matches `^delete from notifications` | no |
| `/home/user/simap/.claude/worktrees/batch-2026-12-29-4/src/server/rooms/rooms.test.ts` (line 380) | Match the new start of the retention statement (`/^with doomed as materialized \( ?select id from notifications/`) | it matches `^delete from notifications` | no |

If default 1 is refused, drop `write.ts`, `write.test.ts`, `rooms.test.ts` and the notifications cases.

## Data model / migration
None.

## API contract
None.

## Tests to write
File `src/server/db/bounded-delete.db.test.ts`. Write it first and run it before touching product code.

| Test (file › name) | Covers |
|---|---|
| `bounded-delete.db.test.ts` › control: the old room-sweep SQL deletes more than 500 under the forced plan | the forcing works (passes before and after) |
| same › a text post deletes exactly 500 of 600 expired rows under the forced plan; 3 expired rows of another room and a live row stay | regression, `sweepRoom` (fails before: 600) |
| same › control: the old org-sweep SQL deletes more than 20 | forcing |
| same › an image post deletes exactly 20 of 30 expired image messages; the 10 newest remain; another org is untouched; their `chat_image` rows cascaded | regression, org sweep, order, R6 (fails before: 30) |
| same › control: the old notifications SQL deletes more than 200 | forcing |
| same › a write deletes exactly 200 of 250 expired rows, the 50 newest remain | regression, notifications, order (fails before: 250) |
| same › a row locked by another transaction is skipped, not waited for, and the sweep still deletes at most the limit | `skip locked` kept: hold `select … for update` on the oldest expired row on a second client, run `sweepRoom` with `set local lock_timeout = '1s'`, assert the locked row survives and exactly 500 of the other 599 are gone |

### Forcing the bad plan (test database only)
No production setting or code path changes for this.

1. **Own pool.** `new pg.Pool({ connectionString: inject("simapTestDbUrl"), options: "-c enable_hashjoin=off -c enable_mergejoin=off -c enable_material=off -c enable_memoize=off -c enable_hashagg=off -c enable_indexscan=off -c enable_indexonlyscan=off -c enable_bitmapscan=off" })`. Call `assertTestDb` on it. The settings are per session on this pool only, so `postImageMessage` and `postMessage` run unchanged with them inside their own transactions. For `sweepRoom` and `writeNotifications`, pass a client from this pool inside `withTx`.
2. **Stale statistics.** In `beforeAll`, on the normal test pool: `alter table chat_message|chat_image|notifications set (autovacuum_enabled = false)`, so auto-analyze cannot change the plan mid-test. `afterAll` resets it (`reset (autovacuum_enabled)`).
3. In each case, before seeding the case's org: `truncate chat_message cascade` (or `truncate notifications`), insert two or three non-expired filler rows of a filler org, then `analyze` the tables. The new org then estimates to about 1 row, and truncation makes the physical order equal to the insertion order. Truncating is safe: the database is throwaway and `vitest.db.config.ts` has `fileParallelism: false`.
4. **Seed oldest first**, so `created_at` rises with insertion. This matters: the outer scan must meet rows in the same order as the subquery. The existing image test seeds newest first, where even the bad plan can delete exactly 20, which explains why it fails only now and then.
5. **Control.** Each control runs the old SQL text (copied into the test) on a client of the forced pool between `begin` and `rollback`, and asserts `rowCount > limit`. If a Postgres upgrade stops choosing this plan, the control fails loudly instead of the regression test passing for nothing.

Check the plan once with `explain (analyze, costs off)` on the control SQL and put the output in impl-log. Local Postgres is 17 (`compose.dev.yml`); the ticket's reproduction was on 16.

### Fallback if the plan cannot be forced
Nothing above has been run at planning time. In order:
1. Vary the settings, guided by `explain` (for example add `enable_sort=off`, or drop `enable_indexscan=off` if a Unique + Nested Loop plan wins), and keep the control assertion.
2. If a shape still cannot be forced, replace its control and regression with a unit test on a fake `Db` asserting that the SQL uses `as materialized` and keeps `limit N for update skip locked` (it fails before the fix every time). Add a one-off scripted temp-table check in the local database, recorded in impl-log, showing the old shape over-deletes and the new one does not (`loop.config.md`: "a one-off scripted check recorded in impl-log when that level cannot see the bug"). Say so in the PR.

## Approach
1. Write the test file, run it, record that the three regression cases fail and the controls pass.
2. Rewrite each statement, keeping the inner select exactly as it is:
   ```sql
   with doomed as materialized (
     select id from chat_message
     where org_id = $1 and room_id = $2 and created_at <= $3::timestamptz - interval '7 days'
     order by id limit 500 for update skip locked)
   delete from chat_message where org_id = $1 and id in (select id from doomed)
   ```
   For images the inner select stays `select m.id from chat_image ci join chat_message m … for update of m skip locked`.
3. What is preserved:
   - **`materialized` is required.** A plain CTE referenced once can be inlined, even with `FOR UPDATE`.
   - **Limit:** the CTE is computed once; rescans read its stored rows. It is filled lazily, but the outer delete can only remove rows already stored in it, so the LIMIT is not pushed past n.
   - **Locking and `skip locked`:** the clause stays inside the CTE, where it applies (an outer locking clause would not reach into it). Lock order is unchanged, including "message rows first" for images.
   - **Order:** `order by` still decides which rows are picked. The order of physical deletion was never guaranteed.
   - **R6:** `org_id = $1` stays in the inner select and in the outer delete, so `orgQuery`'s guard still passes.
   - **Returned rows / file cleanup:** none of the three has `returning`, and no file cleanup reads from them. Image bytes live in `chat_image` and go by FK cascade (spec line 2204: "Nothing is removed after a commit and nothing can be orphaned").
4. Add a one-line comment at each statement saying why `materialized` is there.
5. Update the two unit assertions, then run all Checks. The `src/server/` change triggers the security review.

### Stability runs
Use the local Postgres only, and not while another batch session is using it (`loop.config.md`, Parallel batches).
- New file alone, 20 runs: `for i in $(seq 20); do pnpm test:db src/server/db/bounded-delete.db.test.ts || break; done`.
- The two reported files plus `notifications.db.test.ts`, 20 runs, same loop.
- Full `pnpm test:db`, 5 runs in a row, all green. If one run takes more than about 6 minutes, 3 are enough. Record durations.
- A failure in an unrelated test is recorded as a follow-up, not fixed here.

The 20 forced-plan runs are the proof; the full runs only show nothing else is disturbed (the failure was about 1 test in 1687, too rare for a loop alone to prove anything).

### Estimated size
About 200 changed lines: about 20 in product code, about 175 in the new test, about 5 in existing unit tests.

## Specialist input used
None (XS, gate none: fast lane).

## Assumptions
1. **Default for Ming (1):** fix the notifications delete in this ticket. Otherwise it becomes a follow-up bug "notifications retention can delete more than 200".
2. **Default for Ming (2):** no follow-up for `push_subscriptions`, `presence` or other statements.
3. **Default for Ming (3):** no production action. The effect there was only that already expired rows were deleted beyond the batch limit; no live data was lost.
4. The test database user owns the tables (it ran the migrations), so `analyze`, `truncate` and `alter table` work locally and in CI.
5. Hotspots: check `chat.ts`, `images.ts`, `notifications/write.ts` and `rooms.test.ts` against other open tickets before the PR.

## Blocking questions
None.

## Split proposal
None.
