
# Implementation log — SIM-120

## Attempt 1
### Files touched
- `src/server/rooms/rooms.ts` — deleteRoom: lock query keeps seat codes; writes `seat.release` per occupied seat then `seat.delete` per seat after `room.delete`, before notifications (required: forced/plain delete must emit per-seat rows).
- `src/server/members/manage.ts` — deactivateLocked: `released` select adds `s.room_id`; writes `seat.release` per released seat after `member.deactivate` (covers requestMemberRemoval).
- Tests: `rooms.test.ts` (lock string updated, 1 new unit test), `manage.test.ts` (1 new), `rooms.db.test.ts` (2 new + zero-row assertions), `manage.db.test.ts` (1 new + 3 assertions), `disable.db.test.ts` (1 new; room disable already writes `seat.unassign`, no code change).
- No change to layout save / AI generation (they create/delete no seats) or disable.ts.

### Checks (Windows Git Bash)
- `pnpm check:layers`: no violations. `vitest` on rooms.test.ts + manage.test.ts: 43 passed (then 17 for manage after wrap).
- Full `pnpm test`: 14 failures all unrelated and pre-existing in this environment: `src/ui/announcements/*` (file name casing OfficeScene/officeScene on Windows) and one `realtime/stream.test.ts` timing test. No server/rooms or members failures.
- `pnpm typecheck`: only error is the same officeScene casing TS1149; nothing in changed files.
- `pnpm format:check`: could not run (oxfmt native binding fails to load on this machine); lines wrapped by hand, long `it(...)` titles left as in the repo style.
- `pnpm build`: failed with EPERM unlinking `.next/node_modules/pg-*` (Windows, locked file); not caused by the diff.
- `pnpm test:db`: NOT run (no local Postgres); DB tests written against existing helpers, CI runs them.

### Out-of-plan files
None.

### Follow-ups / Handoff notes
- DSH-03 rebuild: rows of one transaction share `created_at` and have random ids; forced delete of an occupied seat yields `seat.release` + `seat.delete` (assigned -1, total -1).
- Spec DSH-03 / OQ-91 still name "layout save and AI generation" as seat-creating paths; they create no seats. Suggest a spec amendment or debt issue.
- Room disable keeps action `seat.unassign` (not `seat.release`).

### Scope self-check
Only plan files touched; no refactors.
