## Findings

**Conventions (db/migrations/README.md, 20261201120000_room_chat.sql, 20261202160000_push_subscriptions.sql, init.sql)**
- Org tables: `org_id uuid not null`, no FK to orgs. Every FK is composite `(org_id, x) references t (org_id, id)`. Every unique key and every index except the pkey starts with `org_id`. `pnpm schema:check` verifies this from the catalogue. Constraints and indexes are named `<table>_<cols>_key|_fkey|_check|_idx`. Enums are `text` plus a named check. Ids are `uuid default gen_random_uuid()`; the chat table uses a bigint identity only because it needs cursor ordering.
- Member FKs never cascade, because members are never deleted; they are only `status='deactivated'`. Room and seat FKs cascade where the child is meaningless without the parent (`chat_message`, `chat_read`, `seat_requests`).
- Chat retention (chat.ts ~L172-180, run after the insert in the POST): `delete from chat_message where org_id=$1 and id in (select id ... where org_id=$1 and room_id=$2 and created_at <= $3 - interval '7 days' order by id limit <cleanupBatch> for update skip locked)`. The cutoff is computed from the injected `now`. Reads also filter by `created_at`, so a backlog never shows.
- Signal: `notifyRoom(c, scope, roomId, kind)` in src/server/realtime/notify.ts does `pg_notify` inside the caller's transaction. `RoomSignalKind` lives in src/lib/realtime/signal.ts and is room-keyed. D93's "room/member signal" therefore needs a check. Is there a member-keyed signal, or must a new kind (e.g. "notification") be added with the room id? The signal payload must carry ids and kind only.
- Spec §4 Notification row (L152): org, member (recipient), kind, entity ref (entity type + id), payload summary, read_at (optional), created_at. The entity ref is a plain value and not a FK. Retention is "reads skip older rows, each write deletes the recipient's expired rows (bounded)". Spec NTF-01 (L960-963) says another member's id answers 404 and mark-read is idempotent.

**Write paths that must emit notifications (all in one `inTx`, all already hold the member/seat locks)**
1. `approveRequest` (src/server/requests/requests.ts L169): approved, to `subject.id`. Auto-rejected rivals (the `rivals` update, L228) get "rejected" notifications too. The ticket says "request decided", so rivals are in scope. The `rivals` query returns only `id`, so it must also return `subject_id`. The actor may be the subject; skip if `actor.id === subject.id`.
2. `rejectRequest` (L255): to the request's subject. The `lockRequest` row must expose `subject_id`. The subject may also be the actor; skip then. `cancelRequest` is the requester's own action: no notification.
3. `setOccupant` / `writeOccupant` (src/server/seats/seats.ts L317, used by `setOccupant` L443 and `approveRequest`): the single choke point for assign, replace and unassign. It knows `seat.occupant_id` (old) and `memberId` (new) but not the actor's member id (only `actorSub`). Recipients: new occupant ("assigned") and old occupant ("released" or "replaced/moved"), each skipped when it is the actor. The actor member id can be resolved from `sub` (`select id from members where org_id=$1 and sub=$2`, as `releaseSeat` does). A super-admin actor with no member row notifies everyone. Putting the helper in `writeOccupant` covers PUT occupant and approve. But `approveRequest` calls `writeOccupant` and would then also emit "seat assigned", so a double notification (one "request approved", one "seat assigned"). Decide one: either pass an option to suppress the seat event or fold it into the decided one. AC says "one notification" for deciding a request.
4. `releaseSeat` (seats.ts L503): releases by a Manager+ notify the occupant. Self-release (`decideRelease` allows `actorMemberId === occupant`) notifies nobody.
5. `disableRoom` (src/server/rooms/disable.ts L116-159): `released` (id, code, occupant_id) gives the seat-released recipients; `rejected` returns `q.id, s.code` and needs `q.subject_id` added. The actor is the Admin. Note that the actor may be a released occupant or requester; skip those.
6. `deleteRoom` (src/server/rooms/rooms.ts L238): it does not read occupants or requests today (only `impactOf` counts). It must select occupant ids and pending requesters (before `delete from seats`) and write notifications before the cascade. The entity ref cannot be a FK, since the room and seats vanish. Put the room code in the payload.
7. `deactivateMember` (src/server/members/manage.ts L382 `deactivateLocked`, `release` branch L427): the released seats' occupant is the deactivated member. Its pending requests are set to `cancelled`, not rejected (L467). See open question 1. The sync-leave path (member_sync migration, 20261202120000_member_removal) probably reuses `deactivateLocked`; the implementer must confirm.
8. `deleteSeat` cascades away pending requests silently; not in the ticket scope. Note as a follow-up.
- `moveSeat` in presence.ts is a check-in seat move, not a seat assignment; not notified. There is no atomic "move" in the write paths: a move is an unassign plus an assign (two PUTs), so "moved" is covered only as released + assigned events (or "replaced" from `seat.replace`). Do not invent a move kind unless the spec requires it.

## Recommendations

**Table (migration `2026120X…_notifications.sql`, expand-only, new table, previous image ignores it)**
```sql
create table notifications (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  member_id uuid not null,
  kind text not null,
  entity_type text not null,
  entity_id uuid null,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz null,
  created_at timestamptz not null default now(),
  constraint notifications_org_id_key unique (org_id, id),
  constraint notifications_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint notifications_kind_check check (kind in (...)),
  constraint notifications_entity_type_check check (entity_type in ('seat','seat_request','room')),
  constraint notifications_payload_check check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 1024)
);
```
- Member FK: no cascade (members are never deleted), as chat and push do.
- Entity ref: `entity_type` text with a check, `entity_id uuid` plain value, no FK (spec L152). A room-delete notification must outlive the room, so a FK to seats or rooms is wrong. Room, seat, and request deletion therefore never touch notification rows; they just keep a dangling ref and the payload holds the display text (room code, seat code).
- Optional: `unique (org_id, id)` is only needed if a later table references notifications (unlikely); keep it only if `schema:check` wants it. Otherwise drop it, since the pkey on `id` suffices and mark-read can filter by `org_id` and `member_id`.
- `kind` check list (named, text): `seat_request_approved`, `seat_request_rejected`, `seat_assigned`, `seat_released`, and `seat_replaced`/`seat_moved` only if the product wants it. A check is cheap to widen later (replace the constraint in a later migration, same as the pixel_look note); SIM-093.3 will add device kinds then. Alternatively add all D118 kinds now to avoid a second constraint rewrite; it is harmless, because nothing writes them until 093.3. I recommend the four plus the room-caused reasons carried as `payload.reason` (`room_disabled`, `room_deleted`, `member_deactivated`) rather than separate kinds.
- Payload: `{ seat?: code, room?: code, by?: displayName|null, reason?: ... }`, 1 KB cap by check; never store emails, notes or device data. The text is built in `src/lib` from kind and payload (pure, unit-tested; UI copy in `src/ui/copy/`).
- Do not store a rendered sentence in the table.

**Indexes**
- List newest-first (keyset on `(created_at desc, id desc)`): `create index notifications_member_created_idx on notifications (org_id, member_id, created_at desc, id desc);`
- Unread count: `create index notifications_member_unread_idx on notifications (org_id, member_id) where read_at is null;`. The partial index is tiny and makes `count(*) where read_at is null and created_at > now()-30d` an index-only-ish scan. The count must also apply the 30-day filter (reads skip expired rows), so filter by `created_at > $now - interval '30 days'` in the count too; with the list index this is a bounded range scan and the partial index may be unnecessary. EXPLAIN on a seeded table to confirm; the expected volume per member is small (tens of rows), so one index could be enough. I would still keep both and let the implementer drop the partial one if the plan does not use it.
- Mark-all-read: `update ... set read_at = $now where org_id=$1 and member_id=$2 and read_at is null and created_at > $now - 30 days` uses the partial index. Mark-one: pkey lookup plus an `org_id`/`member_id` filter (404 otherwise, spec L960); idempotent: `set read_at = coalesce(read_at, $now)`; never re-stamp.
- Retention delete uses the same `(org_id, member_id, created_at)` index.

**Retention on write (per recipient, bounded, skip-locked, same shape as chat)**
```sql
delete from notifications where org_id=$1 and id in (
  select id from notifications
  where org_id=$1 and member_id=$2 and created_at <= $3::timestamptz - interval '30 days'
  order by created_at, id limit 200 for update skip locked)
```
- Run it once per distinct recipient in the transaction, after the insert (like chat), inside the existing transaction; `$3` is the injected `now` (testable, UTC vs UTC+7 boundary test: use an absolute 30 x 24 h interval, not calendar days; D35's UTC+7 only matters for work dates). Limit 100-200; the row volume per recipient per 30 days is small, so one batch normally clears the backlog and the next write continues. Ordering by `created_at, id` matches the index; add `id` as tiebreaker only if the index includes it (it does in the list index above if the delete uses `order by created_at, id`; the index is `created_at desc, id desc`, which Postgres can scan backward, so it is fine).
- `for update skip locked` prevents blocking on a concurrent mark-read of an expired row; acceptable.
- Bulk events (room disable, forced delete with many occupants) should insert in one statement (`insert ... select ... from unnest($uuid[], ...)`, like the chat mention insert), then run one batched delete for `member_id = any($recipients)` rather than a loop; keep the lock ordering the code documents (member, room, seat locks first; notifications last, as it is a leaf table nothing waits on). Notification inserts take only KEY SHARE on `members` via the FK; `deactivateMember` locks the member row `for update`-style first (`lockMember`), and the FK check from another transaction would wait on it. Since both run inside the same transaction here, the deactivated member's own lock is already held; recipients other than the locked one only take KEY SHARE, which does not conflict with `for no key update`. Verify `lockMember`'s lock mode.
- Reads must filter `created_at > now - 30d` too (spec L962).

**Same-transaction emission and signal**
- One server module `src/server/notifications/` (first line `import "server-only"`): `notify(c, scope, rows[])` (insert, retention, signal) used by the paths above, plus list / unread-count / mark-read services. Recipients are always resolved server-side from `members` and the org-scoped `scope`; use the `orgQuery(... select o.org_id from (select $1::uuid) ...)` pattern that every other write here uses.
- Skip rule: `recipient !== actorMemberId`, computed once per transaction.
- Signal: emit after the insert with one `pg_notify` per affected room or per recipient (see Open question 3). Send at most one signal per recipient per transaction.
- API (R7: 401/403 only from the auth wrapper before any side effect; mark-read is idempotent so a re-send is safe): `GET /api/me/notifications?before=<cursor>&limit=` (keyset on `(created_at,id)`, return `nextCursor`, cap limit ~50), `GET /api/me/notifications/unread-count` (or fold into the list response), `POST /api/me/notifications/read` (all), `POST /api/me/notifications/:id/read`. All resolve the member from the token `sub` plus `org`; any user role, since every tier gets it. Another member's or unknown id answers 404 `not_found` (never 403, to not leak). A deactivated member answers the wrapper's `member_deactivated`.
- Tests: unit (kinds/payload builders, skip-self, cutoff boundaries at exactly 30 d, handler checks); DB tests in `pnpm test:db`: row written with the domain change and rolled back with it, org scoping (a member of org B cannot read A's rows), retention delete only removes the recipient's expired rows and respects the batch cap, mark-all idempotent, `schema:check` passes.
- Add a README "Schema" entry in db/migrations/README.md for the table (the file lists every migration), including the rollback note: the previous image ignores the table, so safe.

## Risks
- **Double notification** in `approveRequest` (request-decided plus the `writeOccupant` seat-assigned event). Decide a single owner for the event; AC 1 demands exactly one.
- **Lock order / deadlock:** notification inserts are made while holding member/room/seat locks. FK checks take KEY SHARE on the recipient member row. `deactivateMember` takes member locks first, and `lockMembers` orders ids; inserting rows for members not yet locked (rivals, released occupants) in a different order than another transaction that locks members could create new waits. Insert in sorted member-id order, and only after all domain locks, as the file's lock-order comments require.
- **`deleteRoom` and `disableRoom` fan-out:** a large room may notify up to hundreds of members; use a single multi-row insert and a single batched retention delete, not a per-row loop; otherwise transaction time grows under the room lock.
- **Retention with no cron:** a member who never receives a new notification keeps expired rows forever (dead data, never shown because reads filter by date). It is the spec's accepted trade-off, but the table is unbounded in theory for inactive members; there is no bound except the per-member low volume. Flag it.
- **Payload privacy/size:** keep payload to codes and display names; no PII beyond the actor's display name (consider storing no actor name and resolving at read, since it may be renamed; but a deactivated or renamed actor then shows differently). Recommend storing only the room and seat codes plus actor member id (plain value), resolving the name on read, or storing the display name snapshot. Pick one explicitly.
- **Migration is a High path** (`db/migrations/**`): plan approval is required. Name the file with a timestamp after 20261203120000 (the latest existing, seat_sets).
- **Kind check rewrite later:** SIM-093.3 widens the check; that needs a drop-and-add constraint migration. Either list all D118 kinds now or accept the second migration.
- **Time source:** use the injected `now` for cutoffs and `created_at` in tests, never `now()` in SQL for the cutoff, so the retention boundary is testable (chat does it this way).

## Open questions
1. **Member deactivation (D125, MEM-01):** the occupant being released is the deactivated member, who can no longer sign in (`member_deactivated`) and cannot read the notification. Who is notified: the deactivated member (a dead row, written but never readable), or nobody, or the actor/Managers? Also pending requests are set to `cancelled` there, not `rejected` (manage.ts L467); is "rejected request" notification wanted for the deactivated requester? Recommend: write the row for the deactivated member only if reactivation is possible (is it? check MEM-01), otherwise skip and document. Ask Ming or confirm in the spec.
2. **Replace/move semantics:** when a Manager `PUT`s a new occupant onto a seat held by someone else (`seat.replace`), should the displaced member get "seat released" (recommended) and the new member "seat assigned"? There is no atomic move (member moved A to B = two writes); is the two-event outcome acceptable for "assigned, moved or released"? Do we need a `seat_moved` kind, which would need a cross-request correlation that the code does not have?
3. **Signal shape (D93):** the existing `notifyRoom` is room-keyed, but notifications have a member recipient and a room-deleted event has no surviving room. Is there a member-keyed signal in `src/lib/realtime/signal.ts`, or should we add a `notification` kind that the hub routes per org plus member id? Recipient filtering in the SSE hub must not leak other members' ids to other subscribers of the room (payload carries ids and the kind only).
4. **Super-admin or portal Admin actors without a member row (D86):** they are not members, so "own action" never matches; confirm every affected member is notified in that case (recommended), and `by` is stored as null.
5. **Rival requests auto-rejected on approve** (approveRequest L228) and requests dropped by `deleteSeat` cascade: confirm rivals are notified as "rejected" (recommended, they are a decision) and `deleteSeat` stays silent (follow-up).
6. **Page size, batch size and list cap:** confirm the defaults (list 50, retention batch 200); the chat constant lives in `CHAT_LIMITS.cleanupBatch`, so add a `NOTIFICATION_LIMITS` constant next to it in `src/lib`.
7. Does the old (previous) image need the table? No: it ignores it, so the migration is safe to deploy ahead of the code (R2), and no contract step is needed.

Files examined: work/tickets/SIM-093/ticket.md, docs/spec-v1.md (L152, L264-269, L933-965, L1550), work/decisions.md (D125, D126), db/migrations/README.md, db/migrations/20261201120000_room_chat.sql, db/migrations/20261120150000_init.sql, src/server/chat/chat.ts, src/server/realtime/notify.ts, src/server/seats/seats.ts, src/server/requests/requests.ts, src/server/rooms/rooms.ts, src/server/rooms/disable.ts, src/server/members/manage.ts, src/server/presence/presence.ts.
