Status: READY

# Plan — SIM-123: Seat deletion: tell requesters when their pending request is dropped

## Scope summary
Ming answered M-137 with **Option A** (ticket.md, "Notes / answers from Ming"): "reject the pending requests of a
deleted seat and notify each requester ("request rejected", reason seat deleted, like D125). Option B is dropped."

Quoted from the ticket scope: "**Option A (notify):** before the delete, reject each pending request for the seat and
send the requester "request rejected" with reason `seat_deleted`. This uses the D125 forced-delete path
(`requestDecided`) in the same transaction. The seat is deleted as today."

**Option B is dropped.** Its acceptance criterion (409 refusal for a seat with a pending request, in the API, seat list
and layout editor) is not planned. No `seat_not_empty` change, no refusal copy, no layout-editor error work.

Gap (SIM-093 review): `deleteSeat` (`src/server/seats/seats.ts:424-456`) only counts the pending requests for the audit
(`droppedRequests`, line 452). The `seat_requests_seat_fkey ... on delete cascade` (`db/migrations/20261120150000_init.sql:158`)
removes them silently.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | (A) Deleting a seat with pending requests rejects them and notifies each requester once, in the delete transaction. | `seats.db.test.ts › deleteSeat notifies each pending requester once, in the same transaction`: two requesters; one `seat_request_rejected` row each, `entity_type='seat_request'`, entity = request id, payload `{seat, room, reason:"seat_deleted"}`. Unit: `seats.test.ts › deleteSeat writes notifications after the delete, same client`. |
| 2 | (A) The actor gets no notification. | DB test: the actor is one of the requesters (own pending request) and has no row; the other has one (`writeNotifications` drops the actor's row, `src/server/notifications/write.ts`). |
| 3 | (A) The audit shows the rejected requests. | DB test: one `request.reject` audit row per request (entity `seat_request`, meta `{seat, auto: true, reason: "seat_deleted"}`) plus the existing `seat.delete` row with `droppedRequests: n`. |
| 4 | Seats with no pending requests delete exactly as before. | Existing tests `seats.db.test.ts:76,179-202` and `seats.test.ts:102,162,198,239` stay green (unit SQL-order test adjusted only for the one added select); new DB test: no `notifications` rows and no `request.reject` audit for a seat without requests. |
| 5 | A refused delete (occupant or device) writes no notification and no audit. | DB test: seat with occupant + a pending request from another member; `409 seat_not_empty`, zero notification rows. |
| 6 | Spec SEA-01 (and NTF-01) updated to match. | Read the diff of `docs/spec-v1.md` (see Approach step 6). |
| 7 | The new reason is accepted by the types, builder and bell copy. | `notifications.test.ts › requestDecided: seat_deleted reason`; TypeScript `satisfies Record<NotificationReason, string>` in `src/ui/copy/notifications.ts` fails the build if the copy is missing (`pnpm typecheck`); `notifications-state.test.ts › seat_deleted sentence`. |

Dropped (Option B): the "(B)" criterion of the ticket. Not verified, not implemented.

## Ming verification after merge
Manual: as a User request a seat, then delete that seat as an Admin; the User's bell shows "Your seat request for <seat>
was rejected, because the seat was deleted." None of this needs a device or a hosted service beyond the normal local
run, so it can also be checked locally by the reviewer if a dev DB is available.

## Files to create / modify
Paths checked against High paths in `.claude/loop.config.md`: **none of these is a High path.** No migration (see
Data model). `docs/**` and `src/server/seats/**` are not listed.

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/seats/seats.ts` | In `deleteSeat` (lines 440-453): replace the count query with `select id, subject_id from seat_requests where org_id=$1 and seat_id=$2 and status='pending'`; after the delete write one `request.reject` audit per request and call `writeNotifications` with `requestDecided(subject_id, id, "rejected", {seat: seat.code, room: seat.roomCode}, "seat_deleted")`. Keep `droppedRequests` = rows length. Imports `requestDecided` from `@/lib/notifications/build` (`writeNotifications` is already imported, line 19). | The behaviour change (D125 pattern, `src/server/rooms/rooms.ts:261-312`). | No |
| `src/lib/notifications/types.ts` | Add `"seat_deleted"` to `NOTIFICATION_REASONS` (line 26-32). | New reason value; `NotificationReason` type feeds `requestDecided`. | No |
| `src/ui/copy/notifications.ts` | Add `seat_deleted: "the seat was deleted"` to `reasons` (line 57-63). | Required by `satisfies Record<NotificationReason, string>`; the bell appends it as ", because the seat was deleted." (`notifications-state.ts:57-63`). | No |
| `src/server/seats/seats.test.ts` | Update the mocked-SQL delete test (around line 239) for the changed select; add the "notifies after delete" ordering test. | Unit coverage. | No |
| `src/server/seats/seats.db.test.ts` | Add DB tests for criteria 1-5 (near lines 179-202). | R5, same-transaction proof. | No |
| `src/lib/notifications/notifications.test.ts` | Add `requestDecided(..., "rejected", ref, "seat_deleted")` case (next to line 34). | Unit coverage of the reason. | No |
| `src/ui/notifications/notifications-state.test.ts` | Add one sentence test for `seat_deleted`. | Copy coverage. | No |
| `docs/spec-v1.md` | SEA-01 (line 336) and NTF-01 (line 952-953), see Approach 6. | Acceptance criterion "Spec SEA-01 (and NTF-01 for A) updated". | No |
| `work/ming-todo.md` / `work/decisions.md` | Not touched by the implementer; the orchestrator records M-137 if needed. | Rule 4. | No |

No change needed (checked):
- `src/lib/notifications/build.ts`: `requestDecided` already takes an optional `NotificationReason`; no new builder.
- Validators: no validator lists reasons (`src/lib/validate/` has none for notification payload; grep of `NOTIFICATION_REASONS` shows only `types.ts`, `build.ts` import and tests).
- `src/app/api/seats/[id]/route.ts`, `src/lib/api/error.ts`, `src/ui/copy/api.ts`: no new error code (Option B only).
- `src/ui/portal/MyRequestRow.tsx` / `src/lib/requests/types.ts`: the deleted request row no longer exists, so no "reason" display.

## Data model / migration
None. `notifications.kind` check (`db/migrations/20261203150000_notifications.sql:18-21`) lists kinds, not reasons;
`seat_request_rejected` already exists. `payload` is only checked as a jsonb object of at most 1024 bytes (lines
24-25). The reason lives in `payload.reason` with no DB list, so a new reason needs **no migration**, and no High
path is touched.

## API contract
None. `DELETE /api/seats/{id}` keeps its request, response (`204`/null body as today) and codes (`404`, `409 seat_not_empty`,
`401/403` from the wrapper only, R7). Only side effects change.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/server/seats/seats.db.test.ts › deleteSeat with two pending requests notifies both once` | Criterion 1: rows, kind, entity, payload reason. |
| `... › deleteSeat does not notify the actor who also has a pending request` | Criterion 2. |
| `... › deleteSeat audits a request.reject per dropped request` | Criterion 3 (also `droppedRequests`). |
| `... › deleteSeat without pending requests writes no notification and no request.reject` | Criterion 4. |
| `... › refused delete (occupant/device) leaves requests and notifications untouched` | Criterion 5; rollback case. |
| `... › requests of another seat and non-pending (approved/rejected/cancelled) requests are not notified` | Only `status='pending'` of this seat. |
| `src/server/seats/seats.test.ts › deleteSeat: notifications are written after the delete on the same client` | Same transaction, order (R7: no auth code after the write). |
| `src/lib/notifications/notifications.test.ts › requestDecided: seat_deleted reason` | Payload shape. |
| `src/ui/notifications/notifications-state.test.ts › seat_deleted sentence` | Bell text. |

## Approach
1. Add `seat_deleted` to `NOTIFICATION_REASONS` and the bell copy (type-safe, typecheck enforces both).
2. In `deleteSeat`, keep the order: `lockSeat(..., "update")` (room then seat lock, lock-order comment in
   `rooms.ts:226-241`), device count, `decideDelete` refuse, **then** read the pending requests (`id`, `subject_id`),
   so a refusal writes nothing.
3. `delete from seats` (the FK cascade removes the requests, as in `deleteRoom`; no separate `update` is needed
   because the rows disappear in the same transaction, the audit and the notification are the record).
4. Audit: for each request `writeAudit` action `request.reject`, entity `seat_request`, meta
   `{ seat: seat.code, auto: true, reason: "seat_deleted" }`, then the existing `seat.delete` audit
   (`droppedRequests` unchanged in meaning).
5. `writeNotifications(c, scope, actorSub, events)` last, in the same `inTx` (NTF-01, "written in the same transaction as
   the domain change, SYS-02"). With zero requests pass `[]` (write returns 0 without a query, `write.test.ts:35`).
6. Spec text:
   - SEA-01 (after line 336): "Deleting a seat that has pending seat requests drops them: each request is rejected with
     reason `seat_deleted` and its requester is notified (NTF-01), in the same transaction. The audit shows each rejected request."
   - NTF-01 "Seat request decided" (line 949) add "... or dropped because the seat was deleted (SEA-01);"
     and extend line 952-953 "This includes ... a forced room delete (ROO-01)" with "and the delete of a single seat
     with a pending request (SEA-01)".
   Do not touch the LAY-07 generator text (line 700) — it already says surplus seats with a pending request are not deleted.

Path audit ("every path that deletes a seat"), grep `delete from seats` in `src` non-test files:
| Path | Result |
|---|---|
| `deleteSeat`, `src/server/seats/seats.ts:446` (`DELETE /api/seats/{id}`) | **Fix here.** |
| Layout editor desk removal (LAY-02) | The editor calls `seatsApi.deleteSeat` (`src/ui/seats/seats-api.ts:108`) which is the same `DELETE /api/seats/{id}` route, so it is covered by the fix. `saveRoomLayout` (`src/server/layout/save.ts:49`: "Seats are never created or deleted here") deletes only `layout_fixtures` (line 173), no seats. |
| `deleteRoom`, `src/server/rooms/rooms.ts:284` | Already notifies (D125), unchanged. Room disable (`rooms/disable.ts:192-202`) notifies and keeps seats. |
| Generator surplus-seat delete (LAY-07) | No server code deletes seats for it (only the two files above contain `delete from seats`); the spec rule (line 700) already refuses surplus seats with a pending request. Nothing to change; if a generator apply is added later it must use `deleteSeat`. |
| Seat import (SIM-094), `seat-sets/edit.ts`, `map-items/edit.ts` | No seat delete (grep). |
| Member deactivation | Cancels requests, no seat delete. |

Rules: R2 no schema change; R6 queries via `orgQuery` (org scoped); R7 no 401/403 after a write; R4 nothing else touched.

## Specialist input used
None (fast lane, no consults).

## Assumptions
- Notifications for a dropped request use the existing kind `seat_request_rejected` with reason `seat_deleted`, as Ming's answer says.
- The rows are removed by the cascade instead of being updated to `rejected` first, mirroring `deleteRoom`; the "audit shows the rejected requests" criterion is met by the `request.reject` audit rows.
- The actor's own pending request on the seat is dropped too, with no notification for the actor.
- Hotspot: `src/server/seats/seats.ts` and `seats.test.ts` / `seats.db.test.ts` are also edited by other seat tickets; the backlog board was not checked for open tickets touching them, so the orchestrator should expect a possible rebase. `docs/spec-v1.md` is edited by most tickets.
- Size: about 80 changed lines of code and tests plus a few spec lines; one cycle.

## Blocking questions
None. (M-137 answered: Option A.)

## Split proposal
None.
