Verdict: PASS

## Attempt 1 — 2026-12-03

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1404 files).
- `pnpm typecheck` — exit 0 (next typegen + tsc --noEmit). This also enforces `satisfies Record<NotificationReason, string>` for the new `seat_deleted` copy.
- `pnpm check:layers` — exit 0, "1348 files, no violations".
- `pnpm test` — exit 0, Test Files 524 passed | 1 skipped (525), Tests 5229 passed | 7 skipped (5236). Matches impl-log.
- `pnpm build` — exit 0, "Compiled successfully".
- `pnpm test:db` — exit 0, Test Files 33 passed (33), Tests 537 passed (537). Matches impl-log. Ran on a throwaway Postgres 16 cluster (`initdb -E UTF8 --locale=C.UTF-8`, `/var/tmp/sim123-*`, port 54391); the cluster was stopped and deleted afterwards. A verbose re-run of `seats.db.test.ts` (30 passed) shows that the 3 new DB tests ran and passed.

### Acceptance criteria
- [x] (A) Deleting a seat with pending requests rejects them and notifies each requester once, in the delete transaction. Evidence: `src/server/seats/seats.ts:440-476` is all inside one `inTx` on client `c`. The pending select (443) runs after the refusal guard (439) and before the delete (446). `writeNotifications` runs last (463). `seats.test.ts:252` checks the order (select < delete < insert notifications < commit, 2 audit inserts). `seats.db.test.ts:199` checks for exactly 1 row for the non-actor requester, with kind `seat_request_rejected`, entity `seat_request`/request id, and payload `{seat, room, reason: "seat_deleted"}`.
- [x] (A) The actor gets no notification. Evidence: `seats.db.test.ts:199` uses requester `x` as the actor, and only `y` gets a row. The exclusion is `m.sub <> $2` in `src/server/notifications/write.ts`.
- [x] (A) The audit shows the rejected requests. Evidence: `seats.db.test.ts:199` finds one `request.reject` audit per request (ids rx, ry), with meta `{seat, auto: true, reason: "seat_deleted"}`, plus `seat.delete` with `droppedRequests: 2`. The meta has the same shape as `src/server/rooms/disable.ts:154-160`.
- [x] Seats with no pending requests delete as before. Evidence: `seats.db.test.ts:229` (no notification, no `request.reject`) and `seats.test.ts:267`. The existing delete tests are unchanged and green (`seats.db.test.ts:265-279`). There is one audit-meta caveat, see Issue 1.
- [x] A refused delete writes nothing (plan criterion 5). Evidence: `seats.db.test.ts:238`. A seat with an occupant and a pending request returns `409 seat_not_empty`, writes 0 notifications, and the request still exists. Requests on other seats and cancelled requests are not notified.
- [x] Spec SEA-01 and NTF-01 updated to match. Evidence: `docs/spec-v1.md:337-338` (SEA-01 bullet) and `docs/spec-v1.md:951` and `:954` (NTF-01). The reason (`seat_deleted`), the same transaction, the per-request audit and the actor exclusion all match the code. The actor exclusion is covered by the existing "own action creates no notification" sentence.
- [x] The new reason is accepted by the types, builder and bell copy (plan criterion 7). Evidence: `notifications.test.ts` › `requestDecided: seat_deleted reason`, `notifications-state.test.ts` › `seat_deleted sentence`, and the typecheck.
- (B) criterion: dropped per Ming's M-137 answer (option A). No refusal code or copy was added. Correct.

Ming verification after merge (carry to the PR): as a User, request a seat. As an Admin, delete that seat. The User's bell should show "Your seat request for <seat> was rejected, because the seat was deleted."

Scope: every changed file is in the plan's file list. There are no out-of-plan files and no High path. No migration is needed, because the reason lives in `payload.reason` and no DB check constraint covers it.

### Issues
#### Issue 1 — 🟡 should-fix — audit meta semantics
- **Where**: `src/server/seats/seats.ts:443` and `:461`
- **Expected**: plan Approach step 4 says `droppedRequests` is "unchanged in meaning". Before this change it counted every `seat_requests` row of the seat, all of which the FK cascade deletes (SIM-012 plan: "count the seat's request rows").
- **Actual**: `droppedRequests` is now `req.length`, which counts pending requests only. A seat with only historical (approved/rejected/cancelled) requests now audits `droppedRequests: 0`, while the cascade still deletes those rows. The plan's file table asked for exactly this select, so the plan contradicts itself. The implementer followed the file table.
- **Fix instruction** (optional, not blocking): keep the pending-only list for notifications. Either restore the full count for `droppedRequests` with a separate `select count(*)::int ... where org_id=$1 and seat_id=$2`, or keep it as is and record that the field now means "pending requests dropped".

#### Issue 2 — 🟡 should-fix — concurrency edge on the pending read
- **Where**: `src/server/seats/seats.ts:440-446`
- **Expected**: each requester is notified once, and only for a request that is still pending when the seat is deleted.
- **Actual**: the pending select takes no row lock. `rejectRequest` and `cancelRequest` (`src/server/requests/requests.ts:283`, `:329`) lock only the request row, not the seat. If one of them commits between the select and the delete, `deleteSeat` still audits `request.reject` and sends "rejected, seat deleted". In that case the requester gets a second rejection, or gets a rejection for a request they cancelled. `approveRequest` is safe, because it takes the seat `share` lock. The window is small, and `deleteRoom` (`src/server/rooms/rooms.ts:268-275`, D125) has the same pattern, which this ticket mirrors as planned.
- **Fix instruction** (optional, not blocking): add ` for update` to the select at `seats.ts:443`. Under READ COMMITTED, Postgres re-checks `status = 'pending'` after the lock wait and skips rows that were decided meanwhile. This does not create a lock cycle: reject and cancel take members, then the request row, and never take the seat.

### Rules (CLAUDE.md)
No violations found.
- R1: layers are clean (`check:layers`). seats.ts imports only `@/lib/notifications/build`.
- R2: no schema change.
- R6: all queries go through `orgQuery`, and the recipients are joined through members of the scope org.
- R7: no 401/403 after a write. The only refusal (409) comes before any write.
- R4: inside the plan.
- R5: green checks, and the new logic has unit and DB tests.

### Blockers from review agents
None.

### Nits (do not block)
- `docs/spec-v1.md:951` and `:954` exceed the ~120-column wrap used in the rest of the spec. On line 954, the trailing "(D125)" now also seems to cover the seat-delete case, which D125 did not decide. M-137 could be cited instead.
- SEA-01 says each request "is rejected". In the data the row is removed by the cascade, and only the audit and notification record the rejection, as in the D125 room delete. This is fine, but "dropped (recorded as rejected)" would be more exact.
- The plan listed 6 DB tests; they were merged into 3. Only the `cancelled` status is covered for "non-pending is not notified", not `approved`/`rejected`.

### Follow-ups (out of scope)
- Same race as Issue 2 in `deleteRoom` (`src/server/rooms/rooms.ts:268-275`). It needs the same ` for update` on the dropped-requests select.
- Process: impl-log "Environment note" says the implementer temporarily changed `/tmp/claude-0` permissions to `o+x` for test:db. The tree is unaffected, but future runs should build the cluster under `/var/tmp` instead.

## Attempt 2 — 2026-12-03
Verdict: PASS

Scope of this attempt: the rework Ming ordered on PR #253 (ticket.md, "Notes / answers from Ming", 2026-12-03). Add `for update` to the pending-request select in `deleteSeat`, add a DB race test, and keep `droppedRequests` counting pending requests only. This settles attempt 1 Issue 2. Ming's answer settles Issue 1: the field means "pending requests dropped".

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format." (1404 files).
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: exit 0, "1348 files, no violations".
- `pnpm test`: exit 0. Test Files 524 passed, 1 skipped (525). Tests 5229 passed, 7 skipped (5236). Matches impl-log.
- `pnpm build`: exit 0, "Compiled successfully".
- `pnpm test:db`: exit 0. Test Files 33 passed (33). Tests 539 passed (539), which is attempt 1's 537 plus the 2 new cases. Matches impl-log. It ran on a throwaway Postgres 16.15 cluster (`initdb -E UTF8 --locale=C.UTF-8`, `mktemp -d /var/tmp/sim123-XXXX`, port 54393). The cluster was stopped and deleted afterwards, and `/var/tmp/simap-pg` was not touched. A verbose run filtered to `-t "delete vs request race"` shows both cases (`cancelled`, `rejected`) passing.
- Test fails without the fix: I exported HEAD with `git archive` to the scratchpad, removed only ` for update` from `seats.ts:443` and re-ran the race test against the same cluster. Both cases failed at `seats.db.test.ts:324` with "expected 1 to be +0", meaning the cancelled or rejected requester still got a `seat_deleted` notification. So the test reproduces the race and the fix closes it. The scratch copy was deleted.

### Acceptance criteria
- [x] Race fix (Ming, PR #253). Evidence: `src/server/seats/seats.ts:443` now ends with `and status = 'pending' for update`. Under READ COMMITTED, a request that is cancelled or rejected while the delete waits fails the re-checked `status = 'pending'` and is skipped, so it gets no notification, no `request.reject` audit, and is not counted in `droppedRequests`.
- [x] DB race test. Evidence: `src/server/seats/seats.db.test.ts:303-336` runs `it.each(["cancelled","rejected"])`. A holder transaction locks the request and updates its status. The test checks that `deleteSeat` blocks (`waitForLockWait` must be true), then commits the holder. It asserts the delete succeeds, there are 0 notifications, 0 `request.reject` audits and `droppedRequests: 0`. The holder is rolled back and released in `finally`. Each case builds its own `world()`. The test passes with the fix and fails without it (see Checks).
- [x] `droppedRequests` is still pending-only, as Ming asked. Evidence: `seats.ts:461` still uses `req.length`.
- [x] All attempt-1 criteria still hold. The other code is unchanged, and the attempt-1 unit and DB tests pass.

No lock cycle. `deleteSeat` takes locks in this order: room `for update` and seat (`lockSeat`, `seats.ts:430`), then the seat's pending request rows. Before the fix, the `delete from seats` FK cascade already took row locks on those same request rows right after the select, so the fix only takes them one statement earlier and in the same order. This matches the documented order in `src/server/rooms/rooms.ts:228-233` (member, then room, then seat, then requests). The other transactions that lock requests use the same order:
- `rejectRequest` and `cancelRequest` (`requests.ts:282-283`, `:326-329`): member `for share`, then request. They take no room or seat lock.
- `approveRequest` (`requests.ts:205-211`): member `for share`, then room and seat `for share`, then request.
- `deactivateMember` (`manage.ts:390-481`): member `for update`, then rooms and seats in SEAT_SET, then requests.
- `deleteRoom` and `disableRoom`: room, then seats, then requests.

`deleteSeat` takes no member lock. `writeNotifications` joins `members` with a plain select, and `notifications.member_id` has no FK on purpose, so the insert takes no KEY SHARE (see `db/migrations/20261203150000_notifications.sql:4-7`). That rules out a cycle with `deactivateMember`'s member `for update`.

Nothing else changed: `git diff --stat 41ab9c2b HEAD` (the attempt-1 PR link to now) shows only `seats.ts` (1 line), `seats.db.test.ts` (+35), `impl-log.md` (Attempt 2 section) and `ticket.md` (state, attempts, claim, Ming's note). No High path is touched and there is no migration. The working tree was clean before and after my run.

Ming verification after merge (carry to the PR, unchanged): as a User, request a seat. As an Admin, delete that seat. The User's bell should show "Your seat request for <seat> was rejected, because the seat was deleted."

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: no import change. R2: no schema change. R6: the query is still scoped through `orgQuery`. R7: no new refusal. R4: the change is exactly what Ming asked for. R5: checks are green, and the new behavior has a DB test that fails without the fix.

### Blockers from review agents
None.

### Nits (do not block)
- The race test covers a holder that commits a decision. It does not cover a holder that rolls back, where the request stays pending and should still be rejected and notified. The `for update` makes that case correct as well, so it is optional coverage.

### Follow-ups (out of scope)
- Carried from attempt 1: `deleteRoom` (`src/server/rooms/rooms.ts:268-275`) still has the same unlocked pending-request select and needs the same ` for update`.
