## Attempt 1 — 2026-12-11
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "Finished in 183ms on 2270 files" (also prints the existing "No config found, using defaults" notice).
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: exit 0, "check-layers: 2160 files, no violations".
- `pnpm test`: exit 0, "Test Files 846 passed | 1 skipped (847); Tests 8693 passed | 7 skipped (8700)".
- `pnpm build`: exit 0. Both new routes are listed as dynamic.
- `DATABASE_URL=postgres://simap:simap@127.0.0.1:5432/simap pnpm test:db` (local throwaway PG 16): exit 0, "Test Files 70 passed (70); Tests 1148 passed (1148)".
- My numbers match impl-log exactly.

### Acceptance criteria
- [x] 1. WebP, GIF, APNG, mismatch, truncation → 422 `image_invalid`. Over 1 MB → `image_too_large` without reading the body. Side over 2,048 px → `image_too_large`. All before any DB access. Evidence: `src/lib/validate/chat-image.test.ts` (refuses WebP/GIF/APNG, mismatch, truncated/bad CRC/trailing byte, 2048/2049, 1 MB boundary); `images/route.test.ts` ("content-length over 1 MB … body is not read", "streamed over 1 MB … stream is cancelled", "… no pool, no post"). In `images/route.ts`, `readBytes` and `validateChatImage` run before `getPool()`.
- [x] 2. Metadata stripped before storage. Evidence: chat-image.test.ts strip tests for JPEG and PNG; db test "stored bytes = stripped input …" asserts that the stored bytes do not contain the `tEXt` payload. The strip set follows the spec mechanism (the photo parsers' strip); ICC survives, as documented in A8.
- [x] 3. Message and `chat_image` are inserted in one transaction with the room locked. `room_disabled` and `not_allowed` work (super_admin and no member row included). Evidence: db tests "inserts message …", "disabled room 422 …", "a failure after the message insert rolls back both rows". R7: grep finds no 401/403 in the new handlers; auth comes only from `withAuth`.
- [x] 4. A replay returns the stored message and writes nothing. A missing or malformed requestId is 422. Evidence: the db "replay" describe (5 tests); route test "requestId missing / malformed / twice / extra key is 422 invalid_request".
- [x] 5. 10 images per 10 minutes gives 429 `too_many_images`. 250 MB per org gives 409 `chat_images_full`. The text limit still applies. Evidence: db "limits" describe (11th is 429, unsent still counts, within 1 s of a text post is 429 `too_many_messages`, cap exact plus one byte, expired/unsent/other-org not counted); `rate.test.ts` `decideImageRate`.
- [x] 6. Org-wide sweep of at most 20 per post. Evidence: db test "an image post in R1 deletes exactly 20 expired image messages of quiet R2, the next the other 10" (the other org is untouched); "a text post in R1 deletes none in R2". The sweep runs inside the post transaction, a wording reading the plan documented (A5).
- [x] 7. GET visibility. Evidence: db "read" tests: other-org room and message, another room, unknown ids, text, expired and unsent are all 404; a User gets 404 on a disabled room while Manager and Admin can read. The query in `images.ts` scopes `r.org_id = $1` and repeats org on every join.
- [x] 8. GET headers and 304. Evidence: `images/[messageId]/route.test.ts` "200 with … Cache-Control and the ETag" and "304 with no body …"; db test `not_modified` (also with `W/` and a list). The headers match `members/[id]/photo/route.ts` except for the Cache-Control the spec asks for. No token appears in any URL.
- [x] 9. Unsend deletes `chat_image` in the same transaction; rights are unchanged; re-unsend is idempotent. Evidence: `chat.ts` `deleteMessage` (chat_image delete after the mention delete, audit `hadImage`); db tests "unsend deletes the chat_image row …" and "a Manager cannot unsend …; an Admin can …"; the early return on `row.deleted` is unchanged.
- [x] 10. Room delete and room disable cascade. Evidence: db "cascade" describe (`deleteRoom(force)`, `disableRoom`).
- [x] 11. DTO `image: {width,height} | null`. Evidence: `chat-dto.test.ts` (3 cases); db test "list, after and before pages carry image …"; `chat.db.test.ts` asserts `image: null` on an unsent message.
- [x] 12. No audit, no points, no mention, no notification or push. Bytes and hash do not leak. Evidence: db test "an image post is not a mention, not audited, no notification and no points"; route test "never calls after()"; the audit meta is `{messageId, authorId, own, hadImage}` and its test asserts the exact keys; no `console.*` in the new code.
- [x] 13. DB coverage list and green checks: see above.
- Ming verification after merge (not verified here; carry it into the PR): manual curl round trip on a dev deployment once the SIM-202 migration is live (POST 201 with `image`, GET 200, unsend, GET 404); confirm Assumptions A1–A9.

### Issues
None.

### Scope
- Every changed source file is in the plan's file list, except `src/server/chat/chat.db.test.ts`. That file is justified under impl-log *Out-of-plan files*: two existing assertions pinned the exact DTO shape and the audit meta keys, and the plan changes both. The edit only adds `image: null` and `hadImage: false` and renames one test title. Accepted.
- No High path changed (no `src/server/http/**`, migrations, `.sql`, config or env). The Gate stays `none`.

### Rules (CLAUDE.md)
No violations found.
- R1: `src/lib/validate/chat-image.ts` imports only lib. `src/server/chat/images.ts` starts with `import "server-only"`. The routes are the only entry into server code. check:layers is clean.
- R6: every query passes through `orgQuery` with `org_id = $1` taken from `ctx.scope`. The inserts take org from scope. The cap sum and the org sweep are per org.
- R7: refusals are 404/409/422/429/503, decided inside the transaction (Abort rolls back) or before any DB access.
- R2/R3: no schema or env change.

### Blockers from review agents
None.

### Nits (do not block)
- `src/server/chat/sql.ts:10`: `MESSAGE_COLUMNS` now has one long line (oxfmt leaves template strings alone). Consider wrapping it for readability.
- `src/app/api/rooms/[id]/chat/images/route.ts:27`: the declared mime is parsed again from the header after `readBytes` has already validated it. Harmless, but `readBytes` could return the media type.
- `readChatImage` runs the scoped visibility query twice (meta, then bytes). This is intentional, so a 304 never reads bytes. A row deleted between the two queries correctly gives 404.

### Follow-ups (out of scope)
- SIM-204: a text sent within 1 s after an image post gets 429 `too_many_messages`; honour `Retry-After` (plan, impl-log).
- `src/ui/copy/api.ts` `image_too_large` copy names the 100 KB device limit; SIM-204 needs chat-specific copy.
- Optional: extend the photo strip to drop ICC (APP2/`iCCP`) if Ming wants it (A8). This would also change profile photos.
