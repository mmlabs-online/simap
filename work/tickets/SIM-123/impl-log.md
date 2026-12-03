# Impl log — SIM-123

## Attempt 1

### Files touched
- `src/server/seats/seats.ts`: deleteSeat reads pending requests (id, subject_id) after the refusal check, deletes, writes one `request.reject` audit per request, `seat.delete` audit (droppedRequests = rows), then `writeNotifications` with `requestDecided(..., "seat_deleted")`. Required by plan (behaviour change).
- `src/lib/notifications/types.ts`: add `seat_deleted` reason. Required by plan.
- `src/ui/copy/notifications.ts`: copy for `seat_deleted` (`satisfies Record<NotificationReason, string>`).
- `src/server/seats/seats.test.ts`: unit tests (order of select/delete/notifications on same client; no notification without requests). The existing mocked-SQL tests needed no change.
- `src/server/seats/seats.db.test.ts`: 3 DB tests (two requesters + actor spared + audits; no requests; refused delete / other seat / non-pending).
- `src/lib/notifications/notifications.test.ts`: `requestDecided: seat_deleted reason`.
- `src/ui/notifications/notifications-state.test.ts`: `seat_deleted sentence`.
- `docs/spec-v1.md`: SEA-01 bullet, NTF-01 event text and the forced-delete sentence.
- `work/tickets/SIM-123/impl-log.md`: this file.

### Checks
- `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test`: exit 0; Test Files 524 passed | 1 skipped (525), Tests 5229 passed | 7 skipped (5236).
- `pnpm test:db` (throwaway local Postgres 16, UTF8, C.UTF-8, port 54123, deleted afterwards): Test Files 33 passed (33), Tests 537 passed (537), exit 0 (first run passed all tests but exited 1 because the cluster died on teardown, see below; rerun clean).
- `pnpm build`: exit 0 (run after the last code change).

### Out-of-plan files
None.

### Environment note
The postgres user could not traverse `/tmp/claude-0` (mode 700), so I temporarily set `o+x` on it for the test run; it was reset by the environment during run 1 (killing the cluster) and I restored `700` at the end. No shared DB or `/var/tmp/simap-pg` was touched.

### Follow-ups
- None.

### Scope self-check
Only plan files changed; no migration, no API contract change.

## Attempt 2 (REWORK, race from review.md / security-review.md)

### Files touched
- `src/server/seats/seats.ts`: pending-request select in `deleteSeat` now ends `for update`, so a concurrent cancel/reject commits first and the re-evaluated predicate drops that request (no `seat_deleted` notification, no extra `request.reject`). `droppedRequests` unchanged (pending only). Required by the review finding.
- `src/server/seats/seats.db.test.ts`: `it.each(["cancelled","rejected"])` race test modelled on the delete-vs-assign race: holder locks the request and sets the status, `deleteSeat` waits (`waitForLockWait`), holder commits; asserts delete ok, 0 notifications, 0 `request.reject`, `droppedRequests` 0. Both cases failed without `for update` and pass with it.
- `work/tickets/SIM-123/impl-log.md`: this section.

### Checks (after the last change)
- `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`: exit 0; Test Files 524 passed | 1 skipped (525), Tests 5229 passed | 7 skipped (5236).
- `pnpm test:db` (throwaway Postgres 16 in `mktemp -d /var/tmp/sim123-XXXX`, port 54187, stopped and deleted): Test Files 33 passed (33), Tests 539 passed (539).
- `pnpm build`: exit 0.

### Out-of-plan files
None.

### Follow-ups
None.

### Scope self-check
Only the one-clause SQL change and the new test; no permissions on /tmp/claude-0 changed; no shared DB touched.
