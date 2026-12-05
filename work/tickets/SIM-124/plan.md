Status: READY

# Plan — SIM-124: Room deletion: lock the pending requests it drops (race with reject/cancel)

## Scope summary
From ticket.md (Goal): "A member whose request is rejected or cancelled while an Admin force-deletes the room gets no second, contradictory 'rejected, because the room was deleted' notification."
Scope: "In `deleteRoom` (`src/server/rooms/rooms.ts`, the `dropped` read, about lines 268-275), lock the pending requests it is about to drop: add `for update of q` (the query joins `seats`, so name the request table as the lock target)." Plus a DB race test in the style of `seats.db.test.ts:303-336`, for `cancelled` and `rejected`.
Scope sources: NTF-01 and D125 (a forced room delete rejects pending requests and notifies the requesters, ROO-01), as cited by the ticket. Out of scope (ticket): `disableRoom`, the `pending` audit count, lock-order comment wording, reverse-order tests.

The exact query is the `dropped` read in `deleteRoom`, `src/server/rooms/rooms.ts:268-275`:
```
select q.id, q.subject_id, s.code from seat_requests q
join seats s on s.org_id = q.org_id and s.id = q.seat_id
where q.org_id = $1 and s.room_id = $2 and q.status = 'pending'
```
It gets `for update of q` appended after the `where`. The reference is `deleteSeat`'s `... status = 'pending' for update` (`src/server/seats/seats.ts:443`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A reject or cancel that commits while `deleteRoom` waits gets no `room_deleted` notification; other pending requests are still rejected and notified | `pnpm test:db`: new `it.each(["cancelled","rejected"])` race test in `rooms.db.test.ts` asserts zero `seat_request_rejected` notifications for the raced requester and exactly one for the second requester |
| 2 | The race test fails without the lock and passes with it (both cases) | Reviewer removes `for update of q`, runs `pnpm test:db -t "delete vs request race"` and sees both cases fail, then restores it and sees them pass. The test asserts `waited === true` |
| 3 | No lock cycle: order stays room → seats → requests; behaviour and existing tests otherwise unchanged | Code read: the new lock is taken after `lockRoom` (rooms.ts:250) and the seats `for update` (rooms.ts:251-256). `pnpm test:db` and `pnpm test` green; existing forced-delete test (rooms.db.test.ts:218) still passes |

## Ming verification after merge
None (ticket: "Manual: none needed beyond SIM-123's bell check").

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `/home/user/simap/src/server/rooms/rooms.ts` | Add `for update of q` to the `dropped` query (lines 268-275); optionally one comment line noting the lock is step 3 (requests) | The fix | No (not `auth*`, `config.*`, `identity/**`, `http/**`) |
| `/home/user/simap/src/server/rooms/rooms.db.test.ts` | Add the race test inside the delete describe (after the "plain delete waits for a concurrent occupant change" test, ends line 302). It reuses the already-imported `addPendingRequest`, `waitForLockWait`, `deleteRoom`, `addMember`, `addSeat`, `newOrg`, `actor` and `count` | This is where the room delete DB tests live (`deleteRoom` calls at lines 205, 224, 285) | No |

No migration, no API change, no other file. Neither file is a High path (`.sql`, `db/migrations`, auth, config, deploy are not touched).

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/server/rooms/rooms.db.test.ts` › `it.each(["cancelled", "rejected"])("delete vs request race: a request %s while forced room delete waits is not notified")` | Seed a room with two free seats. Add pending request R1 (member A, seat 1) and R2 (member B, seat 2). A holder connection runs `begin`, `select id from seat_requests where id = R1 for update`, then `update seat_requests set status = $status, decided_at = now() where id = R1`. Start `deleteRoom(pool, scope, actor(), roomId, true)` without awaiting it, then `waitForLockWait(pool, 3000)`, then `commit`. Assert `waited === true`, `r.ok === true`, the room is gone, 0 `notifications` rows with `member_id = A`, and exactly 1 `seat_request_rejected` row for member B. Mirrors `seats.db.test.ts:303-336` (holder in try/finally with rollback and release) |

The test must be checked to fail without the lock. Without it, the plain select still sees R1 as pending, so A would get one notification.
Implementer: check the `notifications` columns in `db/migrations/20261203150000_notifications.sql` (`member_id`, `kind`, `entity_id`). Query with `member_id` and `kind = 'seat_request_rejected'`, as no other column is needed.

## Approach
1. Edit `rooms.ts:268-275`: append `for update of q` to the `dropped` query. Under READ COMMITTED, the read waits on the holder's row lock. After the holder commits, Postgres re-checks the new row version (including the `q.status = 'pending'` filter and the join), so the cancelled or rejected row is skipped. This is the same mechanism as SIM-123 attempt 2 (`work/tickets/SIM-123/security-review.md`, "The race is closed").
2. Add the race test next to the existing room delete DB tests.
3. Run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm test:db`.

Lock order (confirmed in `rooms.ts:249-285`): `lockRoom` (room `for update`, :250 → :133) → seats of the room `for update ... order by id` (:251-256) → [new] pending requests `for update of q` (:268) → later writes (update devices, presence end, delete seats, delete room, audit, notifications). It is room → seats → requests, which matches the documented order (rooms.ts:226-238, step 3 "devices / seat_requests") and the `deleteSeat` order. Why there is no new cycle (per the SIM-123 review, "Lock order: no deadlock"):
- approve and create lock room (share) → seat → request, so the room and seat locks serialise them against the delete before any request lock.
- reject and cancel hold only their own member row (share) and one request row, and never take a seat or room lock. They never wait on anything `deleteRoom` holds while holding a request row.
- `deactivateMember` takes its member row, rooms (share), seats and then requests. It can wait on a room delete only through the room or seat locks, which the delete takes first, so ordering holds. The delete takes no member lock.
- `disableRoom` takes the room lock first, so it is serialised against the delete.
- The new lock takes several request rows with no `ORDER BY`. This is harmless: every other path that locks more than one request in the room already holds the room or seat lock first (same note as the SIM-123 review).
- R6/R7: no auth path, no 401/403 involved. Org scoping is unchanged (`orgQuery` with `q.org_id = $1`).

## Specialist input used
None (fast lane, no consults).

## Assumptions
- Hotspots: `rooms.ts` is touched by no other open ticket that I checked in this plan. The implementer should check the board for other `IN_PROGRESS`, `REVIEW` or `DONE` tickets that edit `rooms.ts` or `rooms.db.test.ts` and expect a rebase if any exist. SIM-123 (the merged parent) edited only seats files.
- The security-review trigger (`src/server/`) applies to this diff, so a `security-review.md` run is expected. The diff is about 1 line of code plus about 50 lines of test.
- `for update of q` on a join works with the seats already locked by the earlier statement, so there is no extra seat lock.
- Reverse-order test and audit `pending` count are SIM-123 follow-ups and out of scope here (ticket).

## Blocking questions
None.

## Split proposal
None. Size XS.
