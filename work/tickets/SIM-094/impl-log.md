## Attempt 1 — 2026-12-12

### Files touched
| File | Required because |
|---|---|
| src/lib/rooms/import.ts | Columns, limits, template, canImportRooms, types |
| src/lib/validate/room-import.ts | Header mapping, phase 1 and phase 2 row validation, reusing validateRoomCreate and validateSeatAdd |
| src/server/rooms/import.ts | Dry run and one-transaction confirm (bulk inserts of rooms, seats, audit) |
| src/app/api/rooms/import/route.ts, dry-run/route.ts, template/route.ts | The three endpoints, gate first (422 not_allowed) |
| src/lib/api/error.ts, src/ui/copy/api.ts | `import_too_many_seats` code and copy |

### Tests added / changed
- src/lib/validate/room-import.test.ts (header, diacritics, code, name, floor, seats, duplicates, all errors per row, bad_columns, formula guard, finalize)
- src/lib/rooms/import.test.ts (template round trip, canImportRooms)
- src/app/api/rooms/import/import-routes.test.ts (gate, body handling, refusal mapping, template headers)
- src/server/rooms/import.db.test.ts (confirm, addSeats continuation, audit order, dry run, race, unique violation, other org, seat limit, busy)

### Checks (actual output summary)
- Environment: node_modules were installed under WSL (linux binaries), so checks ran in WSL Ubuntu with Node 22.24 (portable copy in the WSL home, outside the repo).
- format: `oxfmt` run on the tree; `oxfmt --check` clean, no other files changed.
- typecheck: `tsc --noEmit` reports only errors outside this ticket (missing `web-push` package; OfficeScene file-name casing). None in files of this ticket.
- check:layers: "2278 files, no violations".
- test: new files 3 passed, 29 tests. Full run: 11 files failed, all unrelated and environmental (missing `web-push`, announcements UI/OfficeScene casing, slow-FS 5 s timeouts; routes-guarded fails only on missing `web-push`).
- test:db: not run, no Postgres here (Docker daemon not running). The DB tests are written and run in CI.
- build: not run (same environment limit).

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `import_no_rows` and `import_busy` copy still mention devices; reword in SIM-094.2 (as the plan says).

### Scope self-check
- Could the diff be smaller? No; every file is in the plan.
- Diff size: about +500 non-test lines.

## Attempt 2 (REWORK) — 2026-12-12

### Files touched
- src/server/rooms/import.db.test.ts: the disabled-room setup now sets `disabled_by` together with `disabled_at` (required by `rooms_disabled_pair_check`). Fixes review Issue 1. Production code unchanged.

### Checks
- Not run locally (no Postgres; node_modules are WSL-installed). The orchestrator runs CI (test:db, format:check, build) and records the run id here.

### Out-of-plan files
None.

### Follow-ups
- Nit (test name in import-routes.test.ts) left as is, out of the listed issues.

### Scope self-check
One-line test change only.
