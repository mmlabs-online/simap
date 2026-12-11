# SIM-202: Chat images: schema migration

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | db |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | Plan approval (High path `db/migrations/**`) |
| Attempts | 0 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/439 |

## Goal
Give room chat the storage it needs for pasted and dropped images: image bytes in Postgres beside their message, deleted with it in the same transaction, so later tickets can post and serve chat images without Drive.

## Scope reference
`docs/spec-v1.md` §4 *Chat message* and *Chat image* rows; PRE-08 *Images* (*Storage and serving*, *Retention and deletion*, *Post*); OQ-221, OQ-222, OQ-223 (answered); D192 (departs from D61 for chat images only), D92, D168 (request-id replay precedent), R2, R6.

## Scope
- One forward-only, expand-only migration under `db/migrations/`:
  - `chat_message.has_image boolean not null default false`.
  - Relax `chat_message_body_check` so a live message with `has_image = true` may have an empty body; text messages keep 1–500; deleted rows keep `body = ''`. Done as add-new-constraint (`not valid` + validate) then drop-old, so the previous image keeps working.
  - A request id for image posts on `chat_message` (nullable `uuid`), unique per (org, author, request id) where not null (D168 precedent; exact column and index shape is the plan's choice, the spec leaves it to this ticket).
  - New table `chat_image(org_id, message_id, mime, width, height, size_bytes, sha256, bytes bytea, created_at)`: primary key (org_id, message_id); FK (org_id, message_id) → `chat_message (org_id, id)` on delete cascade (the unique (org_id, id) key exists, 20261202150000); checks: `mime in ('image/png','image/jpeg')`, `width`/`height` between 1 and 2048, `size_bytes` between 1 and 1048576 and equal to `octet_length(bytes)`, `sha256` 32 bytes; index (org_id, created_at).
- `db/migrations/README.md` entry for the new objects; `pnpm schema:check` expectations updated if the script lists tables or constraints.

## Out of scope
- Any server, API or UI code (SIM-203, SIM-204); the org cap, rate limits and sweeps (SIM-203); a contract step (nothing is dropped).

## Acceptance criteria
- [ ] "`chat_message.has_image` boolean; the body check is relaxed so an image message may have an empty body (expand-only migration)" (D192): a live row with `has_image = true` and `body = ''` inserts; a live row with `has_image = false` and `body = ''` is still refused; a deleted row still needs `body = ''`.
- [ ] "`chat_image(org_id, message_id, mime, width, height, size_bytes, sha256, bytes bytea, created_at)` with FK (org_id, message_id) → chat_message on delete cascade, index (org_id, created_at)" (D192, §4 *Chat image*): the table, FK and index exist as stated; at most one image per message.
- [ ] Deleting a `chat_message` row deletes its `chat_image` row; deleting a room deletes its messages and their images by the existing cascade (ROO-01: "Deleting a room deletes its chat messages, their chat images (by cascade …) and its read states in the same transaction").
- [ ] A `chat_image` row cannot reference a message of another org (composite FK on `org_id`; R6).
- [ ] Request id: two image messages with the same (org, author, request id) are refused by the DB; different authors or orgs may reuse it.
- [ ] The migration is forward-only and expand-only (R2): the previous image (text posts, unsend, room delete/disable) works unchanged against the new schema; no applied migration is edited.
- [ ] `pnpm migrate`, `pnpm migrate:smoke`, `pnpm schema:check` and `pnpm test:db` pass.

## Technical notes
- Files: `db/migrations/2026121X…_chat_images.sql`, `db/migrations/README.md`, schema-check script expectations if any, a DB test under `src/server/chat/` or the migration tests.
- Existing: `chat_message` in `db/migrations/20261201120000_room_chat.sql` (body check `chat_message_body_check`), `chat_message_org_id_key` unique (org_id, id) in `20261202150000_chat_mentions.sql`; request-id precedent `announcements_org_request_key` (`20261210100000_announcements.sql`).
- Risks / open questions: swapping the body check must not take a long lock on a large table (`not valid` then `validate constraint`); decide whether `chat_message.has_image` stays true after unsend (audit wants "whether the message had an image", SYS-03) — the plan states the choice and SIM-203 follows it.

## Test plan
- Unit: none (SQL only).
- DB (`pnpm test:db`): body-check cases above; cascade from message and from room; cross-org FK refusal; request-id uniqueness; size/mime/dimension checks.
- Manual: `pnpm migrate` on a local DB with existing chat data, then `pnpm schema:check`.

## Notes / answers from Ming
- 2026-12-11 Ming: "duyệt plan SIM-202, theo khuyến nghị" — Plan approved (2026-12-11): C1 two migration files, C2 body exactly '', C3 nullable `request_id` + partial unique index, C4 `has_image` stays true after unsend, C5 index INCLUDE size_bytes / external storage / keep constraint name.
Ming, 2026-12-11: "theo architect, giữ mặc định, tạo ticket và mở PR" (D192): bytes in Postgres in `chat_image`, departing from D61 for chat images only.

## Handoff

### 2026-12-11 — claude — DONE
- Agent calls: 5, tokens ~313k total (database-optimizer×1 default 49k, planner×1 default 92k, implementer×1 default 69k, reviewer×1 default 58k, security-ai-generated-code-auditor×1 default 46k)
- Done: two-file chat images migration (plan approved by Ming), schema-check stages + section 40, DB test; review attempt 1 PASS, security review no blockers. PR #439.
- In progress / next: Ming checks production chat_message size before release and merges PR #439; then SIM-203.
- Gotchas: checks ran against a local throwaway Postgres 16 started in the container (DATABASE_URL inline, no .env file).
