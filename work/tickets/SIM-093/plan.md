Status: READY

# Plan: SIM-093, Notifications: table, API and seat events (in-app notification centre, part 1)

Gate: plan-approval (High path `db/migrations/**`). This plan covers slice 1 of the Split proposal below.

## Scope summary
- Spec §4, line 152: "Notification (NTF-01, D118) | org, member (recipient), kind, entity ref (entity type + id),
  payload summary, read at (optional), created at | One row per event per recipient. The entity ref is a plain value,
  not a foreign key (the entity may be gone). Kept 30 days: reads skip older rows, each write deletes the recipient's
  expired rows (bounded), no cron. Drives the bell's unread count."
- NTF-01 *Events*, lines 947-952: "(one notification per recipient, written in the same transaction as the domain
  change, SYS-02) **Seat request decided:** the requester's seat request is approved or rejected (REG-02). **Seat
  changed by someone else:** a member's seat is assigned to them, moved, or released by another member (SEA-03,
  REG-02). A member's own action (e.g. releasing their own seat, REG-03) creates no notification for them. This
  includes releases and rejected requests caused by disabling a room (ROO-03), a forced room delete (ROO-01) and the
  release when a member is deactivated (MEM-01) (D125)."
- NTF-01 *Rules*, lines 960-964: "Every row is org-scoped (R6); a member reads and marks only their own notifications;
  another member's id answers 404 (SYS-01). Mark-read is idempotent (`apiFetch` may re-send, R7)." / "kept 30 days:
  reads skip older rows and each write deletes the recipient's expired rows (bounded), as room chat retention does
  (PRE-08). No cron, no background job." / "No email, no push (... D105), no notification preferences and no digests."
- NTF-01 *Shell*, line 944: "New notifications reach an open tab over the D93 signal mechanism (Postgres LISTEN/NOTIFY
  + SSE)". This ticket writes the `pg_notify` half in the same transaction; the LISTEN/SSE half is slice 2 (Split
  proposal).
- REG-02, line 734: "Approving seats the subject ..., marks the request approved, and rejects every other pending
  request for that seat, all in one transaction." So the auto-rejected rival requests are "seat request decided" too
  (answers architect OQ3 / DB OQ5).
- ROO-03, lines 268-269: "each released occupant gets 'seat released' and each requester whose pending request is
  rejected gets 'request rejected'."
- D125: "disabling a room (ROO-03), a forced room delete (ROO-01) and the release when a member is deactivated (MEM-01)
  notify the affected members (seat released, request rejected)."
- D118: events (1)-(4), "kept 30 days and deleted on write (no cron, like room chat retention)". Events (3) and (4)
  are SIM-093.3; their kinds are allowed by the table now (see Data model) because SIM-093.3 has no db area and no gate.
- D93 (1): "`pg_notify` ... inside their transaction, so it is delivered on commit only and dropped on rollback; no
  member or message data; no-op writes send nothing."
- MEM-01, line 488-490: a deactivated member "keeps their history ... Reactivation undoes it (D34)." So a row written
  for a deactivated member is readable after reactivation within 30 days (answers DB OQ1).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Deciding a seat request creates one notification for the requester in the same transaction. | `src/server/notifications/notifications.db.test.ts` › "approve: one seat_request_approved for the subject, no seat_assigned", "approve: each auto-rejected rival gets one seat_request_rejected (reason other_request_approved)", "reject: one seat_request_rejected for the subject", "rejected/approved by the subject themselves: none", "a rolled-back approve writes no notification" (approve made to fail after the insert, e.g. `seat_taken` race, asserts 0 rows), "not-pending approve/reject (no-op): none". `pnpm test:db` green in CI. |
| 2 | Assigning, moving or releasing a member's seat by someone else creates one notification for that member; the member's own action creates none. | Same file › "setOccupant assign → seat_assigned to the new occupant", "replace → seat_assigned to the new + seat_released (replaced) to the previous", "remove → seat_released to the previous", "Manager assigns / clears their own seat: none for them", "noop assign: none", "releaseSeat (own seat): none", "disableRoom → seat_released (room_disabled) per released seat + seat_request_rejected (room_disabled) per rejected request; the acting Admin's own seat/request: none", "deleteRoom(force) → seat_released (room_deleted) per occupied seat + seat_request_rejected (room_deleted) per dropped pending request", "deactivateMember(release) and requestMemberRemoval → seat_released (member_deactivated) per released seat for the deactivated member; cancelled requests: none", "super-admin actor with no member row: every affected member is notified". |
| 3 | A member reads only their own notifications in the token's org; unread count and mark-read work. | `notifications.db.test.ts` › "list is newest first, keyset pages without gaps or duplicates", "member A never sees member B's rows; org B never sees org A's rows", "unread count counts only own unread non-expired rows", "mark one: own row → read_at set once (second call keeps the first read_at)", "mark one: another member's id / another org's id / expired id → not_found", "mark all: sets only own unread rows, second call updates 0". Route tests `src/app/api/me/notifications/notification-routes.test.ts` (400 on bad query/id, 404 mapping, `no-store`, scope + sub passed from ctx). |
| 4 | Rows older than 30 days are removed on write; auth refusals only from the auth wrapper (R7). | Unit `src/lib/notifications/notifications.test.ts` › "retentionCutoff is now minus 30 × 24 h, independent of the UTC+7 work date"; db › "a write deletes the recipients' rows with created_at <= now - 30 d, keeps a row at now - 30 d + 1 ms, never touches other members' rows, deletes at most cleanupBatch per write", "reads skip expired rows". R7: the route tests assert the handlers only return 200/400/404/503 themselves (401/403 cases come from the mocked wrapper, as in `push-routes.test.ts`); reviewer reads the 4 route files. |

## Ming verification after merge
None for this slice (no UI yet). After deploy, the migration's only effect is the new table; Ming may check that the
`migrate` job applied `20261203150000_notifications.sql`.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261203150000_notifications.sql` | create: table `notifications` + 2 indexes (see Data model) | R2, §4 Notification | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | add a "Notifications (SIM-093, ...)" entry after the seat sets entry (line ~119) incl. the no-FK reason and rollback note | README lists every migration | **Yes** (`db/migrations/**`) |
| `scripts/schema-check.mjs` | add section "20 notifications": kind / entity_type / payload checks refuse bad rows (23514, constraint names), both indexes exist with the expected leading columns, a row survives a member status change | `pnpm schema:check` covers every table (pattern: section 16c, lines ~1530-1582) | No |
| `src/lib/notifications/types.ts` | create: `NOTIFICATION_KINDS`, `NOTIFICATION_ENTITY_TYPES`, `NOTIFICATION_REASONS`, `NOTIFICATION_LIMITS` (`pageDefault: 20`, `pageMax: 50`, `retentionDays: 30`, `cleanupBatch: 200`), `NotificationEvent`, `NotificationDto` | pure kinds and DTOs (R1 lib) | No |
| `src/lib/notifications/build.ts` | create: pure builders `requestDecided`, `seatAssigned`, `seatReleased`; `retentionCutoff(now)`; `encodeCursor` / `toNotificationDto` (keeps only known payload keys) | unit-testable logic, no SQL duplication per path | No |
| `src/lib/validate/notifications.ts` | create: `validateNotificationListQuery(URLSearchParams)` → `{ limit, before: { at, id } \| null }`; `parseNotificationCursor` | input validation at the boundary (validators live in `src/lib/validate/`) | No |
| `src/lib/realtime/signal.ts` | add `MEMBER_EVENTS_CHANNEL = "simap_member_events"`, `MEMBER_SIGNAL_KINDS = ["notification"]`, `buildMemberSignal(org, member, kind)` (ids + kind only); room exports unchanged | D93 member signal, own channel so `parseRoomSignal` stays as is | No |
| `src/server/notifications/write.ts` | create: `writeNotifications(c, scope, actorSub, events, now = new Date())` (insert, retention, `pg_notify`) | one shared write helper called by each path, same tx | No |
| `src/server/notifications/read.ts` | create: `listMyNotifications`, `countMyUnread`, `markMyNotificationRead`, `markAllMyNotificationsRead` | API read/mark side | No |
| `src/server/requests/requests.ts` | `approveRequest` (169-253): rivals `returning id, subject_id` (232), one `writeNotifications` call after the rival audits (after 250). `rejectRequest` (255-288): seat query (273-278) also returns the room code; one call after the audit (285) | AC1 | No |
| `src/server/seats/seats.ts` | `setOccupant` (443-501): one call after `writeOccupant` (498) built from `decision`. `writeOccupant` (317) and `releaseSeat` (503) unchanged | AC2 | No |
| `src/server/rooms/disable.ts` | `disableRoom`: rejected update (140-150) `returning q.id, q.subject_id, s.code`; one call after the `room.disable` audit (188), before `notifyRoom` | AC2, ROO-03 line 268, D125 | No |
| `src/server/rooms/rooms.ts` | `deleteRoom` (238-282): after `impactOf` (253) and before the device update (257), read occupied seats `(id, code, occupant_id)` and pending requests `(q.id, q.subject_id, s.code)` of the room; one call after the `room.delete` audit (279). Add one line to the lock-order comment (224-237): "Notifications are written last (no FK, no lock) via `writeNotifications`; every new seat-changing path must call it (NTF-01)." | AC2, D125 | No |
| `src/server/members/manage.ts` | `deactivateLocked` (382-524): inside `decision === "release"` (427), before the seats update (437), read the member's occupied seats `(s.id, s.code, r.code as room_code)`; one call after the `member.deactivate` audit (521). `requestMemberRemoval` gets it through `deactivateLocked` | AC2, D125 | No |
| `src/app/api/me/notifications/route.ts` | create: `GET` list | API | No |
| `src/app/api/me/notifications/unread-count/route.ts` | create: `GET` unread count | API | No |
| `src/app/api/me/notifications/[id]/read/route.ts` | create: `POST` mark one read | API | No |
| `src/app/api/me/notifications/read-all/route.ts` | create: `POST` mark all read | API | No |
| `src/lib/notifications/notifications.test.ts` | create: unit tests (builders, cutoff, cursor, DTO, validator) | R5 | No |
| `src/lib/realtime/signal.test.ts` (exists) | add `buildMemberSignal` cases | R5 | No |
| `src/server/notifications/write.test.ts` | create: fake-db unit tests (no query for an empty list, one insert, retention, one `pg_notify` per distinct recipient, nothing after 0 inserted rows) | R5 | No |
| `src/server/notifications/notifications.db.test.ts` | create: per-path and read-side DB tests | R5, AC1-AC4 | No |
| `src/app/api/me/notifications/notification-routes.test.ts` | create: handler tests (pattern `src/app/api/me/push/push-routes.test.ts`) | R5, R7 | No |
| `src/server/rooms/disable.test.ts`, `src/server/rooms/rooms.test.ts`, `src/server/members/manage.test.ts`, `src/server/seats/seats.test.ts` | update only where a fake-db script or a statement-order / exact-SQL assertion breaks from the new reads and the `returning` change (e.g. `rooms.test.ts:258,286`, `disable.test.ts:53`); add one assertion each that the notifications insert runs after the last audit | existing unit tests must stay green | No |

`src/server/http/**`, `src/server/identity/**`, `src/proxy.ts` and `.env.example` are not touched (no new env).

## Data model / migration
New file `db/migrations/20261203150000_notifications.sql` (after the latest, `20261203120000_seat_sets.sql`). Expand-only:
a new table nothing in the previous image reads, so the previous image keeps working and no contract step follows.

```sql
-- SIM-093 (NTF-01, D118, D125): in-app notifications, one row per event per recipient. Expand-only: the previous image
-- never reads this table. Kept 30 days by service code: each write deletes its recipients' expired rows (bounded) and
-- reads skip them; no cron.
-- member_id has no FK on purpose: the FK check would take KEY SHARE on the recipient's members row while the writer
-- already holds room/seat/request locks, and deactivateMember holds that row FOR UPDATE before it waits for the same
-- room/seat/request locks (deadlock). Members are never deleted and the writer resolves every recipient through
-- members of the same org, so the value stays valid. entity_id is a plain value too (the entity may be gone).
create table notifications (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  member_id uuid not null,
  kind text not null,
  entity_type text not null,
  entity_id uuid not null,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz null,
  created_at timestamptz not null default now(),
  constraint notifications_kind_check check (kind in (
    'seat_request_approved', 'seat_request_rejected', 'seat_assigned', 'seat_released',
    'device_transfer_waiting', 'device_return_confirmed', 'device_extension_approved', 'device_extension_rejected',
    'work_seat_request', 'work_device_return', 'work_device_extension')),
  constraint notifications_entity_type_check check (
    entity_type in ('seat', 'seat_request', 'device', 'device_handoff')),
  constraint notifications_payload_check check (
    jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 1024)
);
create index notifications_member_created_idx on notifications (org_id, member_id, created_at desc, id desc);
create index notifications_member_unread_idx on notifications (org_id, member_id, created_at) where read_at is null;
```

- Columns: all as written; `read_at` null = unread. `created_at` is set by the writer from the injected `now`
  (testable retention), default `now()` only as a fallback.
- Payload (this slice): `{ seat: string, room: string, reason?: Reason }`; `reason` ∈ `room_disabled`, `room_deleted`,
  `member_deactivated`, `other_request_approved`, `replaced`. No names, emails, notes or device data (R3). No rendered
  sentence; the text is built in the UI from kind + payload (SIM-093.2, `src/ui/copy/`).
- Entity ref: request events → `seat_request` + request id; seat events → `seat` + seat id.
- `schema:check` invariants: `org_id not null` (yes), every unique index leads with `org_id` except the id PK (only the
  PK is unique), every FK includes org_id (there are no FKs).
- Downgrade: forward-only (D3). Rolling back the image is safe because the previous image ignores the table; if the
  feature were withdrawn, a later migration drops the table.

## API contract
All four are `withAuth(..., { tier: "user" })`, `Cache-Control: no-store`, `export const dynamic = "force-dynamic"`.
The caller's member is resolved from the verified `sub` in the token `org` (`select id from members where org_id = $1
and sub = $2`); with `access === "super_admin"` there is no member (same rule as `src/server/chat/chat.ts:110`).
The handlers return only 200 / 400 / 404 / 503 themselves; 401/403 (`unauthenticated`, `forbidden`,
`member_deactivated`, `org_required`) come only from the wrapper, before any side effect (R7).

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/me/notifications` | query `limit` (int 1-50, default 20), `before` (opaque cursor from a previous `nextCursor`) | `{ items: NotificationDto[], nextCursor: string \| null }`, newest first by `(created_at desc, id desc)`, only rows with `created_at > now - 30 d`. No member row → `{ items: [], nextCursor: null }` | 200; 400 `invalid_request` (bad limit/cursor); 503 `unavailable` (no pool) | user tier, own rows only |
| GET | `/api/me/notifications/unread-count` | none | `{ unread: number }` (own, `read_at is null`, not expired; 0 without a member row) | 200; 503 | user tier |
| POST | `/api/me/notifications/[id]/read` | no body | `{ notification: NotificationDto }`; `read_at = coalesce(read_at, now)` so a re-send keeps the first time | 200; 404 `not_found` (non-uuid id, another member's or org's id, expired, no member row); 503 | user tier |
| POST | `/api/me/notifications/read-all` | no body | `{ updated: number }` (own unread non-expired rows set read; 0 on re-send) | 200; 503 | user tier |

`NotificationDto = { id, kind, entity: { type, id }, payload: { seat?, room?, reason? }, readAt: string | null,
createdAt: string }` (ISO UTC with microseconds, the `ISO` format of `src/server/requests/requests.ts:60`). Cursor =
`<createdAt ISO>_<id>`, opaque to clients, parsed by `parseNotificationCursor`.

No SSE route in this slice (Split proposal).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/notifications/notifications.test.ts` › builders: `requestDecided` approved/rejected (with and without reason), `seatAssigned`, `seatReleased` (each reason) give the right kind, entity and payload | kinds and payload builders |
| same › `retentionCutoff`: exactly 30 × 24 h before `now`; `now` = 2026-12-03T17:00:00Z (00:00 UTC+7) and 2026-12-03T16:59:59.999Z give cutoffs 1 ms apart (no calendar/work-date rounding) | UTC vs UTC+7 boundary, rolling window |
| same › cursor round-trip; `parseNotificationCursor` rejects missing `_`, bad ISO, non-canonical uuid, over-long input | pagination bounds |
| same › `validateNotificationListQuery`: default 20; `limit` 0, 51, -1, "1.5", "abc" → invalid; 50 ok; unknown params ignored | pagination bounds, validation |
| same › `toNotificationDto` drops unknown payload keys, keeps Vietnamese-diacritic room/seat codes unchanged, null `readAt` | DTO, empty/null fields, diacritics |
| `src/lib/realtime/signal.test.ts` › `buildMemberSignal` emits exactly `{org, member, kind}`; unknown kind throws; room builder unchanged | D93 signal payload |
| `src/server/notifications/write.test.ts` › empty events → no query; insert passes `actorSub` and `now`; retention delete after the insert with `limit 200 ... for update skip locked`; one `pg_notify` on `simap_member_events` per distinct inserted recipient; 0 inserted rows → no delete, no notify | write helper |
| `src/server/notifications/notifications.db.test.ts` › approve: one `seat_request_approved` for the subject, no `seat_assigned` | AC1 |
| same › approve: each auto-rejected rival gets one `seat_request_rejected` (`other_request_approved`) | AC1, REG-02 |
| same › reject: one `seat_request_rejected` for the subject; subject = actor → none; no-op on a decided request → none | AC1, self-action, no-op |
| same › rolled-back domain write leaves no notification (approve that ends in a refusal after the occupant write, or a forced error) | same transaction |
| same › setOccupant assign / replace / remove / self / noop (as in AC table) | AC2 |
| same › releaseSeat (own seat) writes none | AC2 self-action |
| same › disableRoom: per released seat and per rejected request; the acting Admin's own seat/request → none | AC2, D125 |
| same › deleteRoom(force) with occupants and pending requests; deleteRoom (direct) of a room with only pending requests notifies those requesters | AC2, D125, Assumption A5 |
| same › deactivateMember(release) and requestMemberRemoval: `seat_released` (`member_deactivated`) per released seat for the deactivated member; their cancelled requests → none; deactivateMember without seats → none | AC2, D125 |
| same › super-admin-style actor (sub with no member row) → every affected member notified | actor resolution |
| same › list newest first + keyset paging across equal `created_at` (rows from one transaction) without gaps or duplicates; limit bounds | AC3, pagination |
| same › org and member isolation for list, count, mark one, mark all | AC3, R6 |
| same › mark one idempotent; mark all idempotent; expired row cannot be marked (404) | AC3 |
| same › retention: deletes recipients' rows with `created_at <= now - 30 d`, keeps `now - 30 d + 1 ms`, leaves other members' expired rows, deletes at most 200 per write; reads skip expired rows | AC4 |
| `src/app/api/me/notifications/notification-routes.test.ts` › each handler: 503 without pool; GET list 400 on bad `limit`/`before` before calling the service; POST [id]/read 404 on a non-uuid id without calling the service; service `not_found` → 404; passes `ctx.scope`, `ctx.sub`, `ctx.access`; `no-store` header; 401 without a bearer comes from the wrapper | API, R7 |

## Approach
1. Migration + README + `schema-check.mjs` section 20 (as above). Run `pnpm migrate`, `pnpm schema:check`,
   `pnpm migrate:smoke` locally against `compose.dev.yml` Postgres.
2. `src/lib/notifications/types.ts`, `build.ts`, `src/lib/validate/notifications.ts`, `signal.ts` additions, with unit
   tests (pure, R1 lib → lib only).
3. `src/server/notifications/write.ts` (`import "server-only"`), all SQL through `orgQuery` (`org_id = $1` guard,
   select-from-subselect form like `src/server/audit/write.ts:22-24`):
   - If `events` is empty, return 0.
   - Insert in one statement: `insert into notifications (org_id, member_id, kind, entity_type, entity_id, payload,
     created_at) select o.org_id, m.id, e.kind, e.entity_type, e.entity_id, e.payload, $3::timestamptz from (select
     $1::uuid as org_id) o cross join unnest($4::uuid[], $5::text[], $6::text[], $7::uuid[], $8::jsonb[]) as e(member_id,
     kind, entity_type, entity_id, payload) join members m on m.org_id = o.org_id and m.id = e.member_id where o.org_id =
     $1::uuid and m.sub <> $2::uuid returning member_id`. The join keeps only recipients of this org (R6) and drops the
     actor's own rows by `sub` (a portal Admin / super-admin with no member row always counts as "someone else"). It
     reads `members` without a lock; there is no FK, so no KEY SHARE lock is taken (see Data model).
   - Retention, one bounded statement for the distinct inserted recipients (chat pattern, `chat.ts:172-180`): `delete
     from notifications where org_id = $1 and id in (select id from notifications where org_id = $1 and member_id =
     any($2::uuid[]) and created_at <= $3::timestamptz - interval '30 days' order by created_at, id limit 200 for update
     skip locked)`. The cutoff comes from the injected `now`, never `now()`.
   - Signal: one statement, `select pg_notify($2, x) from (select $1::uuid as org_id) o cross join unnest($3::text[]) x
     where o.org_id = $1::uuid`, one `buildMemberSignal(org, member, "notification")` per distinct recipient (ids and
     kind only, delivered on commit, dropped on rollback, D93 (1)). No listener consumes it yet (slice 2); a NOTIFY
     with no listener is discarded by Postgres.
   - Callers run it last in their transaction, after their audit rows: it takes no room/seat/member lock, so the lock
     order at `rooms.ts:224-237` is unchanged.
4. `src/server/notifications/read.ts`: resolve the member (none for `super_admin` access); list with `created_at >
   cutoff` and keyset `(created_at, id) < ($cursorAt, $cursorId)`, `limit + 1` to compute `nextCursor`; count with the
   partial index; mark one `update ... set read_at = coalesce(read_at, $now) where org_id = $1 and member_id = $2 and
   id = $3 and created_at > cutoff returning ...` (no row → `not_found`); mark all `... and read_at is null and
   created_at > cutoff`. Reads take `now` as a parameter (default `new Date()`).
5. Wire the paths (exact lines in Files table). Each builds its event list with the pure builders and calls
   `writeNotifications` once:
   - `approveRequest`: `requestDecided(subject, id, "approved", seat)` + one `requestDecided(rival.subject_id, rival.id,
     "rejected", seat, "other_request_approved")` per rival. No `seat_assigned` (AC1: one notification). The hook stays
     out of `writeOccupant` (F2 of the architect consult).
   - `rejectRequest`: `requestDecided(req.subject_id, id, "rejected", seat)` (`lockRequest` already returns
     `subject_id`, `requests.ts:103-107`).
   - `setOccupant`: `assign` → `seatAssigned(v.memberId)`; `replace` → `seatAssigned(v.memberId)` +
     `seatReleased(seat.occupant_id, "replaced")`; `remove` → `seatReleased(seat.occupant_id)`; `noop` / refusals →
     nothing (returns earlier).
   - `releaseSeat`: no call; `decideRelease` only lets the occupant release (REG-03 own action).
   - `disableRoom`: `seatReleased(..., "room_disabled")` per `released` seat; `requestDecided(subject_id, q.id,
     "rejected", ..., "room_disabled")` per rejected row.
   - `deleteRoom`: read occupants and pending requests (both after the seat locks, before any write; requests are
     cascaded by `delete from seats`, so this read must come first); `seatReleased(..., "room_deleted")` /
     `requestDecided(..., "rejected", ..., "room_deleted")`.
   - `deactivateLocked`: read occupied seats before the release update; `seatReleased(id, seat, "member_deactivated")`
     each. Cancelled requests and handoffs: no notification.
6. Four route handlers (pattern `src/app/api/me/push/subscription/route.ts`): validate (400) → pool (503) → service →
   `apiError(r.status, r.code)` or JSON. No status after a write except the service's 404 (which writes nothing).
7. Update the existing fake-db unit tests only where the new statements break them; write the DB tests.
8. Run Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; locally
   `pnpm test:db` and `pnpm schema:check`.

CLAUDE.md rules: R1 (lib pure, server `server-only`, routes the only entry, `@/` imports, `check:layers`); R2 (one
expand-only migration, no edit of applied files); R3 (no new env, payload holds codes only, the signal holds ids
only); R5 (tests above); R6 (every query `org_id = $1` via `orgQuery`, member from the verified `sub`, the recipient
join on members of the same org); R7 (handlers never return 401/403; mark-read idempotent).

## Specialist input used
- Architect F1/F2, Rec 1-2: adopted (one helper, called per path, not inside `writeOccupant`; avoids the double
  notification on approve). Correction: `lockRequest` already returns `subject_id` (`requests.ts:103-107`); only the
  rivals update and the disable update need `subject_id` added.
- Architect Rec 3 (no trigger): adopted, per-path DB tests are the safety net, plus the lock-order comment line.
- Architect Rec 4 (`simap_member_events`, own channel and builder): adopted for the write side; listener, hub key space
  and `GET /api/me/events` go to slice 2 (Split proposal). Answers architect OQ1 / DB OQ3.
- Architect Rec 5 (bigint id): rejected for uuid (DB consult): the route id is validated with `isCanonicalUuid` like
  every other id, and keyset on `(created_at, id)` does not need ordered ids.
- Architect Rec 5 / DB table draft, member FK: **rejected**. Both proposed `(org_id, member_id) references members`.
  The FK check takes KEY SHARE on the recipient's members row while the writer holds room/seat/request locks, and
  `deactivateLocked` holds that row `for update` (`manage.ts:258`) before waiting for the room `for share` (399) and
  the request rows (464-470). Example: `disableRoom` holds the room `for update` and would wait on an occupant's KEY
  SHARE while that occupant's deactivation waits on the room. Same pattern for approve's rivals. Without the FK no lock
  is taken; members are never deleted and recipients are joined through `members` of the org, so the value stays valid.
- Architect Rec 6 / DB retention: adopted (rolling 30 × 24 h with injected `now`, filter on reads, bounded skip-locked
  delete). Changed to one statement over all recipients of the write (`member_id = any(...)`, total limit 200) instead
  of one per recipient, as the DB consult's fan-out note recommends.
- Architect Rec 7 / DB lock-order risk: adopted (notifications written last; no FK makes it lock-free).
- DB indexes: adopted both; the partial unread index also carries `created_at` so the count's 30-day filter stays
  inside the index.
- DB kind list: widened to all D118 kinds now, because SIM-093.3 (backlog: areas api/security, gate none) cannot ship a
  migration to widen the check. Reasons stay in `payload.reason`, not separate kinds (DB recommendation).
- DB payload: store seat and room codes plus reason only; no actor name or id (DB risk "pick one explicitly"; picked
  the privacy-safe option).
- DB `unique (org_id, id)`: dropped (nothing references the table; `schema:check` exempts the PK).
- DB OQ6: `NOTIFICATION_LIMITS` in `src/lib/notifications/types.ts` (page 20, max 50, batch 200).
- DB "deleteSeat cascades pending requests silently": not in scope, follow-up.
- Architect risk "connection budget" (two SSE streams per tab): carried to slice 2.

## Assumptions
Defaults picked where the spec is silent; Ming can override at the plan gate.
- A1 Kind names for SIM-093.3 (`device_transfer_waiting`, `device_return_confirmed`, `device_extension_approved`,
  `device_extension_rejected`, `work_seat_request`, `work_device_return`, `work_device_extension`) are fixed now in
  the check constraint so SIM-093.3 needs no migration. If SIM-093.3 needs another kind, it needs a migration (and a
  gate).
- A2 No member FK (reason in Specialist input). This differs from the chat/push table convention; the migration
  comment and the README say why.
- A3 "Moved" has no own kind: there is no atomic move endpoint, so a move is release + assign (two notifications, two
  transactions), and a replace gives the displaced member `seat_released` (`replaced`) and the new one `seat_assigned`.
- A4 "Someone else" is decided by `sub`: the insert drops rows whose recipient has the actor's `sub`. An actor with no
  member row (portal Admin, D86 super-admin) notifies every affected member.
- A5 Any room delete that drops pending requests notifies those requesters (`seat_request_rejected`, `room_deleted`),
  also a direct (non-forced) delete of a room that has no occupants or devices but has pending requests
  (`canDeleteDirectly` ignores requests, `src/lib/rooms/delete-impact.ts:4-6`). The spec names "forced room delete";
  the requester loses the request the same way in both cases.
- A6 Deactivation: the deactivated member gets `seat_released` (`member_deactivated`) per released seat (D125); they
  can read it only after a reactivation within 30 days (MEM-01). Their cancelled pending requests are not notified
  (cancelled ≠ rejected; D125 names only the release).
- A7 Several events for one member in one transaction (e.g. two seats released by one room disable) give one row each
  ("one row per event per recipient", §4); only one `pg_notify` per recipient per transaction.
- A8 `super_admin` access reads as "no member" (empty list, 0 unread, 404 on mark one), as chat does
  (`chat.ts:110`).
- A9 The signal is emitted on `simap_member_events` with no consumer until slice 2; D93's room channel and payload are
  unchanged, and seat writes still send no room signal (D93: "Seat assignment ... send no signal").
- A10 Coverage drift: future seat-changing paths (first: SIM-094 import) must call `writeNotifications`; noted in the
  `rooms.ts` lock-order comment.
- A11 Retention is total-bounded per write (200 rows across the write's recipients). A member who never gets a new
  notification keeps expired rows that reads never show; accepted by the spec ("no cron").
- Hotspots: no ticket is IN_PROGRESS, REVIEW or DONE on the board. Backlog tickets that will touch the same files:
  SIM-097 (`src/server/members/manage.ts`), SIM-094 (new seat writes), SIM-093.3 (`write.ts`, kinds). Expect rebases
  there, not here.

## Blocking questions
None.

## Split proposal
The full ticket (table, writer, 6 paths, 4 routes and the member SSE stream with hub/listener changes) is about 650
changed product lines before tests, more than one implement/review cycle.

- **Slice 1, this plan (SIM-093):** migration, lib kinds/builders/validators, `writeNotifications` (insert, retention,
  `pg_notify` on `simap_member_events`), wiring in the 6 paths, the 4 read/mark routes, tests. About 450 product lines.
  Meets AC1-AC4 and the "emits the signal" line on the write side.
- **Slice 2 (new ticket, proposed SIM-093.4, "Notifications: member SSE stream"; areas api, security; gate none, no
  High path):** `MEMBER_EVENTS_CHANNEL` second `LISTEN` in `src/server/realtime/listener.ts` (same connection, no new
  env); `parseMemberSignal` in `src/lib/validate/`; a second key space `org:member:<id>` in `src/server/realtime/hub.ts`;
  `GET /api/me/events` (user tier, 503/cap/token-exp/60-min as D93 (3), member resolved from `sub`); decide the
  two-streams-per-tab budget (A8 cap 500, browser ~6 per origin) before SIM-093.2. SIM-093.2 (bell) should then depend
  on SIM-093.4, or start with polling and add the stream after.
