## Findings

1. **A single-file `not valid` then `validate` does not shorten the lock.** The migrator runs each file in one transaction. `ADD CONSTRAINT ... NOT VALID` takes ACCESS EXCLUSIVE on `chat_message`, and that lock is held until commit. A `VALIDATE` in the same file therefore scans the table while writes are still blocked. The trick only helps if validate runs in a later transaction (a second file). `set local lock_timeout = '5s'` (precedent: room_disable, seat_sets, chat mention) bounds the wait to acquire locks, not the scan time.
2. **Old and new body checks conflict during the window.** While both are present, an image row (`has_image` true, body '') fails the old check. That is harmless, because no code posts images until SIM-203. Text posts, unsend and room delete from the previous image set `has_image` to the default false, so they satisfy the new check.
3. **The existing check name is mapped in tests.** schema-check test 16 asserts 23514 with constraint `chat_message_body_check` (empty body, 501 code points, deleted row with body 'x'). I found no `select *` or `returning *` on `chat_message` in `src/`, and no `src/` code referencing the constraint name. The previous image therefore ignores the new columns.
4. **Lookups.**
   - `chat_message_org_id_key (org_id, id)` already exists, so the composite FK target is ready.
   - A cascade from the message to its image uses the `chat_image` PK `(org_id, message_id)`, so no extra FK index is needed.
   - Other-org references are impossible through the composite FK, which meets R6.

## Recommendations

**Migration files.** I suggest two files, which deviates from the ticket's "one migration". Say so in the plan so Ming approves it at the gate.
- File 1 (e.g. `20261211150000_chat_images.sql`, with `set local lock_timeout = '5s'`). It is brief-lock and metadata-only:
  - `alter table chat_message add column has_image boolean not null default false`. PG 11+ does this without a rewrite.
  - `alter table chat_message add column request_id uuid null`.
  - New body check `chat_message_body_v2_check ... not valid`:
    `(deleted_at is null and ((not has_image and char_length(body) between 1 and 500) or (has_image and body = ''))) or (deleted_at is not null and body = '')`.
  - `chat_message_request_check check (request_id is null or has_image) not valid`.
  - The `chat_image` table and its indexes.
  - The request-id unique index.
- File 2 (e.g. `20261211150100_chat_images_validate.sql`):
  - `validate constraint` on both new checks. This takes SHARE UPDATE EXCLUSIVE, so writes continue.
  - Then `drop constraint chat_message_body_check`.
  - Then `rename constraint chat_message_body_v2_check to chat_message_body_check`. That keeps the name that tests and error mapping use. The drop and rename take a brief ACCESS EXCLUSIVE at the end of the file.
- If Ming prefers one file, it is acceptable only if the live `chat_message` is small. Rows are hard-deleted after 7 days, but the sweep is bounded to 500 rows per post. Ask for `select count(*) from chat_message` in production first.

**Image body.** Use `body = ''` exactly for an image message. The spec says "empty body" and "captions go as a separate message". The ticket says "may have an empty body", and an exact empty value is tighter and keeps the invariant simple.

**`has_image` after unsend.** Keep it true. The audit and SYS-03 want to know the message had an image, and unsend then updates only the `deleted_*` columns and `body`. "Image still stored" is just "a `chat_image` row exists". A deleted row with `has_image` true and body '' passes the check. SIM-203 should delete the `chat_image` row on unsend and the DTO should return `image: null` for deleted messages. The DB cannot force "no image row when `has_image` is false", because that would need a trigger. Leave it to the app.

**Request id.** Put it on `chat_message` as `request_id uuid null`. I prefer this to `chat_image`, because a `chat_image` row is deleted on unsend. A retry after an unsend would then re-post instead of replaying, and the replay needs the message row anyway. Name it `request_id`, with `chat_message_request_check` tying it to `has_image`, so text posts cannot carry one.
- Uniqueness: `create unique index chat_message_org_author_request_key on chat_message (org_id, author_id, request_id) where request_id is not null`.
  - It starts with `org_id` (R6).
  - Text rows get no index entry, so there is no write overhead on the hot text path.
  - The server must use `on conflict (org_id, author_id, request_id) where request_id is not null do nothing`, and then select the stored row.
- A plain `unique (org_id, author_id, request_id)` constraint also works (NULLs are distinct by default) and matches the announcements precedent (`announcements_org_request_key`), but it indexes every text row. Either is fine. Pick one and state it.
- A non-concurrent index build takes SHARE and blocks writes while it scans. This is unavoidable, because the migrator forbids `concurrently`. The cost is the same small bounded scan as above.
- Replay is across rooms for one author. SIM-203 must check that the stored message is in the same room, or return 409/422.

**`chat_image` table.**
- Columns:
  - `org_id uuid not null`
  - `message_id bigint not null`
  - `mime text not null`
  - `width int not null`
  - `height int not null`
  - `size_bytes int not null`
  - `sha256 bytea not null`
  - `bytes bytea not null`
  - `created_at timestamptz not null default now()`
- PK `(org_id, message_id)`, which gives at most one image per message.
- FK `chat_image_message_fkey (org_id, message_id) references chat_message (org_id, id) on delete cascade`. Only the message FK is needed. The room cascade reaches the message first, and the existing room FK on messages is already `on delete cascade`.
- Named checks:
  - `chat_image_mime_check` (`image/png`, `image/jpeg`)
  - `chat_image_dims_check` (1..2048 each)
  - `chat_image_size_check` (`size_bytes between 1 and 1048576 and size_bytes = octet_length(bytes)`). `octet_length` reads the TOAST pointer's raw size, so it does not detoast.
  - `chat_image_sha256_check` (`octet_length(sha256) = 32`)
- `alter table chat_image alter column bytes set storage external`. PNG and JPEG are already compressed, so this skips pointless pglz attempts.
- `created_at` is the message's `created_at`, because both default to the same transaction's `now()`. Cap and expiry use the same cutoff.

**Indexes.**
- The ticket asks for `(org_id, created_at)`. I recommend `chat_image_org_created_idx on chat_image (org_id, created_at) include (size_bytes)`. It serves two queries, and `INCLUDE` keeps it compatible with the ticket:
  - The cap sum: `sum(size_bytes) where org_id = $1 and created_at >= cutoff`. The `INCLUDE` allows an index-only scan. Since unsent rows are deleted, no join to `chat_message` is needed.
  - The org-wide expiry sweep: `delete from chat_message m using chat_image i where i.org_id = $1 and i.created_at < cutoff and m.org_id = i.org_id and m.id = i.message_id` with a limit of 20. This must delete the message, not only the image row, so the cascade removes the image and the message stays consistent. The 20-row limit should use a subselect with `limit`.
- Existing `chat_message_author_time_idx (org_id, author_id, created_at)` already serves the "10 image messages per member per 10 minutes" count. Add `and has_image` in the query, and no new index is needed.

**bytea and TOAST.**
- The 1 MiB maximum is far below the 1 GB limit. Rows above about 2 KB go out of line, so a chat list that joins `chat_image` only for `width` and `height` never reads `bytes`. Warn SIM-203 and SIM-204: never `select *` from `chat_image`, and fetch `bytes` only in the GET route (`select mime, sha256, bytes`).
- Deletes leave dead TOAST tuples that autovacuum reclaims. At a 250 MB cap per org and 7-day churn, defaults are fine, but the dump and backup size grow.
- Send bytes as a Node `Buffer` parameter and never as a hex string, to avoid doubled memory.

**README and schema-check.** Add a README entry in the repo style (SIM-202, D192, PRE-08):
- Objects: `has_image`, `request_id`, the swapped body check, the `chat_image` table.
- Rollback note: forward-only. The previous image ignores the table and columns, but it would show an image message as an empty-body message, and its unsend would not delete the image row. The bytes then wait for the 7-day expiry, because the message delete cascades.
- Update `scripts/schema-check.mjs`. I believe it asserts the `chat_message` checks and the org-key convention from the catalogue. The new unique index and PK start with `org_id`, so the convention check should pass. Add a block mirroring test 16.

## What DB tests should prove (`pnpm test:db` plus schema-check)

- **Body check.**
  - Live, `has_image` true, body '' inserts.
  - Live, `has_image` true, body 'x' is refused (23514 `chat_message_body_check`).
  - Live, `has_image` false, body '' is refused.
  - Live, text 1..500 is accepted and 501 is refused.
  - Deleted with body 'x' is refused. Deleted with body '' passes for both `has_image` values.
  - After the rename, the constraint name is still `chat_message_body_check`.
  - Both `validate` outcomes are tested. Test the file 1 state (NOT VALID) and the file 2 state, so a deploy between the two files is covered.
- **Unsend.** An unsend `UPDATE` on an image message (body '', `deleted_*`) passes.
- **Request id.** A text row with a `request_id` is refused. The same (org, author, request id) twice is refused with 23505 on `chat_message_org_author_request_key`. A different author and a different org may reuse the id. Two NULLs are fine. `on conflict ... do nothing` returns zero rows on a replay.
- **`chat_image`.**
  - A valid insert works. A second row for the same message is refused (PK).
  - Bad mime, 0 or 2049 dimensions, `size_bytes` of 0 or 1048577, `size_bytes <> octet_length(bytes)` and a 31-byte sha are each refused.
  - A cross-org FK (org A's `org_id` with org B's message id) is refused with 23503.
- **Cascade.**
  - Deleting a message deletes its image.
  - Deleting a room deletes the messages and the images.
  - Deleting an image alone leaves the message.
- **Compatibility.** A text insert that omits the new columns still works, so the previous image's SQL is unchanged.
- **Indexes.** `explain` shows an index scan or an index-only scan for the cap sum and the sweep.
- **Manual.** `pnpm migrate` against a local DB holding existing chat data, then `pnpm schema:check`, `pnpm migrate:smoke`.

## Risks

- A single-file `not valid` then `validate` gives a false sense of safety, as in finding 1. Without a split, writes to chat are blocked for the full scan.
- The non-concurrent unique index build blocks writes for its duration. Check the size before deploying.
- The previous image would show image messages from the new image as empty messages during a rollback. SIM-203 should avoid posting images until the migration is live and stable.
- Cascade deletes of large TOAST rows (20 per post, plus 500 text rows) are bounded, but the org-wide sweep inside the post transaction holds the room lock.
- A cap of 250 MB per org times many orgs grows the shared database and backups.

## Open questions

1. Accept two migration files instead of one? If not, what is the production row count of `chat_message`?
2. Image message body: exactly '' (my recommendation, per spec) or `char_length <= 500`?
3. Request id index: partial unique index (recommended) or plain unique constraint?
4. Should `has_image` stay true after unsend? This consult assumes yes; SIM-203 must follow whichever you pick.
5. Replay of a request id in another room: 409/422 or return the stored message? That is for SIM-203, but it affects whether the unique key should include `room_id`.

Relevant files:
- /home/user/simap/db/migrations/20261201120000_room_chat.sql
- /home/user/simap/db/migrations/README.md
- /home/user/simap/scripts/schema-check.mjs
- /home/user/simap/work/tickets/SIM-202/ticket.md
- /home/user/simap/docs/spec-v1.md
