# Implementation log — BUG-042

## Attempt 1 — 2026-12-29

### Root cause (confirmed by a repeatable run)
`delete … where id in (select … limit n for update skip locked)`: the subquery was the inner side of a Nested Loop
Semi Join and ran once per outer row. `FOR UPDATE` skips rows the statement already deleted, so each rescan's LIMIT
moves on to further rows. Fixed by selecting the ids in a `with doomed as materialized (…)` CTE.

`explain (analyze, costs off)` of the old room sweep on the forced pool (excerpt):

```
Delete on chat_message
  ->  Nested Loop Semi Join (actual rows=600 loops=1)
        ->  Seq Scan on chat_message (actual rows=604 loops=1)
        ->  Subquery Scan on "ANY_subquery" (actual rows=1 loops=604)
              ->  Limit (actual rows=1 loops=604)
                    ->  LockRows (actual rows=1 loops=604)
```
The image and notifications statements had the same shape (30 and 250 loops). After the fix the plan shows
`CTE doomed -> Limit (actual rows=500 / 20 / 200 loops=1)` under the same forced settings.

### Rows deleted, before and after
| Statement | Limit | Expired rows seeded | Before | After |
|---|---|---|---|---|
| Room sweep (`chat.ts`) | 500 | 600 | 600 | 500 |
| Room sweep with the oldest row locked | 500 | 600 | 599 | 500 |
| Org image sweep (`images.ts`) | 20 | 30 | 30 | 20 |
| Notifications retention (`write.ts`) | 200 | 250 | 250 | 200 |

### Regression test before the fix
`src/server/db/bounded-delete.db.test.ts`, written and run before any product change: `4 failed | 3 passed (7)`
in 4 of 4 runs (the first, then three more). The four product cases failed, the three controls passed. The
fourth failure is the locked-row case (the plan expected three regression cases to fail). The plan was forced
with the plan's settings as written, so the fallback was not needed.

### Files touched
| File | Required because |
|---|---|
| `src/server/chat/chat.ts` | cause: room sweep |
| `src/server/chat/images.ts` | cause: org image sweep |
| `src/server/notifications/write.ts` | cause: notifications retention (approved default 1) |
| `src/server/db/bounded-delete.db.test.ts` | regression test |
| `src/server/notifications/write.test.ts` | asserts the SQL text; same table, limit and `skip locked`, now also `as materialized` |
| `src/server/rooms/rooms.test.ts` | asserts the start of the statement that follows the notifications insert |

`chat.db.test.ts`, `chat-images.db.test.ts` and `notifications.db.test.ts` are unchanged.

### Tests added / changed
- `bounded-delete.db.test.ts`: 3 controls (old SQL over-deletes), room sweep, locked row, org image sweep,
  notifications retention
- `notifications/write.test.ts` and `rooms/rooms.test.ts`: one assertion each, new SQL shape

### Stability runs (final product and test code)
Local PostgreSQL 16.16 on port 5433 (cluster 16/simap, UTF8). `node scripts/test-db.mjs` with `DATABASE_URL` set in
the shell only, so no env file was read. The URL uses the cluster's `postgres` role (trust login), because the
`simap` role cannot create the throwaway database; no role or server setting was changed.

| Set | Runs | Result | Duration |
|---|---|---|---|
| `bounded-delete.db.test.ts` alone, 3 at a time | 20 | 20 passed, 7 tests each | about 2 s each |
| `chat`, `chat-images`, `notifications` db tests, 3 at a time | 20 | 20 passed, 88 tests each | 6-8 s each |
| Full suite, one after another | 5 | 5 passed, 119 files, 2121 tests each | 100-117 s each |

No failure in any run, related or not.

### Checks (actual output summary)
- typecheck: exit 0, "Types generated successfully" (run at the same time as format:check and check:layers)
- check:layers: exit 0, "3047 files, no violations"
- format:check: exit 0, "All matched files use the correct format."
- build: exit 0, "Compiled successfully"
- check:dev-bundle: exit 0, "no dev-token strings in .next/static"
- test (alone): exit 0, "Test Files 1200 passed | 1 skipped (1201)", "Tests 13326 passed | 7 skipped (13333)"
- test:db: see Stability runs

### Not verified
- PostgreSQL 17 (CI and production): only 16.16 was run. If 17 does not pick the forced plan, the three controls fail
  loudly and the settings need adjusting.
- The two originally reported tests were not made to fail here; the cause is shown by the new test, which forces the
  plan. The loops alone would not prove it (the failure was about 1 test in 1687).
- No production data or plan was looked at.
- `.env.example` was not opened: the session's deny rules cover `.env.*`. This ticket adds no variable.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No in product code (three statements and one comment each). The new test is the bulk.
- Diff size: +298 / -8 lines before this log.
