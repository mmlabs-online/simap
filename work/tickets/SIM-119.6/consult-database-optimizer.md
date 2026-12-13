# Consult — database-optimizer — SIM-119.6

Consult report, SIM-119.6 (storage and API for the room plan image). I read the ticket, the chat_images migrations, src/server/chat/images.ts, src/server/audit/write.ts and the spec LAY-08 Phase 2 text. I did not run any DB checks. The §4 "Room plan image" row is on spec line 150, which was too long to display, so I did not read it. The wording below follows LAY-08 and the ticket.

## Findings
- `rooms` already has `rooms_org_id_key unique (org_id, id)` (init.sql:74). The composite FK `(org_id, room_id) -> rooms (org_id, id)` needs no new index or constraint on `rooms`.
- The chat precedent splits NOT VALID and VALIDATE across two files only because it adds checks to an existing populated table. A new empty table gets all its checks inline, so no `_validate` file is needed.
- The chat precedent caps `size_bytes` at 1048576. This ticket needs 2 MB, so the cap must change.
- `writeAudit(c, scope, {actorSub, action, entity, entityId, meta})` exists and runs inside the caller's transaction. `orgQuery` requires `org_id = $1` in every statement and uses the `select ... from (select $1::uuid as org_id) o where o.org_id = $1::uuid` form for inserts.

## Recommendations

### 1. Migration `db/migrations/<ts>_room_plan_image.sql`
One file, expand-only, in the style of the chat_images header comments. Start with `set local lock_timeout = '5s';`.

```sql
create table room_plan_image (
  org_id uuid not null,
  room_id uuid not null,
  mime text not null,
  width integer not null,
  height integer not null,
  size_bytes integer not null,
  sha256 bytea not null,
  bytes bytea not null,
  opacity smallint not null default 40,
  version integer not null default 1,
  uploaded_by uuid not null,
  uploaded_at timestamptz not null default now(),
  constraint room_plan_image_pkey primary key (org_id, room_id),
  constraint room_plan_image_room_fkey foreign key (org_id, room_id)
    references rooms (org_id, id) on delete cascade,
  constraint room_plan_image_mime_check check (mime in ('image/png','image/jpeg')),
  constraint room_plan_image_dims_check check (width between 1 and 2048 and height between 1 and 2048),
  constraint room_plan_image_size_check check (size_bytes between 1 and 2097152 and size_bytes = octet_length(bytes)),
  constraint room_plan_image_sha256_check check (octet_length(sha256) = 32),
  constraint room_plan_image_opacity_check check (opacity between 0 and 100 and opacity % 10 = 0),
  constraint room_plan_image_version_check check (version >= 1)
);
alter table room_plan_image alter column bytes set storage external;
```

- **Size limit.** Use 2097152 (2 MiB) in the check, and use the same constant in the validator and the body cap in `read-bytes`. If the spec means 2,000,000 bytes, align all three. Pick one and state it in the plan. The check should be the loosest limit that cannot be exceeded, so 2 MiB is safe either way.
- **`uploaded_by`.** Use the Identity `sub` as uuid, as `audit_log.actor_sub` does. Do not FK it to `members`. A super_admin has no member row (see `memberId = null` in chat), so an FK would break D86 grant uploads.
- **Primary key.** `(org_id, room_id)` is the PK, so no extra index is needed. There is no org-wide sum or sweep, so no `created_at` index.
- **`opacity` default.** 40 satisfies the step-10 check.
- **No NOT VALID / VALIDATE.** The table is new and empty. The chat precedent does not apply here, and the header comment should say so.
- **Header comments.** Rollback is forward-only: the previous image ignores the table. Withdrawing the feature means a later migration drops the table. The previous image's room delete still works, because the cascade is a DB-side FK action.

### 2. Locking on `rooms`
- `ADD FOREIGN KEY` to an empty new table takes `SHARE ROW EXCLUSIVE` on `rooms`. That blocks room writes briefly until the migration commits. There is no scan, because the new table is empty. `lock_timeout = 5s` bounds the wait.
- Creating the FK inside `CREATE TABLE` is the same as a later ALTER here. Keep it inline.
- Runtime: PUT must take `select ... from rooms where org_id=$1 and id=$2 for share`. This keeps a concurrent room delete from racing the insert, which would produce an FK error (23503) instead of a clean 404. It matches the chat precedent. Missing row means 404. Do not lock `rooms` any harder.
- The room delete cascade deletes the image in the same transaction. That satisfies the AC without code, but the delete route needs a DB test.

### 3. Replace in one transaction (PUT)
- Start with `inTx`. Take the room `for share` lock (404 if absent).
- Use a single upsert:
```sql
insert into room_plan_image (org_id, room_id, mime, width, height, size_bytes, sha256, bytes, uploaded_by, uploaded_at)
select o.org_id, $2::uuid, $3, $4::int, $5::int, octet_length($6::bytea), sha256($6::bytea), $6::bytea, $7::uuid, now()
from (select $1::uuid as org_id) o where o.org_id = $1::uuid
on conflict (org_id, room_id) do update set
  mime = excluded.mime, width = excluded.width, height = excluded.height,
  size_bytes = excluded.size_bytes, sha256 = excluded.sha256, bytes = excluded.bytes,
  uploaded_by = excluded.uploaded_by, uploaded_at = excluded.uploaded_at,
  version = room_plan_image.version + 1
returning width, height, opacity, version, size_bytes
```
- Compute `sha256` and `octet_length` in SQL so they describe exactly the stored bytes, as chat does.
- **Opacity on replace.** The spec says "replaces the image" and does not mention opacity. Recommend keeping the existing opacity, since the update leaves it out. Put this in the plan as a stated choice. Resetting it would be the other option.
- **Version.** On conflict, the `version + 1` expression uses the existing row, which is correct. The first insert gets 1.
- Then call `writeAudit` with action `room.plan_image_set`, entity `room`, entityId the room id, meta `{width, height, size}`. Do not put bytes or sha256 in the audit.
- The table is only written inside this transaction, so no extra lock is needed. Concurrent PUTs serialize on the row lock, and each bumps the version once.
- Validation (type, header, size, sides, APNG) must finish before `inTx` opens. This gives "nothing is written" on 422 for free.
- **R7.** The Admin auth wrapper runs first. Every 404 or 422 comes before the write. Never return 401/403 after the upsert.

### 4. Query shapes
- **Metadata only (GET 304 path).** `select mime, encode(sha256,'hex') as sha from room_plan_image where org_id=$1 and room_id=$2`. This is the same two-step as `readChatImage`. If `etagMatches(ifNoneMatch, etag)` is true, return 304 without reading bytes. Otherwise run `select bytes from room_plan_image where org_id=$1 and room_id=$2`. Because `bytes` is `storage external` (TOASTed), the metadata select never detoasts it. Never use `select *` on this table.
- **Editor room read.** Add this only for Admins, as a left join or a scalar subquery on the room read:
  `left join room_plan_image p on p.org_id = r.org_id and p.room_id = r.id` selecting only `p.width, p.height, p.opacity, p.version`.
  Alternatively run a separate metadata-only query. Either way never name `bytes`. Map no row to `planImage: null`. Non-Admins must not get the key, not even as null. The Admin check should be in the route or DTO mapper, not left to the client.
- **PATCH.** `update room_plan_image set opacity = $3::smallint where org_id=$1 and room_id=$2 returning width, height, opacity, version`. No row means 404. Do not bump `version`. The AI run checks version against the image bytes, and an opacity change should not invalidate a run. Add a comment saying so. No audit, no `notifyRoom`. The route validates opacity as an integer 0..100 with `% 10 == 0` and returns 400 otherwise. The CHECK is only a backstop.
- **DELETE.** `delete from room_plan_image where org_id=$1 and room_id=$2 returning width, height, size_bytes`. No row means 404. Then call `writeAudit` with `room.plan_image_remove` in the same transaction.
- **ETag.** Use the quoted hex sha256, as chat does, and reuse `etagMatches` from `@/server/drive/image-flow`. Send `Cache-Control: private, no-cache` on both 200 and 304. On 200 send `Content-Type` from the stored mime and `X-Content-Type-Options: nosniff`. A PUT response is not cacheable.
- **Room-level visibility.** Do not use `visibleRoomSql`. This is Admin only, so a plain org-scoped room lookup applies. Disabled rooms are allowed, since the spec says upload works whether or not the room is occupied. Do not add a `disabled` refusal.

### 5. R6
- Every statement carries `org_id = $1` from the verified scope via `orgQuery`.
- The FK is composite, so an image can never point at another org's room.
- Check room existence in the same org first. A foreign room id gives 404 on every verb, and the same for "no image".

### 6. Tests (`pnpm test:db`)
- **Replace.** The first PUT gives version 1 and the default opacity of 40. A second PUT gives version 2, with new bytes, sha256 and size. The row count stays 1, and opacity is kept (or reset, per the choice made).
- **PATCH.** It changes opacity and leaves the version. Values 5, 101 and -10 are refused at the route (400), and a direct SQL insert or update of the same values is refused by the CHECK.
- **Cascade.** Deleting the room through the delete path removes the image row. Another room's image remains.
- **Cross-org.** Org B's token on org A's room gets 404 on GET, PUT, PATCH and DELETE, and nothing is written. A direct insert with `org_id` A and an org B `room_id` fails on the FK.
- **Checks via direct SQL.** Each of these must be refused: mime `image/gif`, width 0 and 2049, height 0 and 2049, `size_bytes` not equal to `octet_length(bytes)`, a size over 2097152, and a sha256 of 31 bytes.
- **Audit.** PUT writes exactly one `room.plan_image_set` row, and replace writes another. The meta has width, height and size and no bytes or sha256. DELETE writes `room.plan_image_remove`. PATCH writes nothing. A 422 or 404 writes no image row and no audit row.
- **304.** GET with a matching `If-None-Match` returns 304 with no body, and with a stale tag returns 200.
- **Auth.** A non-Admin gets 403 before any side effect, and a member of the room who is not an Admin cannot read the image. The editor read has `planImage` for an Admin and no key for a non-Admin, if that route is reachable by a non-Admin.
- **Read shape.** The editor room read selects no `bytes`. This is a code review point, or a grep test.
- **Concurrency (optional).** Two simultaneous PUTs end at version 3 with no 23505.
- **Migration.** `pnpm migrate:smoke` and `pnpm schema:check` pass. Check whether the schema check keeps a table or constraint list that needs `room_plan_image` added.
- **Unit tests.**
  - The validator accepts a PNG and a JPEG, and refuses APNG, a bad header, a mismatched declared type, a side over 2048 and a size over the cap. 2 MB gives `image_too_large` and a bad header gives `image_invalid`.
  - A metadata-stripped PNG and JPEG produce stored bytes without EXIF, GPS or text chunks.
  - Check that `width * height` is bounded by 2048 x 2048 before any decode.
  - Check that the body cap fires on a chunked body without Content-Length.
  - Map each route error code.

## Risks
- **Size unit mismatch.** If the validator, the body cap and the CHECK disagree on 2 MB, a valid upload could pass the validator and fail the CHECK as a 500. Use a single exported constant.
- **Strip changes the size.** The CHECK sees the size after stripping. Apply the cap to the received bytes, and also check the stripped result, which is always smaller or equal.
- **Bytes in memory.** A 2 MB upload is read fully and sent as a bind parameter. This is fine for one image, but keep the streamed body cap so oversized bodies are never buffered.
- **Row size.** `bytes` is `storage external` (TOAST), so a replace rewrites the old toast data. This is small and acceptable. There is no org cap, per the spec.
- **ROO-01 delete text.** The ticket's PM flag stands. The ROO-01 text may need one line saying the plan image goes with the room by cascade.
- **Dev DB.** An old image running against the new schema is fine, because it ignores the table.

## Open questions
1. Is 2 MB 2,097,152 bytes or 2,000,000? I recommend 2,097,152.
2. Should replace keep the existing opacity? I recommend keeping it.
3. Should PATCH leave `version` unchanged? I recommend yes, and the AI-run staleness check (409 `plan_image_changed` in 119.6d) then compares only bytes versions.
4. Is `uploaded_by` the `sub` with no FK acceptable? I recommend yes, because of super_admin.
5. I did not read the §4 row and the §8 Config text in full (the spec row is a long line). If it names column names or limits that differ from the above, the spec wins.

Files: /home/user/wt-SIM-119.6/work/tickets/SIM-119.6/ticket.md, /home/user/wt-SIM-119.6/db/migrations/20261211150000_chat_images.sql, /home/user/wt-SIM-119.6/db/migrations/20261211150100_chat_images_validate.sql, /home/user/wt-SIM-119.6/db/migrations/20261120150000_init.sql, /home/user/wt-SIM-119.6/src/server/chat/images.ts, /home/user/wt-SIM-119.6/src/server/audit/write.ts, /home/user/wt-SIM-119.6/docs/spec-v1.md (line 150, lines 886 to 940).
