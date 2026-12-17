## Attempt 1

## SIM-232 security review (attempt 1): PASS from security, no blockers

I read the code in /home/user/simap-wt232 without changing anything. I had no shell, so I did not run any checks, `git diff` or tests. I worked only from the code.

### Findings

**🔴 Blockers:** none.

**🟡 Should-fix**

1. **The cap check comes before the replay check, unlike the single grant.**
   - Where: /home/user/simap-wt232/src/server/points/bulk-grants.ts:58-73 checks the cap before the prior-row lookup at :84-93. The single grant in /home/user/simap-wt232/src/server/points/grants.ts:141-153 does it the other way round: replay first, cap at :155.
   - Risk: suppose an Admin grants, then lowers `adminGrantCap` below that amount, then the browser retries with the same `requestId`. The retry gets `422 grant_limit` instead of the replay result. No rows are written twice, so this is not exploitable. But the client sees a failure for a grant that already happened, and the D168 replay contract does not hold.
   - Fix: find the priors first. If every member is a replay or skipped (`plan.toInsert.length === 0`), return the report before `checkGrantLimit`. Otherwise run the cap check before the first insert. That is still before any write, so R7 holds.

2. **Replaying an `all` request can grant people who joined later.**
   - Where: bulk-grants.ts:80-83 works out the `all` list again on every call, and :93 then inserts for anyone with no prior row.
   - Risk: a retry with the same `requestId` after a new member joins gives that member points the original request never covered. A request id should not grow its set of recipients. Impact is low because only an Admin can do this and only for the same amount.
   - Fix (one of):
     - In `all` mode, if any prior row under `requestId` exists for this actor, treat the call as a pure replay: insert nothing, report `granted = priors by caller`.
     - Or record which members the original request resolved to.
   - Either way, add a test.

**🟢 Verified OK**

- **Admin only:** `ctx.tier` comes from `accessFromToken` (token `org_roles` or the D86 super-admin) in /home/user/simap-wt232/src/server/http/with-auth.ts:77-82. Nothing reads `members.tier`. Non-admins get `422 not_allowed` before any read or write, in route.ts:17 and :40. `checkGrantLimit` is given the literal `"admin"` (bulk-grants.ts:59), which is safe only because of the route's check. The comment at :45-46 says so.
- **R6 org scoping:** every query filters on `org_id = $1` through `orgQuery`:
  - member resolution, bulk-grants.ts:79-80
  - prior lookup, ledger.ts:120-121
  - set-based insert, ledger.ts:98-101
  - audit, write.ts:48-52
  - preview, bulk-grants.ts:155-157
  - grantor lock, grants.ts:54

  Ids from another org come back as `not_found` because the member select is scoped. The composite FK `(org_id, member_id) → members (org_id, id)` in /home/user/simap-wt232/db/migrations/20261209120000_points_ledger.sql:27 also blocks cross-org inserts. The `all` resolution is scoped by org and excludes the caller (`sub <> $2`).
- **R7:** the only 401/403 responses come from the wrapper, before the handler runs. After the first write the handler can only throw, for example at bulk-grants.ts:116, and the transaction rolls back. Points-off and cap refusals return before any insert.
- **Idempotency and another actor reusing the request id:**
  - Uniqueness comes from the D168 unique key (migration :26) with `on conflict do nothing` (ledger.ts:102).
  - Rows lost to a concurrent insert are looked up again (bulk-grants.ts:106-119). An earlier row by a different actor gives `not_allowed`; nothing is written and nothing is counted as granted.
  - The per-grantor advisory lock means two calls by the same Admin run one after the other.
- **Input limits** (/home/user/simap-wt232/src/lib/validate/points.ts:159-186):
  - exact key set; only `all: true` is accepted for the `all` form
  - canonical UUIDs only
  - 1 to 1,000 ids, counted before dedupe; the list is then deduped
  - amount must be a safe integer > 0, then capped at `adminGrantCap` (at most 2^31-1, so the `::int` cast is safe)
  - reason: NFC, trimmed, 1-200 code points, no control or format characters
  - body limited to 131,072 bytes (route.ts:18)
- **Self-grant:** excluded in SQL in `all` mode and reported as `self_grant` in ids mode (/home/user/simap-wt232/src/lib/points/bulk-grant.ts:45, :73).
- **Logs and audit:** the diff adds no logging. Audit meta is only `{memberId, amount, bulkRequestId}` (bulk-grants.ts:130), with no reason, email or names. The reason goes only into the recipient's notification, as in the single grant. No secrets.

### Follow-ups (out of scope)

- 💭 There is no limit on the total per request (amount × up to all members). That fits "Admin has no budget", but an org-wide total cap or a confirm step in the UI (SIM-233) could be worth considering.
- 💭 A retry with the same `requestId` but a different amount or reason is silently counted as a replay. The single grant behaves the same way, so this is consistent, but it could be written down in the spec.
