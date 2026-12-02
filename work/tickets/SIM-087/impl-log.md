# Implementation log — SIM-087

## Attempt 1 — 2026-12-01

Five commits on `claude/intelligent-ramanujan-tjwmi1`, in plan order (ca75dbf, 2812523, 494d79d, 7bbe9ca, and the UI commit on top).

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261201150000_room_disable.sql`, `db/migrations/README.md` | columns, pair check, 3 immediate backstop triggers; README entry with rollback note |
| `scripts/schema-check.mjs` | section 17 |
| `src/lib/rooms/types.ts`, `src/lib/rooms/visibility.ts` | `RoomDto.disabled`, `DisableImpact`, `canSeeRoom`, `offeredRooms` |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | `room_disabled` code and copy |
| `src/lib/requests/types.ts`, `src/server/requests/requests.ts` | `ROOM_DISABLED_NOTE`, `RequestDto.reason`, `q.note`, create/approve guards |
| `src/server/rooms/visibility.ts` | one read rule (`visibleRoomSql`, `COUNTED_ROOM_SQL`, `findVisibleRoom`) |
| `src/server/rooms/rooms.ts` | `disabled` in DTO, `listRooms(view)`, exports `inTx`, `loadRoom` |
| `src/server/rooms/disable.ts` | `getDisableImpact`, `disableRoom`, `enableRoom` |
| `src/app/api/rooms/[id]/{disable,enable,disable-impact}/route.ts` | new endpoints |
| `src/app/api/rooms/route.ts` and the presence, chat, chat/read, events routes | pass `ctx.tier` |
| `src/server/seats/seats.ts`, `pg-error.ts` | guard, backstop mapping, User read filter |
| `src/server/devices/devices.ts`, `tx.ts` | placement guard (target room only), backstop mapping |
| `src/server/presence/presence.ts`, `end.ts`, `read.ts` | check-in / move / provider guards, `room_disabled` end reason, User 404 |
| `src/server/chat/chat.ts` | post guard; list / read / delete take `tier` and 404 for a User |
| `src/server/layout/layout.ts`, `src/server/realtime/room.ts`, `src/server/search/search.ts` | User 404 / filter |
| `src/server/dashboard/dashboard.ts`, `src/server/export/export.ts` | disabled rooms not counted |
| `src/ui/**` (rooms, seats, checkin, devices, portal, copy) | Admin dialog, Disabled mark, read-only seats, check-in leave-on-404, pickers, request reason |
| existing tests (many) | `disabled: false` / `reason: null` in fixtures, new lock SQL text in mocks, new `tier` arguments |

### Tests added / changed
- `src/lib/rooms/visibility.test.ts`, `src/server/rooms/visibility.test.ts`
- `src/server/rooms/disable.test.ts` (order, audit meta, idempotent, enable, 404, org scoping)
- `src/server/rooms/disable.db.test.ts` (impact; end state; pending handoff; rollback via a failing trigger; idempotent; super-admin and other org; enable; listRooms; backstop; Admin edits; every write guard; races a and b; disable vs deactivateMember x5; User read paths; dashboard and export)
- `src/app/api/rooms/route.test.ts` (401, User 403, Manager 422 with no DB, Admin 503 / 404)
- `src/server/seats/seats.test.ts`, `pg-error.test.ts`, `src/server/devices/devices.test.ts` (guards, backstop mapping), events route test (tier passed)
- `src/ui/rooms/disable-flow.test.ts`, `rooms-api.test.ts`, `RoomsView.test.tsx`; `src/ui/seats/seat-actions.test.ts`, `SeatsView.test.tsx`; `src/ui/checkin/room-presence-state.test.ts`; `src/ui/portal/MyRequestRow.test.tsx`
- `scripts/schema-check.mjs` section 17 (8 cases)

### Checks (actual output summary)
Run with `DATABASE_URL=postgres://simap:simap@127.0.0.1:5432/simap` for the DB ones.
- typecheck: `pnpm typecheck` exit 0; `check-layers: 1177 files, no violations`
- format:check: exit 0 (no findings)
- test: `Test Files 456 passed | 1 skipped (457)`, `Tests 4528 passed | 7 skipped (4535)`
- build: exit 0
- test:db: `Test Files 27 passed (27)`, `Tests 434 passed (434)`
- migrate:smoke: `migrate smoke ok`
- schema:check: `schema check ok` (section 17: 8 `pass` lines)
- Note: one earlier `test:db` run had a failure in `manage.db.test.ts` (user vs manager `listMembers` ids); it passed on every later run with no change to that file. Looks like a pre-existing flake, not investigated.

### Out-of-plan files
None beyond the plan's "update mocks" clause. Small additions the plan implied but did not list as files: `src/server/rooms/rooms.test.ts` and `rooms.db.test.ts` (new `listRooms` argument), `src/server/dashboard/dashboard.ts` caller, and DTO-fixture edits in about 15 existing test files.

### Deviations from the plan (all small)
- `listMessages`, `markRead` take `tier` right after `access` (same position `deleteMessage` already uses); existing DB tests pass `"user"`.
- `roomInOrg` keeps its name but takes `tier` (a thin wrapper of `findVisibleRoom`).
- Export uses `COUNTED_ROOM_SQL("r")` instead of a literal `r.disabled_at is null`, to keep one helper.
- `disableRoom` returns `null` from the transaction for a missing room and maps it to 404 outside (no new export of `Abort`).
- `RequestDto.reason` and the request note mapping landed in commit 3 (with `requests.ts`), not commit 5.
- `moveSeat` guard has no DB test: an active check-in cannot exist in a disabled room (disable ends them), so the branch is only reachable in a race. No unit test file exists for presence.

### Follow-ups (noticed, not done)
- `moveSeat` guard could get a unit test if a presence unit-test harness is added.
- Dashboard `deactivatedHolders` is unfiltered on purpose (a disabled room has no occupants).

### Scope self-check
- Could the diff be smaller? No: the diff is mostly tests and the plan's per-path read filters; no unrelated edits.
- Diff size: +2154 / -121 lines (87 files), measured from the plan-approved commit 797d33c.

## Attempt 2 (REWORK)

### Files touched
- `src/server/rooms/disable.db.test.ts` — Issue 1: the `occupiedRoom()` presence row now takes its work date from `workDateUtc7(new Date())` as a parameter (the `'UTC+7'` zone literal was inverted by the POSIX rule). No other `at time zone` use in the new tests. Issue 2: new case "moveSeat is refused with 422 room_disabled": disables the room with `session_replication_role = replica` on a dedicated client (checked-in member stays), then asserts `moveSeat` returns 422 `room_disabled`.

### Checks
- test:db: `Test Files 27 passed (27)`, `Tests 435 passed (435)`
- typecheck, format:check, test: exit 0 (see commit run)

### Out-of-plan files / follow-ups
None.

### Scope self-check
Only the two review issues were fixed, in one test file.
