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
