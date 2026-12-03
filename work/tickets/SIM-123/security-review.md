# SIM-123 security review

## Attempt 1

## Security review: SIM-123, attempt 1

Verdict: **PASS on security.** I found no blockers. There is one 🟡 race that gives the user a wrong result, and two 💭 notes.

I had no Bash in this run, so I did not run `git diff` or the check commands. I reviewed the current files on the branch against the plan, and I did not verify that the checks are green.

Files reviewed:
- /home/user/simap/src/server/seats/seats.ts:424-479 (`deleteSeat`)
- /home/user/simap/src/server/notifications/write.ts
- /home/user/simap/src/lib/notifications/build.ts
- /home/user/simap/src/app/api/seats/[id]/route.ts
- /home/user/simap/src/server/requests/requests.ts (lock order of approve, reject and cancel)
- /home/user/simap/src/server/seats/seats.db.test.ts:199-301
- Migration `seat_requests` (/home/user/simap/db/migrations/20261120150000_init.sql:143-159)

### Each check you asked for

**R6: org scoping holds.**
- The new pending-request read (seats.ts:440-445) goes through `orgQuery` with `org_id = $1 and seat_id = $2 and status = 'pending'`. `orgQuery` enforces the `org_id = $1` filter and prepends `scope.orgId` from the verified token.
- The seat was already found and locked in the same org by `lockSeat`, which returns 404 for a seat in another org.
- Recipients: `subject_id` has an FK to `members (org_id, id)`, so it is a member of the same org. `writeNotifications` also joins `members m on m.org_id = o.org_id and m.id = e.member_id` and drops the actor (`m.sub <> $2`). A recipient outside the org cannot get a row.
- No role or `members.tier` is read.

**R7: no 401/403 after a side effect, and a refused delete writes nothing.**
- The route is wrapped in `withAuth({ tier: "admin" })`, and `Refusal.status` is typed `404 | 409 | 422`, so `deleteSeat` cannot return 401 or 403.
- The order inside the transaction is: lock, count devices, `decideDelete`, then `throw refuse(409)`. The refusal happens before the request read and before any write.
- The DB test at seats.db.test.ts:238-250 checks that a refused delete leaves the request row and zero notifications.

**Payload and audit leakage (R3).**
- The notification payload is `{seat, room, reason}`: two codes and a fixed enum (`build.ts:13-16`). It holds no member names, ids of other members, notes or emails.
- The audit meta is `{seat, auto, reason}` per request, and `seat.delete` gets a `droppedRequests` count. It holds no requester identity or PII.
- `entity_id` is the request's own id.
- The `pg_notify` signal is ids and kind only (D93), and it is unchanged.

**The transaction cannot partly commit.**
- Every statement runs on the same `c` inside `inTx`/`withTx`: the delete, each `request.reject` audit, the `seat.delete` audit and `writeNotifications`.
- Any throw rolls the transaction back, and `pg_notify` is only delivered on commit.
- With zero requests, `writeNotifications([])` returns without running a query.

### Findings

🟡 **A reject or cancel running at the same time gives the requester a second, contradictory message.** `src/server/seats/seats.ts:443`
- **Risk:** the pending read is a plain `select`. `rejectRequest` and `cancelRequest` (`requests.ts:283`, `:329`) lock only the request row and never the seat, so the seat lock does not serialise them against the delete. The race goes like this:
  1. A Manager rejects (or the member cancels), and that transaction holds the request row lock.
  2. `deleteSeat` reads the row as still pending.
  3. The other transaction commits.
  4. The cascade delete waits, then removes the row.
- **Effect:** the requester gets two "rejected" notifications and there are two `request.reject` audits. In the cancel case, the member gets "rejected, because the seat was deleted" for a request they had cancelled themselves.
- **Severity:** this is an integrity problem, not a data leak, because nothing crosses an org or another member.
- **Fix (one line):** change the select to `select id, subject_id from seat_requests where org_id = $1 and seat_id = $2 and status = 'pending' for update`.
  - Under READ COMMITTED, the waiter re-checks `status = 'pending'` against the row version that was committed, and skips rows that are no longer pending.
  - The lock order stays room → seat → requests. The cascade already takes these same request row locks after the seat lock, and approve also takes seat before request. Reject and cancel take no seat lock, so this adds no deadlock.
- **Test:** add a DB race test like the one at seats.db.test.ts:282. A holder locks the request and sets it to `cancelled`, then `deleteSeat` waits, the holder commits, and the test asserts zero `seat_deleted` notifications.

💭 **The refusal test checks only half of plan criterion 5.** `src/server/seats/seats.db.test.ts:238-250`
- It covers the occupant case and asserts zero notifications. It does not assert `auditCount(orgId, "request.reject") === 0`, and it does not cover the case where the seat is refused only because it has a device.
- The code is correct, because the refusal comes before the read. The gap is in the test.
- **Fix:** add the audit-count assertion and a device-only case.

💭 **No DB test for cross-org isolation of recipients.** The code and the FK make a cross-org row impossible, and the existing test at seats.db.test.ts:600 covers deleting another org's seat (404). A test that adds a pending request in a second org and checks it gets no row would turn the R6 claim into a regression guard. This is optional.

### Follow-ups (out of scope)
- `deleteRoom` (`src/server/rooms/rooms.ts:268-275`) has the same race in its `dropped` read, which is also a plain `select`. Apply the same `for update`, or recheck under lock, in a separate ticket.
- `rejectRequest` and `cancelRequest` take no seat lock. If more code paths start relying on "seat lock serialises request changes", document that in the lock-order comment in `rooms.ts:226-241`.
