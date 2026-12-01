# SIM-081 consult — database-optimizer

## Findings (SIM-081 DB consult, read-only)

**Existing conventions** (db/migrations/README.md, 20261120150000_init.sql, 20261126150000_presence.sql):
- File name `YYYYMMDDHHMMSS_snake.sql`. No begin/commit, no `create index concurrently`. Forward-only. Every FK is `foreign key (org_id, x) references t (org_id, id)`. Every unique key and index except the PK starts with `org_id`. Constraints are named `<table>_<cols>_key|_fkey|_check|_idx`. `pnpm schema:check` enforces the org rule from the catalogue.
- Ids are `uuid default gen_random_uuid()`. `rooms` and `members` both have `unique (org_id, id)`. Members are never deleted, only deactivated. `rooms.code` is unique per org.
- Room delete (src/server/rooms/rooms.ts ~L214-256) runs in one tx: lock the room `for update`, lock its seats, end presence, delete seats, delete the room, write audit. A `chat_message` or `chat_read` FK to rooms with `on delete cascade` therefore needs no service change. The seats-to-rooms FK is RESTRICT, which is why the service deletes seats first.
- Lock order is documented in rooms.ts: member `for update` first, then the room (`for update` to create, delete or rename; `for share` otherwise), then seats in id order, then the rest.
- The active check-in rule is `activeWhere` in src/server/presence/sql.ts: `work_date = today and checked_out_at is null and s.occupant_id = p.member_id`, joined presence to seats to rooms with `org_id` repeated.

**Cursor problem.** The spec says "Id ordered by creation (cursors after/before)". A uuid PK is not ordered, so the message id needs a monotonic key. `bigint generated always as identity` is simplest. A sequence is not gap-free and not commit-ordered. Two concurrent POSTs can commit out of id order, so a poller using `after=<id>` can permanently miss the lower id that commits later. Serialising per room fixes this (see Concurrency).

## Recommendations

### 1. Migration `2026120xxxxxxx_chat.sql` (new tables only, so the previous image ignores them)

```sql
create table chat_message (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  room_id uuid not null,
  author_id uuid not null,
  body text not null,                       -- '' once deleted
  created_at timestamptz not null default now(),
  deleted_at timestamptz null,
  deleted_by text null,                     -- actor sub, like audit; no FK
  del_seq bigint null,                      -- see section 3
  constraint chat_message_org_id_key unique (org_id, id),
  constraint chat_message_room_fkey foreign key (org_id, room_id) references rooms (org_id, id) on delete cascade,
  constraint chat_message_author_fkey foreign key (org_id, author_id) references members (org_id, id),
  constraint chat_message_body_check check (
    (deleted_at is null and char_length(body) between 1 and 500) or (deleted_at is not null and body = '')),
  constraint chat_message_deleted_check check ((deleted_at is null) = (deleted_by is null))
);
create index chat_message_room_idx on chat_message (org_id, room_id, id desc);
create index chat_message_author_time_idx on chat_message (org_id, author_id, created_at desc);
create table chat_read (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  member_id uuid not null,
  room_id uuid not null,
  last_read_id bigint not null,             -- plain value, no FK (messages expire)
  updated_at timestamptz not null default now(),
  constraint chat_read_org_member_room_key unique (org_id, member_id, room_id),
  constraint chat_read_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint chat_read_room_fkey foreign key (org_id, room_id) references rooms (org_id, id) on delete cascade
);
```
- Author FK: no cascade. Members are never deleted, and a deactivated member keeps their name on old messages.
- Room FK: `on delete cascade` on both tables, as in presence. An author FK that is RESTRICT is fine.
- Optionally add `chat_message_org_room_id_key unique (org_id, room_id, id)` if the plan wants it as an FK target. It is not needed.
- `chat_read` needs no extra index because the unique key covers lookups. A room cascade deleting `chat_read` rows scans the unique key only if its leading columns match. It starts with `org_id, member_id`, so a room-side delete would seq-scan. Add `create index chat_read_org_room_idx on chat_read (org_id, room_id)`. This follows the "index every FK" rule, and `chat_message_room_idx` already covers messages.

### 2. Indexes by query
- Latest 50: `where org_id=$1 and room_id=$2 and created_at > now() - interval '7 days' order by id desc limit 50`. This uses `(org_id, room_id, id desc)`, walking down and filtering `created_at`. Because ids and `created_at` grow together, the filter is cheap. `before=<id>` adds `id < $3`. `after=<id>` adds `id > $3 order by id asc limit 50`, and the service should return the page in ascending order.
- Unread count: `count(*) where org_id, room_id, id > last_read_id, author_id <> me, created_at > now()-7d, deleted_at is null`. Decide whether deleted messages count (open question). The same index serves it. It is bounded by the 7-day window and the cleanup.
- Cleanup in POST: `delete from chat_message where ctid in (select ctid from chat_message where org_id=$1 and room_id=$2 and created_at <= now() - interval '7 days' order by id limit 500)`. Alternatively `where id in (select id ... order by id limit 500)`. It is bounded and uses the room index, since the oldest ids come first. Only rows older than 7 days are ever deleted, so cursors stay consistent.
- Compute "now" once per transaction, with `now()` (transaction time) or a parameter that tests can inject, matching how presence passes `NOW`. Use one value for the window and the cleanup so reads and deletes agree.
- Rate limit: `chat_message_author_time_idx` serves it (section 4).

### 3. Reporting deletions to a poller
Options:
- (a) A `deleted_at` cursor: the poll sends `since=<timestamp>` and the server returns rows with `deleted_at > since`. This is fragile because of clock skew and ties. A deletion committing with a transaction `now()` earlier than the poller's cursor can be missed.
- (b) A change sequence (recommended): add `del_seq bigint null` to `chat_message`, set from a sequence at delete time (`nextval('chat_message_del_seq')`). Add a partial index `on chat_message (org_id, room_id, del_seq) where del_seq is not null`. The list response includes `deletedSince` (the max `del_seq` it has seen, or the room's current maximum), and the poll sends `deletedAfter=<n>`. The server returns `[{id}]` for rows with `del_seq > n`. The same commit-order caveat as ids applies to a plain sequence. A per-room delete lock (section 5) removes it.
- (c) Simplest, no new column: each poll re-sends the ids of the loaded window as the client's known set, or the poll re-fetches the last 50. This is heavier and breaks pagination.
- Prefer (b) with `deleted_at` kept for display and audit. A deletion of a message older than the poller's window needs no report, because the poller only holds rows in the window. Bound the deletion list to the 7-day window and cap it (for example 200). A deletion by a retention-expired row is not a deletion event, because the row simply leaves the window.
- Also: an `after` poll that finds no new messages must still return deletions. First-load response should carry the current `deletedSince` so the client has a baseline.

### 4. Rate limit without new infra
Query recent rows from `chat_message` inside the POST transaction, after the check-in check:
`select count(*) filter (where created_at > now()-interval '1 second') as s, count(*) filter (where created_at > now()-interval '1 minute') as m from chat_message where org_id=$1 and author_id=$2 and created_at > now()-interval '1 minute'`. Refuse with 429 `too_many_messages` when `s >= 1` or `m >= 20`. This is exact, needs no table, and survives a restart. It counts deleted rows too, which is correct, because deleting a row clears only the body. The one exception is the retention cleanup, which only removes rows over 7 days old and so never affects a 1-minute window. A separate counter table adds write load and cleanup and gains nothing. Note the limit is per member across all rooms, so the index is on `(org_id, author_id, created_at desc)`, not per room. It is not a distributed limiter, but the spec says single instance.

### 5. Concurrency and locking
- POST should take locks in the documented order: `select ... from members where org_id and sub for share` (or none), then `rooms ... for share` to block a concurrent room delete. Then check the active check-in (presence joined to seats). The room cascade delete takes `for update` on the room, so a share lock prevents inserting into a room being deleted. The FK check also locks the referenced row `for key share`, which conflicts with room `for update`, so the FK already gives safety. Take the explicit lock mainly for ordering.
- Serialise per member for the rate limit: two concurrent POSTs by the same member can both read count 0. Use `pg_advisory_xact_lock(hashtextextended(org_id||member_id,0))`, or lock the member row `for update`. Locking the member row `for update` conflicts with the documented step 0 for member deactivation, so it is consistent, but it is a heavier lock than needed. Recommendation: `pg_advisory_xact_lock` on the member, or `for no key update`. Document it in the lock-order comment.
- Serialise per room for id ordering: an advisory xact lock on the room (or `rooms ... for update`, which is heavy and blocks seat changes, so prefer advisory) during insert makes ids commit in order, so `after` cursors never skip. Cost: posts to one room serialise, which is fine at this size.
- Mark read: `insert ... on conflict (org_id, member_id, room_id) do update set last_read_id = greatest(chat_read.last_read_id, excluded.last_read_id), updated_at = now()`. Forward only, atomic, idempotent. Reject or clamp an id above the room's max message id (a client could set a huge value and hide all future messages): `least($id, (select max(id) ... room))`, or 422 if greater. With expiry, the max may be lower than the stored value, so keep the `greatest`.
- Delete: `select ... for update` on the message row. If already deleted, return 200 and write nothing. Otherwise update `body=''`, `deleted_at`, `deleted_by`, `del_seq`, and write an audit row in the same transaction. Re-check the rights after the lock. Author may delete without being checked in.
- Retention cleanup in a POST can contend with another POST's cleanup of the same rows. Use `for update skip locked` in the subselect to avoid blocking and deadlocks.
- Deletes do not need the room lock in the same order as POST. A delete takes the room `for share` first for consistency, then the message row.

### 6. Tests (`pnpm test:db`)
- Pattern from src/server/presence/presence.db.test.ts: `testPool()` and `assertTestDb()` from `@/test/db/fixtures`, plus `newOrg()`, `addMember`, `addRoom`, `addSeat`. A `world()` helper builds an org with rooms and members. Tests call service functions directly with `(pool, scope, sub, ..., NOW)` and an injectable `NOW`. They assert on `{ok:false,status,code}` results, raw `pool.query` row checks and `auditCount`. Files sit beside the service as `<name>.db.test.ts`.
- Expected new file: `src/server/chat/chat.db.test.ts`. Cases to cover: check-in rule (active, checked out, seat released, other room, super-admin with no member row), org scope (another org's room is 404), rate limit with injected times (1/s, 20/min, boundary just over a second), retention (cleanup bounded at 500, only the room's rows, reads skip older rows), delete rights (author, Admin, Manager 422 `not_allowed`, idempotent second delete writes no audit), room cascade (`chat_message` and `chat_read` gone after `deleteRoom`), read state forward-only, unread count (own messages excluded, window), deletions reported by `del_seq` cursor, and concurrent posts (`Promise.all`) respecting the rate limit.
- Migration checks: `pnpm schema:check` and `pnpm migrate:smoke` should pass. Check whether schema:check has a hard-coded table list that needs an update (grep scripts for it).

## Risks
- Out-of-order commit of identity ids makes `after` cursors skip messages. Mitigated by the per-room advisory lock.
- `now()` inside a long transaction is the transaction start time. Use an injected or statement-level time consistently.
- The unbounded growth risk for rooms that nobody posts to: cleanup runs only on POST, so expired rows linger but are never read. This is acceptable and spec-sanctioned.
- A 500-row cleanup per POST may not keep up if a room is posted to rarely after a burst; reads still skip expired rows, so only storage is affected.
- Unread count with `last_read_id` pointing at an expired or deleted message still works because it is a plain comparison.
- `body` for deleted rows must be cleared in the same UPDATE as `deleted_at`. The check constraint above enforces it.
- Body length check: `char_length` counts code points, matching the spec, but NFC normalisation happens in the validator. The DB check is only a backstop.
- Rollback to the previous image is safe (it ignores the new tables).

## Open questions
1. Do deleted messages count in the unread count? Recommend no.
2. Deletion report: choose (b) `del_seq`, or accept a simpler `deleted_at` cursor with a small overlap window?
3. Should the id be `bigint identity` (recommended) or a `uuid` with a separate `seq` column? The spec says "id ordered by creation".
4. Mark-read: clamp the id to the room's maximum, or reject with 422 when above it?
5. Should the 1/s and 20/min limits count deleted messages? Recommend yes.
6. Split into `.1` (migration + post/list) and `.2` (delete, read state, unread)? The migration and cursors are the riskiest part, so the split is reasonable.

Relevant files: /home/user/simap/db/migrations/README.md, /home/user/simap/db/migrations/20261126150000_presence.sql, /home/user/simap/src/server/presence/sql.ts, /home/user/simap/src/server/presence/presence.db.test.ts, /home/user/simap/src/server/rooms/rooms.ts, /home/user/simap/src/server/db/tx.ts, /home/user/simap/docs/spec-v1.md (L828-876, L147-148).
