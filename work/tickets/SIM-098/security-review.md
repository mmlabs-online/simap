# SIM-098 security review

## Security review: SIM-098 (GET /api/dashboard/seat-history)

**Verdict: PASS. Nothing blocks the merge.** I found one should-fix (the cost of the replay) and some notes. I read the code only and did not run any check commands.

### Findings

**🟡 Should fix: the in-memory replay is not covered by `statement_timeout` and loads the org's whole audit history**
- **Where:** `/home/user/wt-SIM-098/src/server/dashboard/seat-history.ts:78-81` (the events query) and `/home/user/wt-SIM-098/src/lib/dashboard/seat-history.ts:192-230` (the per-day loop).
- **Risk:**
  - The 5 s `statement_timeout` (line 62) limits only the SQL. The JS replay runs afterwards and has no limit.
  - Every call loads all matching audit rows for the org, from the beginning of the log. This does not depend on `range` and does not change with `room=`: a 30-day request for one room costs as much as a 365-day request for the whole org.
  - The day loop then visits every live seat once per day, so it costs O(rows + range × seats).
  - The filter `action = any($3)` has no index. The query can use `audit_log_org_entity_idx (org_id, entity, …)`, but it still reads every row of those entities for the org.
  - In practice the risk is low. Only Managers and above can call it, the response is at most 365 small objects, and the db test (about 10.5k rows, `seat-history.db.test.ts:312`) finishes. But the cost grows without bound as an org's audit log grows, and a Manager can repeat the call freely because there is no rate limit or caching.
- **Fix (pick one):**
  - Write a follow-up ticket for a cheap guard: a row cap (e.g. `limit 200001` and answer 503 `unavailable` when it is reached), or a per-org snapshot/checkpoint later.
  - At least record in `impl-log.md` the row count at which the response time should be measured again.
  - Do not use `statement_timeout` as the only guard against this.

**🟢 Note: authorization is correct**
- `/home/user/wt-SIM-098/src/app/api/dashboard/seat-history/route.ts:19`: `{ tier: "manager" }`.
- `withAuth` returns 401, 403 (`forbidden`, `org_required`, `member_deactivated`) or 503 before calling the handler (`with-auth.ts:68-100`).
- `route.test.ts:51-57` checks that a User gets 403 and that `getPool` and `getSeatHistory` are never called.
- R7 holds: the handler itself never returns 401 or 403.

**🟢 Note: R6 holds**
- All 5 queries go through `orgQuery` with `org_id = $1` bound from `ctx.scope` (`seat-history.ts:35-50`). None of them joins another table.
- Seat and room ids taken from audit `meta` are only matched against this org's own rows and live seats/rooms, so they cannot pull data from another org.
- `ROOM_SQL` checks `org_id` and `id` together. Another org's room and a room that does not exist both give the same 404 `not_found`, through one indexed lookup with the same code path, so the response does not reveal that the other org's room exists.
- `seat-history.db.test.ts:271-289` covers this, including a seat id shared across two orgs.

**🟢 Note: no personal data in the response**
- The SQL never selects `actor_sub` or the whole `meta` (`seat-history.ts:40-47`).
- `meta->>'memberId'` is used only inside the replay to track who occupies a seat. It is never placed in the DTO, which contains only days and counts (`lib/dashboard/seat-history.ts:7-26`).
- `presence` is never read (D78), and the query-spy test checks that (`db.test.ts:309`).
- The room scope returns the room's code and name to a Manager of the same org, which is fine.

**🟢 Note: input validation is correct and the SQL uses parameters only**
- `range` must exactly match one of 30, 90 or 365.
- `room` must be a canonical UUID. A repeated parameter is rejected and an empty one is treated as absent (`seat-history-query.ts:9-27`).
- Every SQL value is a bound parameter. The arrays `$2` and `$3` are constants. No string is built into SQL.
- A malformed query gets a generic 400 `invalid_request` and the service is never called.

**🟢 Note: error bodies and logging leak nothing**
- Every error goes through `apiError` as `{ error: { code } }` with `no-store`.
- A statement timeout becomes 503 `unavailable`.
- Any other thrown error is caught by `withAuth` (`with-auth.ts:115-118`). It returns 500 `internal` and logs only the event name and a pg error code.
- The new production code does not log anything. The `console.info` of the EXPLAIN plan is only in the db test (`db.test.ts:339`).

**🟢 Note: caching is correct**
- 200 responses set `Cache-Control: no-store` (`route.ts:17`) and every error path does too (`respond.ts:6`).
- `dynamic = "force-dynamic"`.
- `route.test.ts:65` asserts the header.

**🟢 Note: the transaction is read-only**
- `repeatable read, read only` plus a transaction-local `set_config('statement_timeout', …, true)`, so the timeout does not carry over to the next user of the pooled connection.

### Follow-ups (out of scope)
- Decide how to keep the cost of the replay bounded as audit logs grow: a checkpoint or snapshot table, a row cap, or a short per-org cache. See the 🟡 finding above.
