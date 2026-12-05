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

## Attempt 2

## Security review: SIM-123, attempt 2

**Verdict: PASS on security. The race is closed and the change adds no deadlock risk.** I found no 🔴 or 🟡 issues, only two 💭 notes.

I had no Bash in this run, so I did not run `git diff` or the check commands, and I have not confirmed that the checks or `pnpm test:db` pass. I reviewed the current files on the branch.

Files reviewed:
- /home/user/simap/src/server/seats/seats.ts:270-303 (`lockSeat` / `lockSeatIn`) and :424-479 (`deleteSeat`)
- /home/user/simap/src/server/seats/seats.db.test.ts:238-336
- /home/user/simap/src/server/requests/requests.ts:100-356 (`lockRequest`, create, approve, reject, cancel)
- /home/user/simap/src/server/members/manage.ts:360-484 (`deactivateMember`)
- /home/user/simap/src/server/rooms/disable.ts:95-161 and /home/user/simap/src/server/rooms/rooms.ts:226-283
- Migrations: init.sql (FKs on seat_requests and audit_log), presence.sql, notifications.sql

### The race is closed
- seats.ts:443 now reads `... status = 'pending' for update`. Under READ COMMITTED it waits on a reject or cancel that holds the request row. After that commit, Postgres re-checks the new row version, which is no longer `pending`, so the row is skipped. The request gets no `request.reject` audit, no notification and is not counted in `droppedRequests`.
- **Reverse order** (the delete gets there first): `lockRequest` in reject or cancel waits, the delete commits and the cascade removes the row, and the waiter then gets no row and returns 404 `not_found`. Before the lock, those paths have only taken `lockMembers ... for share`, so there is no side effect and R7 holds.
- **Other ways a request could change under the delete:**
  - A request cannot become pending again after the delete reads it, because no status goes back to `pending`.
  - A new pending request cannot appear either, because `createRequest` needs the seat lock (`lockSeatIn` always takes the seat `for update`; `roomMode` only applies to the room).
  - `approveRequest` and its auto-reject of rival requests run after room → seat, so the seat lock already serialises them against the delete.
- **The new test catches the bug.** In seats.db.test.ts:303-336, without `for update` the plain select would see the request as pending, the cascade would wait, and the test would find one notification and one `request.reject` audit. So the test fails without the fix and passes with it. It covers both `cancelled` and `rejected`, and asserts `droppedRequests = 0`.

### Lock order: no deadlock
`deleteSeat` locks the room `for update`, then the seat `for update`, then the pending requests on that seat `for update`. Then it runs the delete, which cascades to the requests (already held) and to presence, and then writes the audit and notification rows.

Each path that touches the same rows:
- **approve and create:** these lock members (share), then the room (share), then the seat (update), then the request. That is the same order as the delete, and the room/seat locks serialise them before any request lock.
- **reject and cancel:** these lock their own member row (share), then one request row, and never a seat or room. After that they only:
  - update a status column that is not part of a foreign key, so Postgres runs no FK check against seats;
  - set `decided_by_id`, which takes KEY SHARE on members (the delete takes no member lock);
  - read seats and rooms without a lock;
  - insert audit and notification rows, which have no FK.

  So they never wait on anything the delete holds while they hold a request row, and no lock cycle can form.
- **deactivateMember:** this locks the member `for update`, its seat set's rooms (share) and seats (update), and then the member's pending requests on *any* seat, including a seat S2 outside its seat set. That can make it wait on a delete of S2. The delete of S2 in turn never needs anything deactivation holds:
  - It takes no member lock. `notifications.member_id` and `audit_log` have no FK, on purpose (notifications.sql:4-7).
  - A presence or device row for that member on S2 would mean they occupy S2 or have a device there. The delete refuses that case, and it would also put S2 in deactivation's seat set, where the room lock orders the two.
  - Only one request row can be shared between them (the partial unique index allows one pending request per seat and member), so no cycle is possible.
- **disableRoom and deleteRoom:** both lock the room first, so the delete's room `for update` serialises them.
- The delete locks several requests with no `ORDER BY`. That is harmless: every other path that locks more than one request on the same seat holds that seat's lock or its room's lock first.

### Findings
💭 **The reverse-order race is not tested.** In that case the delete holds the request lock and a reject or cancel waits, then returns 404 with no audit or notification. The code is correct; a test would only make this a regression guard. This is optional. Test: begin `deleteSeat` in a holder, start `rejectRequest` and `cancelRequest`, commit, and expect `not_found` and zero `request.reject` / `request.cancel` audits.

💭 **The lock-order comment does not match the code.** rooms.ts:233 says seat_requests are locked after seats, but reject, cancel and deactivation (for seats outside its seat set) lock requests without the seat lock. It is safe today for the reasons above, but the comment overstates the guarantee. Fix: add a line saying "reject/cancel lock one request row with no seat lock; any path that locks requests while holding a seat must not then wait on a member or request row held by them."

### Follow-ups (out of scope)
- These are still open from attempt 1:
  - `deleteRoom` (/home/user/simap/src/server/rooms/rooms.ts:268-275) has the same race in its `dropped` read, which is still a plain `select`. The fix there should use `for update of q`, because the query joins `seats`, and locking only `q` keeps the lock target explicit.
  - The plan criterion 5 test still does not check the audit count or cover the device-only case (seats.db.test.ts:238-263).
- Confirm that `pnpm test:db` passes on the branch. I could not run it.
