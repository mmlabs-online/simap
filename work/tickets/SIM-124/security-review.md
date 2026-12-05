# SIM-124 security review

## Attempt 1

## Security review: SIM-124, attempt 1

**Verdict: PASS on security.** I found no 🔴 or 🟡 issues, and two 💭 notes.

I had no Bash in this run, so I did not run `git diff`, the checks or `pnpm test:db`. I reviewed the current files on the branch.

Files reviewed:
- /home/user/simap/src/server/rooms/rooms.ts:226-316 (`deleteRoom`) and :35-43 (`inTx`)
- /home/user/simap/src/server/rooms/rooms.db.test.ts:272-344
- /home/user/simap/src/server/requests/requests.ts:32-356 (lockMembers, lockRequest, create, approve, reject, cancel)
- /home/user/simap/src/server/members/manage.ts:360-523 (`deactivateMember`)
- /home/user/simap/src/server/presence/end.ts and /home/user/simap/src/server/presence/presence.ts:78-205 (check-in needs the member to occupy the seat)
- /home/user/simap/src/server/seats/seats.ts:320-362 (`writeOccupant`)
- /home/user/simap/src/app/api/rooms/[id]/route.ts:30-42

### 1. The race is closed
- The `dropped` read at rooms.ts:268-276 now ends in `for update of q`. Under READ COMMITTED, it waits on a reject, cancel or deactivation that holds a pending request row in the room.
- When that transaction commits, Postgres re-checks the new row version against `q.status = 'pending'`. The row no longer matches, so it drops out of `dropped`, and the requester gets no `room_deleted` notification.
- The join to `seats` is re-checked at the same time. Those seat rows are already locked by this transaction, so nothing else can change them.
- The other pending requests in the room are still read and notified, and the cascade still deletes every request.
- **The test catches the bug** (rooms.db.test.ts:304-344).
  - Without the lock, the plain select sees r1 as `pending`. The `delete from seats` cascade then waits on the holder, deletes r1 after the commit, and memberA gets one notification. `notified(memberA) = 0` fails.
  - With the lock, the wait happens at the `dropped` read and memberA gets none.
  - `waitForLockWait` is true in both versions, so the deciding assertion is the memberA count. The memberB = 1 check shows the notification kind string is right.
  - Both the `cancelled` and `rejected` cases are covered.
- **Reverse order** (the delete takes the lock first) is the same as SIM-123: `lockRequest` waits, the row is gone after the cascade, and reject or cancel returns 404 `not_found`. Before that point they have only taken `lockMembers ... for share`, so there is no side effect.
- **A deactivation in flight** is also covered now. Its bulk `update ... set status = 'cancelled'` holds the row, so `deleteRoom` waits and then skips the request. Without the lock, that cancelled request would have been notified as rejected.

### 2. Lock order: no deadlock cycle with the listed paths
`deleteRoom` takes the room `for update`, then the room's seats `for update` in id order, then the room's pending requests `for update of q`. After that it updates devices and presence on the room's seats, runs the cascading deletes, and writes audit and notification rows, which have no FKs.

Each path:
- **approve:** members share, then room share, then seat, then the request, then rivals on the same seat. The room lock orders it against the delete before any request lock. `writeOccupant` only touches that one seat and its presence row.
- **reject and cancel:** members share, then one request row. Then a non-key status update, `decided_by_id` (KEY SHARE on members, which the delete never locks), unlocked reads, and audit and notification inserts. While holding the request, they never wait on anything the delete holds.
- **disableRoom and deleteSeat:** both lock the room `for update` first, so they are serialised by the room lock.
- **deactivateMember:** member `for update`, then the rooms of its seat set (share), then those seats, then devices, today's open presence, push rows, and *all* of the member's pending requests (this can include requests in room R even when R is not in its seat set). While waiting on a request held by `deleteRoom`, it holds nothing the delete later needs:
  - Its device updates only touch seats in its seat set. If R were in that set, deactivation would hold R `for share` and the room lock would order the two.
  - It only ends presence rows that are today's and still open. Check-in needs the member to occupy the seat (presence.ts:118, and `writeOccupant` ends presence when the occupant changes), so those rows are on seat-set seats. The same room argument applies.
  - The delete takes no member lock and inserts nothing with a member FK.
  - The other direction (deactivation holds the request and the delete waits) is also safe: everything deactivation does after its request update (handoffs, audit, `members` update) uses no lock the delete holds.

  One exception is in 💭 1 below: the two can lock more than one request in opposite orders.

### 3. R6 and R7
- **R6:** the new clause keeps `q.org_id = $1` and the `s.org_id = q.org_id` join, with `$1` bound by `orgQuery` from the verified scope. Nothing reads authorization from client input.
- **R7:** the route is unchanged (`withAuth`, tier admin, 404/503 before the call). The new lock adds no 401/403. Lock waits and errors happen inside the transaction and roll back fully.

### Findings
💭 **1. `deleteRoom` and `deactivateMember` can lock several requests in opposite orders.** A member can have pending requests on two or more seats in room R while occupying nothing there. The partial unique index is per (seat, member), so this is allowed.
- Neither path sorts its request locks:
  - `deleteRoom`'s `for update of q` (rooms.ts:271-274) locks in plan order.
  - Deactivation's bulk `update seat_requests ... where subject_id = $2 and status = 'pending'` (manage.ts:481-482) locks in its own plan order.
- Both can then end up holding one request each and waiting on the other.
- This is not new in SIM-124: before the change, the `delete from seats` cascade locked the same rows in seat order, so the same risk existed. Postgres detects the cycle and aborts one transaction with 40P01. `inTx` rethrows it as a 500 after a full rollback, so there is no partial write and no late auth code. It is rare and has no security impact.
- Fix (follow-up): add `order by q.id` before `for update of q` in rooms.ts, and in `deactivateLocked` lock the requests first with `select id from seat_requests where org_id = $1 and subject_id = $2 and status = 'pending' order by id for update`, before the bulk update.

💭 **2. The lock-order comment is still loose** (rooms.ts:233 and :239-240). It does not say that the delete now also holds the room's pending requests, or that reject, cancel and deactivation lock requests without the seat lock. The SIM-123 follow-up for the comment wording still applies. It is out of scope here by the ticket.

### Follow-ups (out of scope)
- Deterministic request lock order in `deleteRoom` and `deactivateMember` (💭 1), with a DB test: a member with pending requests on two seats in one room, deactivated while the room is force-deleted.
- Still open from SIM-123: the reverse-order tests (the delete holds the lock, and reject or cancel gets 404 with no audit), the lock-order comment, and the `pending` count in the `room.delete` audit meta. That count comes from the impact read, so it still includes a request cancelled while the delete waited.
- Confirm that `pnpm test:db`, `pnpm typecheck`, `pnpm check:layers` and `pnpm format:check` pass on the branch. I could not run them.
