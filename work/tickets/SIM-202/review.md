## Attempt 1 — 2026-12-11
Verdict: PASS

### Checks (run by reviewer)
Local throwaway Postgres 16, `DATABASE_URL` passed inline (no `.env*` read).
- `pnpm format:check` — exit 0, "All matched files use the correct format." (2252 files).
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2142 files, no violations".
- `pnpm test` — exit 0; Test Files 838 passed | 1 skipped (839); Tests 8609 passed | 7 skipped (8616).
- `pnpm build` — exit 0.
- `pnpm test:db` — exit 0; Test Files 69 passed (69); Tests 1124 passed (1124) (includes the new `src/server/chat/chat-images-schema.db.test.ts`, picked up by `vitest.db.config.ts` `src/**/*.db.test.ts`).
- `pnpm migrate` (twice) — exit 0, "up to date" both times; `schema_migrations` holds `20261211150000` and `20261211150100`; `chat_message` checks: `chat_message_body_check` (validated), `chat_message_deleted_check`, `chat_message_request_check` (validated), no `chat_message_body_v2_check` left.
- `pnpm migrate:smoke` — exit 0, "migrate smoke ok".
- `pnpm schema:check` — exit 0, "schema check ok", no FAIL lines; all 32 `40 …` checks plus `1 stage 5 applies chat_images` and `1 later run applies chat_images_validate` pass.

Results match impl-log.md attempt 1.

### Acceptance criteria
- [x] AC1 `has_image` + relaxed body check — evidence: `db/migrations/20261211150000_chat_images.sql:21-32`, `20261211150100_chat_images_validate.sql:9-14`; schema-check `40 body:*` (6 checks: live image '' accepted, live image 'x' refused, live text '' refused, live text 'x' accepted, deleted 'x' refused for both has_image values, deleted '' accepted for both) and `40 body check validated and named chat_message_body_check` pass. For `has_image = false` the v2 expression is exactly the old one (`20261201120000_room_chat.sql:19-20`).
- [x] AC2 `chat_image` table, FK cascade, index, at most one image per message — evidence: migration lines 39-61; schema-check `40 catalogue: chat_image columns, FK cascade, index keys, external storage`, `40 second image for one message refused (23505 chat_image_pkey)`, `40 image:*` (mime, dims, size, sha, boundaries) pass; global catalogue checks still pass.
- [x] AC3 cascade from message and from room — evidence: schema-check `40 message delete cascades chat_image`, `40 room delete cascades chat_message and chat_image`, `40 image delete leaves the message`; DB tests "deleteRoom removes the room's messages and their chat_image rows", "disableRoom deletes …", "a text post's 7-day sweep removes an expired image message and its image" pass with the real server functions.
- [x] AC4 cross-org reference refused — evidence: schema-check `40 cross-org image refused (23503 chat_image_message_fkey)`; DB test "an image row of another org cannot be inserted (23503)".
- [x] AC5 request id uniqueness — evidence: schema-check `40 request:*` (same triple refused 23505 `chat_message_org_author_request_key`; other author / other org accepted; null text rows accepted; text row with request id refused 23514 `chat_message_request_check`; `on conflict … where request_id is not null do nothing` returns 0 rows).
- [x] AC6 forward-only, expand-only, previous image works — evidence: `git diff --stat origin/main...HEAD -- db/migrations` shows only the two new files and `README.md`; existing chat/rooms/disable DB tests unchanged and green; DB test "unsend works on an image message; has_image stays true" and "listMessages still lists an image message" pass; staged schema-check `40 window:*` (old rows `has_image false`, text insert without new columns accepted, unsend accepted, checks `convalidated = false` in the window) and `40 stage 4 rows still present` pass.
- [x] AC7 `pnpm migrate`, `migrate:smoke`, `schema:check`, `test:db` pass — evidence: reviewer runs above.

Ming verification after merge (carry into the PR):
- Before the release: check production `chat_message` size (`select count(*) from chat_message`, `select pg_size_pretty(pg_total_relation_size('chat_message'))`); file 1's partial unique index build blocks chat writes for one scan.
- After the release: `\d chat_message` shows `chat_message_body_check` (validated), `chat_message_request_check`, index `chat_message_org_author_request_key`; `\d chat_image` exists; text chat, unsend and room delete/disable behave as before.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R2: forward-only, expand-only, no applied migration edited, old check dropped only after the equal-for-old-rows check is validated. R6: `chat_image.org_id not null`, composite PK/FK lead with `org_id`, request index leads with `org_id`. R1: the DB test lives under `src/server/chat/` and imports only server/test fixtures; `check:layers` clean. R3/R7 not touched. R4: changed files match the plan's file list exactly (plus workflow files under `work/tickets/SIM-202/`). R5: all new constraints covered by schema-check and DB tests.

### Blockers from review agents
None.

### Nits (do not block)
- `scripts/schema-check.mjs` check `40 window: image row with body 'x' refused` also accepts `chat_message_body_check` as the failing constraint (logged deviation). In the window the old check accepts `'x'` for a live row, so only `chat_message_body_v2_check` can fail; the fallback branch is dead and makes the assertion slightly weaker than its name.
- `scripts/schema-check.mjs` `winIns` uses a string parameter `extra` as a boolean flag ("img"); a boolean `image` parameter would read clearer.

### Follow-ups (out of scope)
- SIM-203: return 409/422 when a replayed request id belongs to a message in another room (plan note); write `chat_image.created_at` equal to the message's `created_at`; delete the `chat_image` row in the unsend transaction (C4).
