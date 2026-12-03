## Attempt 1 — 2026-12-03

Slice 1 only (plan approved by Ming 2026-12-03). The member SSE stream (listener, hub key space, `GET /api/me/events`) is SIM-093.4 and is not built; only the `pg_notify` write half is.

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261203150000_notifications.sql` | R2: table `notifications`, 3 checks, 2 indexes, no FK (High path) |
| `db/migrations/README.md` | lists the migration, the no-FK reason and the rollback note (High path) |
| `scripts/schema-check.mjs` | section 20: kind / entity_type / payload checks, both indexes, row survives a member status change |
| `src/lib/notifications/types.ts` | kinds, entity types, reasons, limits, DTO types |
| `src/lib/notifications/build.ts` | pure builders, `retentionCutoff`, cursor encode, `toNotificationDto` |
| `src/lib/validate/notifications.ts` | `validateNotificationListQuery`, `parseNotificationCursor` |
| `src/lib/realtime/signal.ts` | `MEMBER_EVENTS_CHANNEL`, `MEMBER_SIGNAL_KINDS`, `buildMemberSignal` |
| `src/server/notifications/write.ts` | `writeNotifications` (insert, bounded retention, one pg_notify per recipient) |
| `src/server/notifications/read.ts` | list, unread count, mark one, mark all |
| `src/server/requests/requests.ts` | approve (subject + rivals, rivals now `returning id, subject_id`), reject (seat query also returns room code) |
| `src/server/seats/seats.ts` | `setOccupant` assign / replace / remove |
| `src/server/rooms/disable.ts` | released seats and rejected requests (`returning` adds `q.subject_id`) |
| `src/server/rooms/rooms.ts` | `deleteRoom` reads occupants and pending requests before the writes; lock-order comment line |
| `src/server/members/manage.ts` | `deactivateLocked` reads occupied seats before release, writes `seat_released` (`member_deactivated`) |
| `src/app/api/me/notifications/route.ts`, `unread-count/route.ts`, `[id]/read/route.ts`, `read-all/route.ts` | the four API routes |
| `src/lib/notifications/notifications.test.ts`, `src/lib/realtime/signal.test.ts`, `src/server/notifications/write.test.ts`, `src/server/notifications/notifications.db.test.ts`, `src/app/api/me/notifications/notification-routes.test.ts` | new tests |
| `src/server/rooms/rooms.test.ts`, `disable.test.ts`, `src/server/members/manage.test.ts`, `src/server/seats/seats.test.ts` | statement-order assertion in `rooms.test.ts` shifted by the two new reads; one assertion each that the notifications insert runs after the audit |

### Tests added / changed
- `src/lib/notifications/notifications.test.ts` › builders, `retentionCutoff` (UTC / UTC+7 boundary), cursor round-trip and rejects, list query validation (bounds), DTO (diacritics, unknown keys, null)
- `src/lib/realtime/signal.test.ts` › `buildMemberSignal`
- `src/server/notifications/write.test.ts` › empty list, insert + retention + notify order, 0 inserted rows
- `src/server/notifications/notifications.db.test.ts` › approve (+ rivals), reject (self, repeat, no-op), rollback, setOccupant assign / replace / remove / noop / self, releaseSeat own, super-admin style actor, disableRoom, deleteRoom force and direct, deactivateMember and requestMemberRemoval, list keyset paging with equal `created_at`, member and org isolation, mark one / all idempotent, retention (boundary, other members untouched, batch 200, reads skip expired)
- `src/app/api/me/notifications/notification-routes.test.ts` › 200 / 400 / 404 / 503, `no-store`, scope + sub + access passed, 401 from the wrapper
- changed: `rooms.test.ts` forced-delete order (indices), plus one new assertion test each in `rooms`, `disable`, `manage`, `seats` tests

### Checks (actual output summary)
- format:check: exit 0
- typecheck + check:layers: exit 0; "check-layers: 1286 files, no violations"
- test: "Test Files 498 passed | 1 skipped (499) / Tests 4905 passed | 7 skipped (4912)"
- build: exit 0
- test:db: run locally against a local Postgres 16 cluster (no Docker here; started the system cluster, local-only password via `DATABASE_URL`, nothing committed): "Test Files 31 passed (31) / Tests 497 passed (497)"
- schema:check: "schema check ok" (section 20 all pass)
- migrate / migrate:smoke: applied `20261203150000_notifications`; "migrate smoke ok"

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `deleteSeat` cascades pending requests silently (no notification); already noted in the plan.
- In `rejectRequest` the notification is skipped only if the seat row is missing (cannot happen under the seat FK).
- `read.ts` imports `ISO` from `src/server/requests/requests.ts` (server to server, allowed); a shared `ISO` home would be tidier later.
- SIM-094 (import) and any future seat-changing path must call `writeNotifications` (comment added in `rooms.ts`).

### Scope self-check
- Could the diff be smaller? No; every product file is in the plan's file list.
- Diff size: see `git diff --stat` of the commit.
