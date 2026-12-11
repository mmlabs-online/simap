Status: READY

# Plan — SIM-202: Chat images: schema migration

## Choices for Ming to confirm at the plan gate

Each choice has a default. If you approve the plan, you approve these defaults.

| # | Choice | Recommendation (default) | Why | Alternative |
|---|---|---|---|---|
| C1 | **Two migration files instead of one.** The ticket says "one migration". | **Two files.** `20261211150000_chat_images.sql` does the expand step. It holds the brief metadata locks, adds the new checks `not valid`, and creates the table and indexes. `20261211150100_chat_images_validate.sql` validates the new checks, drops the old body check, and renames the new check to the old name. | The migrator runs each file in one transaction (`db/migrations/README.md:8`). In a single file, `add constraint ... not valid` takes ACCESS EXCLUSIVE and keeps it until commit, so the following `validate` would scan `chat_message` with chat writes blocked. That makes `not valid` pointless (consult finding 1). With two files, the validate runs under SHARE UPDATE EXCLUSIVE, and writes keep going. Both files are still expand-only and work with the previous image. | One file. This is only safe if production `chat_message` is small. Ask for `select count(*) from chat_message` first. |
| C2 | **Image message body** | **Exactly `''`.** A live row with `has_image = true` must have `body = ''`. | Spec §4 *Chat message*: "empty for an image message, which has no caption in v1, D192". PRE-08 *Post*: "inserts the message (empty body, has image)". | `char_length(body) <= 500` would allow captions later without a new migration. Not recommended: v1 has no captions, and a later widening is an easy expand-only change. |
| C3 | **Request id shape** | **`chat_message.request_id uuid null` with the partial unique index** `chat_message_org_author_request_key on chat_message (org_id, author_id, request_id) where request_id is not null`. Add check `chat_message_request_check (request_id is null or has_image)` so a text row cannot carry one. | The spec leaves the column to this ticket (§4: "the exact column is a plan choice of SIM-202"). Putting it on the message, not on `chat_image`, means a retry after unsend still finds the row (the image row is deleted on unsend). With a partial index, text rows get no index entry, so the hot text path pays nothing. SIM-203 uses `on conflict (org_id, author_id, request_id) where request_id is not null do nothing`. | A plain `unique (org_id, author_id, request_id)` constraint. This matches the `announcements_org_request_key` precedent, but it indexes every text row. |
| C4 | **`has_image` after unsend** | **Stays `true`.** Unsend changes only `body` (already `''`) and the `deleted_*` columns. SIM-203 deletes the `chat_image` row in the unsend transaction. | SYS-03: "an unsend row notes whether the message had an image" (spec line 1058). "The image is still stored" then simply means "a `chat_image` row exists". The new body check accepts a deleted row with `has_image = true` and `body = ''`. SIM-203 and SIM-204 follow this choice, and the DTO returns `image: null` for a deleted message (PRE-08 *Post*). | Set it to `false` on unsend. Then the audit would have to read the value before the update. |
| C5 | **Extras beyond the ticket's literal list** (all additive, compatible with the ticket) | **Include all three:** (a) the index is `chat_image_org_created_idx (org_id, created_at) include (size_bytes)`; (b) `alter table chat_image alter column bytes set storage external`; (c) the rename keeps the body check named `chat_message_body_check`. | (a) The SIM-203 org cap sum becomes an index-only scan, and the ticket's `(org_id, created_at)` key is unchanged. (b) PNG and JPEG are already compressed, so pglz attempts are wasted CPU. (c) schema-check test 16 and any error mapping keep the name. | A plain `(org_id, created_at)` index, default storage, and leaving the v2 name. |

Item 5 of the consult's open questions (replaying a request id in another room) belongs to SIM-203. With the default key (org, author, request id), the schema does not need `room_id` in the key: SIM-203 returns 409/422 when the stored message is in a different room. This is noted for SIM-203 and does not block this ticket.

## Scope summary
- Ticket scope: one forward-only, expand-only migration with `chat_message.has_image`, a relaxed body check, a request id for image posts, and the new `chat_image` table. Plus the README entry and schema-check expectations.
- Spec §4 *Chat message* (line 154): "body (plain text, 1–500 code points, NFC; empty for an image message, which has no caption in v1, D192; cleared on delete), has image (boolean, D192), request id (image posts only, unique per org and author, D168 precedent; the exact column is a plan choice of SIM-202) … The body check is relaxed so a row with an image may have an empty body (expand-only migration, R2, D192)."
- Spec §4 *Chat image* (line 155): "org, message, mime (`image/png` or `image/jpeg`), width, height, size in bytes, sha256, bytes (`bytea`), created at | At most one per message (primary key (org, message)); foreign key (org, message) to Chat message, on delete cascade; index (org, created at)."
- PRE-08 *Retention and deletion* (line 1718): "Room delete (ROO-01) and room disable (ROO-03) delete the messages as today and their images go by cascade in the same transaction … Nothing is removed after a commit and nothing can be orphaned."
- OQ-221 answer (line 3786): "bytes in Postgres, in a separate table `chat_image` (org, message, mime, width, height, size in bytes, sha256, bytes, created at), foreign key (org, message) to the chat message with on delete cascade, index (org, created at)".
- D192 (`work/decisions.md:199`): "OQ-221 storage: bytes in Postgres, separate table `chat_image(org_id, message_id, mime, width, height, size_bytes, sha256, bytes bytea, …`".
- R2 (CLAUDE.md): "Every schema change ships with a reviewed forward-only SQL migration (… expand then contract, so the previous image keeps working); never edit an applied migration."
- R6: "Every org table has `org_id`". `db/migrations/README.md:15`: "every unique key and foreign key includes `org_id`".

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | "`chat_message.has_image` boolean; the body check is relaxed so an image message may have an empty body (expand-only migration)". A live row with `has_image = true` and `body = ''` inserts. A live row with `has_image = false` and `body = ''` is still refused. A deleted row still needs `body = ''`. | `pnpm schema:check` section 40, checks `40 body:*`. Live image row with '' accepted. Live image row with 'x' refused (23514 `chat_message_body_check`). Live text row with '' refused (23514 `chat_message_body_check`). Deleted row with 'x' refused. Deleted row with '' accepted for both `has_image` values. Existing test 16 (empty, 501 code points, deleted 'x') still passes unchanged. Check `40 body check validated and named chat_message_body_check` reads `pg_constraint` (`convalidated`, name, no `chat_message_body_v2_check` left). |
| 2 | "`chat_image(...)` with FK (org_id, message_id) → chat_message on delete cascade, index (org_id, created_at)". The table, FK and index exist as stated; at most one image per message. | schema-check `40 catalogue`: the columns and types from `information_schema.columns`, the FK `chat_image_message_fkey` with `confdeltype = 'c'`, and `chat_image_org_created_idx` keyed `(org_id, created_at)`. `40 second image for one message refused (23505 chat_image_pkey)`. The global catalogue checks 2 (org_id not null, FK includes org_id, unique keys lead with org_id) still pass. |
| 3 | Deleting a `chat_message` deletes its `chat_image`. Deleting a room deletes its messages and their images by the existing cascade (ROO-01). | schema-check `40 message delete cascades chat_image`, `40 room delete cascades chat_message and chat_image`, `40 image delete leaves the message`. DB test `chat-images-schema.db.test.ts` runs the real `deleteRoom`, `disableRoom` and the text-post 7-day sweep (`postMessage`) on a room that has an image message, and asserts 0 `chat_image` rows afterwards. |
| 4 | A `chat_image` row cannot reference a message of another org (composite FK; R6). | schema-check `40 cross-org image refused (23503 chat_image_message_fkey)`: org B's `org_id` with an org A message id. |
| 5 | Request id: two image messages with the same (org, author, request id) are refused. Different authors or orgs may reuse it. | schema-check `40 request:*`. Same triple twice → 23505 `chat_message_org_author_request_key`. Another author in the same org → accepted. Another org → accepted. Two text rows with null → accepted. A text row with a request id → 23514 `chat_message_request_check`. `on conflict (org_id, author_id, request_id) where request_id is not null do nothing` returns 0 rows on a replay. |
| 6 | Forward-only and expand-only (R2): the previous image (text posts, unsend, room delete/disable) works unchanged; no applied migration is edited. | (a) `pnpm test:db` passes with the existing `src/server/chat/*.db.test.ts`, `rooms` and `disable` tests unchanged. These run the previous image's SQL against the new schema. (b) The new DB test runs the previous image's `deleteMessage` (unsend) on an image row and gets `ok`. (c) Staged schema-check: chat rows inserted before file 1 survive and get `has_image = false`. In the window after file 1 and before file 2, a text insert that omits the new columns works, and the checks are `convalidated = false`. (d) `git diff --stat origin/main -- db/migrations` shows only the two new files and `README.md`. |
| 7 | `pnpm migrate`, `pnpm migrate:smoke`, `pnpm schema:check` and `pnpm test:db` pass. | The implementer runs all four against the local compose Postgres and records the output in `impl-log.md`. CI runs `pnpm test:db`. Also: `pnpm migrate` run twice reports "up to date"; schema-check `1 second run is up to date`. |

The size, mime, dimension and sha checks from the ticket's test plan are also covered, in schema-check `40 image:*`: mime `image/gif` refused (`chat_image_mime_check`); width 0 and height 2049 refused (`chat_image_dims_check`); `size_bytes` 0, 1048577 and `size_bytes <> octet_length(bytes)` refused (`chat_image_size_check`); a 31-byte sha refused (`chat_image_sha256_check`); and boundary values accepted (2048×1, `size_bytes = octet_length(bytes)`).

## Ming verification after merge
- **Before the release that carries this migration:** check the size of production `chat_message` (`select count(*) from chat_message`, `select pg_size_pretty(pg_total_relation_size('chat_message'))`). File 2's validate does not block writes, but file 1's partial unique index build takes SHARE (writes blocked) for one scan. Expected to be small: rows are deleted after 7 days.
- **After the release:** `\d chat_message` shows `chat_message_body_check` (validated), `chat_message_request_check`, and the index `chat_message_org_author_request_key`. `\d chat_image` exists. Text chat, unsend, and room delete/disable behave as before in production.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261211150000_chat_images.sql` | New. The expand step: columns, `not valid` checks, request-id index, `chat_image` table, storage, index. | The schema change (scope). | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/20261211150100_chat_images_validate.sql` | New. Validates both checks, drops the old body check, renames v2 to `chat_message_body_check`. | Lets validation run without blocking writes (C1). | **Yes** |
| `db/migrations/README.md` | Append the entry "Chat images (SIM-202, …)" after the Music costs entry (ends at line 340), in the existing style. | Scope: README entry for the new objects. | Yes (`db/migrations/**`) |
| `scripts/schema-check.mjs` | Add stages 4 and 5 before `laterOnly` (line 191). Add "1 later run applies" checks near lines 272-279. Add section `// 40 chat images (SIM-202)` after section 39 (ends at line 4465, before `// extras` at 4467). | Scope: schema-check expectations. Covers AC 1-6. | No |
| `src/server/chat/chat-images-schema.db.test.ts` | New DB test. Runs the previous image's code paths (unsend, room delete, room disable, text-post sweep, list) against image rows. | AC 3 and AC 6 through real server code; the ticket's "a DB test under `src/server/chat/`". | No |

No other file changes. `scripts/migrate-smoke.mjs` uses fixture migrations, not the real ones, so it needs no change (it must still pass). There is no server, API or UI code (out of scope: SIM-203, SIM-204).

## Data model / migration

### File 1: `db/migrations/20261211150000_chat_images.sql`

Header comment in the style of `20261210120000_music_track_tombstone.sql:1-12`: ticket, refs (PRE-08 *Images*, OQ-221/222/223, D192, D168), why it is expand-only, why there are two files, why the index is plain (no `concurrently`), and the rollback note.

```sql
set local lock_timeout = '5s';

-- 1. Columns (metadata-only on PG 11+: constant default / nullable, no rewrite).
alter table chat_message
  add column has_image boolean not null default false,  -- stays true after unsend (SYS-03 audit, C4)
  add column request_id uuid null;                      -- image posts only (D168 replay, C3)

-- 2. New checks, NOT VALID (no scan under this file's ACCESS EXCLUSIVE). Validated in 20261211150100.
alter table chat_message
  add constraint chat_message_body_v2_check check (
    (deleted_at is null and (
       (not has_image and char_length(body) between 1 and 500)
       or (has_image and body = '')))
    or (deleted_at is not null and body = '')) not valid,
  add constraint chat_message_request_check check (request_id is null or has_image) not valid;

-- 3. Replay key (org-leading, R6; text rows have no entry).
create unique index chat_message_org_author_request_key
  on chat_message (org_id, author_id, request_id) where request_id is not null;

-- 4. Image bytes, one row per message.
create table chat_image (
  org_id uuid not null,
  message_id bigint not null,
  mime text not null,
  width integer not null,
  height integer not null,
  size_bytes integer not null,
  sha256 bytea not null,
  bytes bytea not null,
  created_at timestamptz not null default now(),
  constraint chat_image_pkey primary key (org_id, message_id),
  constraint chat_image_message_fkey foreign key (org_id, message_id)
    references chat_message (org_id, id) on delete cascade,
  constraint chat_image_mime_check check (mime in ('image/png', 'image/jpeg')),
  constraint chat_image_dims_check check (width between 1 and 2048 and height between 1 and 2048),
  constraint chat_image_size_check check (size_bytes between 1 and 1048576 and size_bytes = octet_length(bytes)),
  constraint chat_image_sha256_check check (octet_length(sha256) = 32)
);
alter table chat_image alter column bytes set storage external;  -- PNG/JPEG already compressed (C5b)

-- 5. Org cap sum (index-only) and the org-wide expiry sweep (SIM-203).
create index chat_image_org_created_idx on chat_image (org_id, created_at) include (size_bytes);
```

- `message_id bigint`, because `chat_message.id` is `bigint generated always as identity` (`20261201120000_room_chat.sql:8`).
- The FK target `chat_message_org_id_key unique (org_id, id)` already exists (`20261202150000_chat_mentions.sql`, README line 97).
- The PK `(org_id, message_id)` serves the FK cascade lookup, so no extra FK index is needed.
- `width` and `height` are `integer` (not `smallint`), so the app's validators map them without casts.

### File 2: `db/migrations/20261211150100_chat_images_validate.sql`

```sql
set local lock_timeout = '5s';
-- VALIDATE takes SHARE UPDATE EXCLUSIVE: chat reads and writes continue during the scan.
alter table chat_message validate constraint chat_message_body_v2_check;
alter table chat_message validate constraint chat_message_request_check;
-- Brief ACCESS EXCLUSIVE from here to commit (no scan).
alter table chat_message drop constraint chat_message_body_check;
alter table chat_message rename constraint chat_message_body_v2_check to chat_message_body_check;
```

### Window and compatibility

| State | Previous image | Image rows |
|---|---|---|
| After file 1, before file 2 (only if file 2 fails, e.g. on `lock_timeout`; a re-run of the migrator applies it) | Works. Its inserts omit the new columns, get `has_image = false` and `request_id = null`, and satisfy both body checks. Unsend sets `body = ''`. Its room delete/disable and its sweep delete rows (cascade). | Refused by the old check. Harmless, because nothing posts images until SIM-203. |
| After file 2 | Works. No code references the constraint name except schema-check (verified with grep: `src/` has no `chat_message_body_check`). It never uses `select *` / `returning *` on `chat_message` (consult finding 3). | Accepted. |

### Downgrade / rollback
Forward-only (R2), no down file. To roll the app back, deploy the previous image, which ignores the table and columns. Side effects while it runs on the new schema (README note):
- It shows an image message as a message with an empty body.
- Its unsend does not delete the `chat_image` row. The bytes stay until the message expires (7 days), and then the room's sweep cascades them away.

To withdraw the feature, a later migration drops `chat_image`, the index, `chat_message_request_check` and the two columns, and narrows the body check back. The narrowing works only after image rows are deleted. SIM-203 should not post images until this migration is live.

### README entry (draft wording, about 12 lines)
"Chat images (SIM-202, `20261211150000_chat_images.sql` + `20261211150100_chat_images_validate.sql`; PRE-08 *Images*, D192, OQ-221/222/223)". The entry covers:
- `has_image` (stays true after unsend).
- `request_id` with `chat_message_request_check` and the partial unique `chat_message_org_author_request_key`.
- The body check swap (v2 `not valid`, validated in the second file, renamed to `chat_message_body_check`; why two files).
- `chat_image`: PK, cascade FK, the four checks, storage external, covering index.
- Guidance for SIM-203/204: never `select *` from `chat_image`, fetch `bytes` only in the GET route, send bytes as a `Buffer` parameter, write `chat_image.created_at` equal to the message's `created_at`, and make the org sweep delete the message (not only the image row).
- Expand-only note and the rollback note above.

## API contract
None (SQL only. SIM-203 adds `POST/GET /api/rooms/[id]/chat/images…`).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `scripts/schema-check.mjs` › stage 4 (before line 191). Copy files `< "20261211150000"` into `stageDir`, `run(stageDir)`. Insert an org, member and room plus an old text message and an old deleted message (`body ''`, `deleted_*` set, `del_seq` from `nextval`). | Existing data before file 1 (AC 6). |
| `scripts/schema-check.mjs` › stage 5. Copy files `< "20261211150100"`, `run(stageDir)`. Window checks, each in its own `begin` … `rollback` with a local helper (`tx` is defined later, at line 351): (a) `40 window: old rows have has_image false`; (b) `40 window: text insert without new columns accepted`; (c) `40 window: image row with body '' refused by the old check (23514 chat_message_body_check)`; (d) `40 window: image row with body 'x' refused (23514 chat_message_body_v2_check)`; (e) `40 window: v2 and request checks not validated` (`pg_constraint.convalidated = false`); (f) `40 window: unsend update on the old text row accepted`. | The state between the two files (C1, AC 6). |
| `scripts/schema-check.mjs` › "1" list: `1 stage 5 applies chat_images` (in stage-5 lines) and `1 later run applies chat_images_validate` (in `laterOnly`). | Both files are applied by the real migrator (AC 7). |
| `scripts/schema-check.mjs` › `// 40 chat images (SIM-202)`, `40 body:*` (the six cases under AC 1) and `40 body check validated and named chat_message_body_check`. Also `40 stage 4 rows still present, has_image false`. | AC 1, AC 6. |
| `scripts/schema-check.mjs` › `40 catalogue`: the `chat_image` columns and types, FK `confdeltype = 'c'`, index keys `(org_id, created_at)` plus `size_bytes` included, `attstorage = 'e'` on `bytes`. | AC 2, C5. |
| `scripts/schema-check.mjs` › `40 image:*`: valid insert, second row for the message (23505 `chat_image_pkey`), mime, dims 0/2049, size 0/1048577/mismatch, sha 31 bytes, boundaries accepted. | AC 2 and the ticket's size, mime and dimension checks. |
| `scripts/schema-check.mjs` › `40 cross-org image refused (23503 chat_image_message_fkey)`. | AC 4. |
| `scripts/schema-check.mjs` › `40 request:*` (the six cases under AC 5, including `on conflict … do nothing` returning 0 rows). | AC 5. |
| `scripts/schema-check.mjs` › `40 message delete cascades chat_image`, `40 room delete cascades chat_message and chat_image`, `40 image delete leaves the message`. | AC 3. |
| `src/server/chat/chat-images-schema.db.test.ts` › "previous-image unsend works on an image message; has_image stays true". Seed an image message (`has_image true`, body '', `request_id`) and its `chat_image` with SQL. Call `deleteMessage(...)` and expect `ok`. The row has `deleted_at` set and `has_image` still true. | AC 6, C4. |
| same › "listMessages still lists an image message (empty body) without error". | AC 6 (previous-image read path). |
| same › "deleteRoom removes the room's messages and their chat_image rows". | AC 3 (ROO-01). |
| same › "disableRoom deletes the room's messages and their chat_image rows". | AC 3 (ROO-03, PRE-08 *Retention*). |
| same › "a text post's 7-day room sweep removes an expired image message and its image". Seed the image message at `NOW - 8 days`, then call `postMessage`. | AC 3, PRE-08 *Retention* ("the room's bounded sweep on any post"). |
| same › "an image row of another org cannot be inserted" (23503). | AC 4 (duplicate of schema-check, through the test pool). |

The DB test follows the `chat.db.test.ts` pattern: the `testPool`, `assertTestDb`, `newOrg`, `addRoom`, `addMember` fixtures from `@/test/db/fixtures`, and the `world()` helper (lines 26-36) adapted locally. For the image bytes, use a small `Buffer` (for example 8 bytes) with `size_bytes = 8` and `sha256 = createHash("sha256").update(buf).digest()`.

There are no unit tests: this is SQL only, and the ticket's test plan says "Unit: none".

## Approach
1. Write file 1, then file 2, exactly as in *Data model*. Both start with `set local lock_timeout = '5s'` and contain no `begin`/`commit`/`concurrently` (README lines 8-10).
2. `docker compose -f compose.dev.yml up -d`. Seed some chat rows with `pnpm seed:dev` or manual inserts on a local DB migrated to `main`. Then run `pnpm migrate` (both files apply) and run it again ("up to date").
3. Extend `scripts/schema-check.mjs`: stages 4 and 5, the "1" checks, section 40. Run `pnpm schema:check`, `pnpm migrate:smoke`.
4. Write `src/server/chat/chat-images-schema.db.test.ts`. Run `pnpm test:db` (all existing chat, rooms and disable DB tests must stay green unchanged).
5. Add the README entry.
6. Run the Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. Record every command and its result in `impl-log.md`.

Rules:
- **R2:** forward-only, expand-only, no applied file edited. The old check is dropped only after the new, stricter-or-equal check for old rows is validated. For every row with `has_image = false`, the new check is exactly the old one.
- **R6:** `chat_image.org_id not null`. The FK is `(org_id, message_id)`. The PK and the unique index lead with `org_id`. schema-check catalogue 2 enforces this.
- **R1:** the DB test lives under `src/server/chat/`. Test files do not need `import "server-only"`.
- **R3:** not touched.
- **R4:** no SIM-203/204 logic.
- **R5:** schema-check and the DB tests cover all new constraints.

## Specialist input used
`consult-database-optimizer.md`:
- **Adopted:**
  - Two files with `not valid` / validate and the rename (finding 1, C1).
  - The exact v2 body expression.
  - `request_id` on `chat_message` with `chat_message_request_check` and the partial unique index (C3).
  - Columns and types, the named checks and `storage external` for `chat_image`.
  - The covering index `include (size_bytes)` (C5a).
  - `has_image` stays true after unsend (C4).
  - The README guidance (no `select *`, `Buffer` params, `created_at` equal to the message's, the sweep deletes the message).
  - The test list (body, unsend, request, image, cascade, compatibility).
- **Adapted:** the consult's "test both validate states" is done with schema-check stages 4 and 5 (the script already has staged runs, lines 53-191) rather than a separate harness.
- **Not adopted:**
  - The `explain` index-scan assertions. The queries belong to SIM-203, and plans on tiny test tables are unstable (seq scans win), so asserting them here would be flaky. The catalogue check of the index shape covers this ticket.
  - The consult's open question 5 (cross-room replay) is deferred to SIM-203, as noted under the Choices table.

## Assumptions
- Production `chat_message` is small (7-day retention, hard delete). Ming confirms this before release (*Ming verification*). With C1 the validate does not block writes anyway. Only the partial-index build blocks writes, for one scan.
- Migration versions `20261211150000` / `20261211150100` sort after the newest existing file (`20261211120000_points_music_costs.sql`). If another ticket lands a later-dated migration first, the order is still valid, because these files depend only on `chat_message`.
- Hotspots: `scripts/schema-check.mjs` and `db/migrations/README.md` are edited by every DB ticket. No open ticket in `IN_PROGRESS`/`REVIEW`/`DONE` currently has area `db` (the board shows SIM-119.3b IN_PROGRESS with area architecture, and BUG-026 DONE with ui/ux). SIM-119.1 and SIM-119.4 (PLANNING, db) may touch both files later, so expect an append-only rebase conflict at the end of the README and of schema-check.
- `chat_image.created_at` equals the message's `created_at` only if SIM-203 writes both from the same value (`chat.ts:158` passes `created_at` explicitly). The DB cannot enforce this without a trigger. It is documented in the README for SIM-203.
- "At most one image per message" is enforced by the PK. "No image row when `has_image` is false" is an app rule for SIM-203 (it would need a trigger).

## Blocking questions
None. C1-C5 have defaults, which Ming approves with the plan.

## Split proposal
None. Estimate: about 60 lines of SQL, about 15 README lines, about 220 schema-check lines (mostly repetitive check blocks), and about 150 test lines. That is roughly 440 lines, slightly over the guide, but it is one cohesive, mostly declarative change. Splitting the tests from the migration would leave a High-path migration without its checks.
