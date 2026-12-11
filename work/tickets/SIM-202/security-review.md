# Security review — SIM-202

## Attempt 1

**Verdict: no blockers and no should-fix items.** The migrations scope everything by org, bound the stored image data tightly, have no unsafe defaults or secrets, and keep the previous app image working.

How I checked: I could not run Bash in this session, so I read the five changed files by path and did not run `git diff` or the Checks. Green Checks (R5) still need confirming from `impl-log.md` or CI.

### Findings

**Org scoping and cross-org references (R6)**
- 🟢 `/home/user/simap/db/migrations/20261211150000_chat_images.sql:40,49-51`: `chat_image.org_id` is `uuid not null`. The primary key `(org_id, message_id)` and the FK `(org_id, message_id) → chat_message (org_id, id) on delete cascade` both lead with `org_id`, so an image can never point at another org's message.
  - Tested in `/home/user/simap/scripts/schema-check.mjs:4785-4788` (23503 `chat_image_message_fkey`) and `/home/user/simap/src/server/chat/chat-images-schema.db.test.ts:111-122`.
  - The replay key at `20261211150000_chat_images.sql:35-36` is `(org_id, author_id, request_id)`, so it also leads with `org_id`.
- 🟢 The schema cannot check that `chat_image.org_id` is the caller's org. Under R6, SIM-203 must take `org_id` from the verified token's `org` claim for both inserts, never from the request. The composite FK then rejects any mismatch.
- 🟢 Replaying a request id from a different room is not refused by the schema, because `room_id` is not in the key (`20261211150000_chat_images.sql:35-36`). The plan hands this to SIM-203 ("409/422 when the stored message is in a different room"). Carry it into SIM-203's acceptance criteria so the replay path cannot return another room's message.

**Bounds on stored image data**
- 🟢 `20261211150000_chat_images.sql:52-55` sets these limits:
  - mime must be `image/png` or `image/jpeg`;
  - width and height must be 1–2048;
  - `size_bytes` must be 1–1048576 and equal `octet_length(bytes)`, so the declared size cannot lie and each row holds at most 1 MiB;
  - sha256 must be exactly 32 bytes.
  - Boundary values and refusals are covered in `schema-check.mjs` around lines 4760-4784.
- 🟢 The DB only checks that sha256 is 32 bytes long, not that it is the hash of `bytes`. Postgres 11+ has a built-in `sha256(bytea)`, so `check (sha256 = sha256(bytes))` would enforce integrity with no extension, at negligible cost for 1 MiB. Optional hardening: it can go into SIM-203's validation, or a later expand-only migration.
- 🟢 There is no per-org total storage limit in the DB, only the 1 MiB per-row limit. The org cap that `chat_image_org_created_idx include (size_bytes)` is built for (`:61`) must be enforced by SIM-203; otherwise one member can fill the shared Postgres. Real PNG/JPEG content checks (magic bytes, decoded dimensions matching width and height) are also SIM-203's job: the mime column only records what was claimed.

**Unsafe defaults**
- 🟢 None found.
  - `has_image` defaults to `false` and `request_id` to null (`:22-23`).
  - `chat_message_request_check` stops text rows from carrying a request id (`:32`).
  - The new body check is the old check exactly when `has_image = false` (`:27-31`). Image rows must have `body = ''`, so no caption can get past the 1–500 text rule.
  - `created_at default now()` is harmless; the README asks SIM-203 to set it equal to the message's `created_at`.

**Secret-like values**
- 🟢 None.
  - The DB test uses `Buffer.from("12345678")` and its sha256 (`chat-images-schema.db.test.ts:13-14`).
  - `schema-check.mjs` reads `DATABASE_URL` from env and refuses a non-local URL (`:2,13-15`).
  - No connection strings, tokens or keys in the diff (R3).

**Previous app image keeps working (R2)**
- 🟢 File 1 is expand-only:
  - the new columns are metadata-only additions;
  - the new checks are `not valid`;
  - one new index and one new table;
  - nothing is dropped or renamed.
- 🟢 File 2 (`/home/user/simap/db/migrations/20261211150100_chat_images_validate.sql:9-14`) validates both checks before dropping the old body check, then renames v2 to the old name.
- 🟢 The previous image's SQL is compatible:
  - its insert names its columns (`src/server/chat/chat.ts:158-160`);
  - unsend sets `body = ''` (`chat.ts:376-378`);
  - its sweep and room disable delete messages, which cascades to images (`chat.ts:199-202`, `src/server/rooms/disable.ts:167`);
  - grep finds no `select *` or `returning *` on `chat_message` and no use of the `chat_message_body_check` name in `src/`.
  - The DB test exercises unsend, list, room delete, room disable and the 7-day sweep against image rows.
  - The schema-check covers the state between file 1 and file 2 (`schema-check.mjs:4561-4575`).
- 🟢 Rollback privacy gap: if the app is rolled back to the previous image, its unsend leaves the `chat_image` bytes in place. The image is hidden in the UI but stays stored until that room's sweep runs, and the sweep only runs on a new post in the same room (`chat.ts:199-202`). In a quiet room an unsent image can therefore outlive 7 days. The README (`/home/user/simap/db/migrations/README.md:357-358`) says "until the 7-day sweep cascades it". Suggest adding "on the next post in that room" so the note is accurate. Wording fix only, not blocking.
- 🟢 The DB cannot require that a deleted message has no `chat_image` row (that needs a trigger). SIM-203's unsend must delete the image in the same transaction, as the plan's choice C4 and the README say. A test for that belongs in SIM-203.

### Follow-ups (outside this ticket)
- SIM-203:
  - take `org_id` from the token for both inserts;
  - refuse a request-id replay from another room;
  - enforce the per-org storage cap;
  - check magic bytes and decoded dimensions;
  - optionally check `sha256 = sha256(bytes)`;
  - delete the `chat_image` row in the unsend transaction, with a test.
- README wording: rollback unsend bytes stay "until the next post in that room triggers the sweep".
