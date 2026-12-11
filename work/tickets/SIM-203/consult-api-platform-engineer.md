## Findings

1. **No High path is forced.** `readBytes` is in `src/server/request/read-bytes.ts`, not `src/server/http/**`. It already checks the declared content type (a list is allowed), refuses a `content-length` over the cap without reading, and caps again while streaming. The music upload route uses it the same way. `apiError`/`withAuth` already exist. The Gate stays "none" as long as the work avoids these High paths:
   - `src/server/http/**`
   - `**/config.*`
   - `src/proxy.*`
   - `.env.example`
   - `*.sql`, `db/migrations/**`
   - **One thing needs checking.** `apiError(status, code)` takes an `ApiErrorCode` from `src/lib/api/error.ts` (`API_ERROR_CODES`, around line 156). That file is not High, but it must gain these new codes: `image_invalid`, `too_many_images`, `chat_images_full`, plus whichever replay-conflict and bad-request codes are chosen.
   - Those codes also need copy in `src/ui/copy/api.ts`. `too_many_messages` is the precedent there (line 104). `image_too_large` already exists in `API_ERROR_CODES`. Also check `Refusal` in `src/server/chat/chat.ts`: its `code` union and status union (404/422/429) need `409`, `too_many_images`, `chat_images_full` and the replay-conflict code.
   - A migration is not needed. A new `.sql` file would be High, so keep the sweep SQL inline in TS.
   - The 429 `Retry-After` is set in the route (as in `chat/route.ts` lines 55-58), not in `src/server/http`.

2. **`validatePhoto` cannot be reused.** It forces square images of 64–512 px and a 256 KB cap. `chat-image.ts` must call `parsePng` (`png.ts`) and `parseJpeg` (`photo.ts`) directly. It also needs `stripPhotoMetadata` and the PNG/JPEG signature check.
   - `parsePng` already refuses `acTL`, bad CRCs, a missing IDAT and trailing bytes. It returns only `image_not_png`, which maps to `image_invalid`.
   - `parseJpeg` is strict (one SOF, EOI last).
   - The 2,048 px check is separate. A side of 0 is already refused by the JPEG parser. For PNG, check `width >= 1` (IHDR can say 0).
   - `PNG_SIGNATURE` is not exported from `photo.ts`. Either export it or copy it.
   - Dimension refusal: the spec says "`image_invalid` (or `image_too_large` for the dimensions)", and the ticket says 422 `image_too_large`.

3. **The strip is not total.** It drops PNG `eXIf`, `tEXt`, `zTXt`, `iTXt` and `tIME`. It drops JPEG APP1, APP13 and COM only before the first SOS. APP2 (ICC), other APPn markers and PNG `iCCP`, `sPLT` or private chunks survive. The AC says "no metadata segments or chunks"; the tests should assert exactly the dropped set. Raise the leftover APPn/ICC question with Ming (see open questions). Run `validate` on the stripped bytes again, as the photo route does, and treat a failure as a bug (500).

4. **The postMessage lock order to copy** (`chat.ts`):
   - own member row `for no key update`
   - room `for share` (404 if the room is missing, 422 `room_disabled`, 422 `not_allowed` if there is no member row)
   - `lockRoom`
   - rate select
   - insert
   - room sweep (`CHAT_LIMITS.cleanupBatch` 500, `skip locked`)
   - `notifyRoom` inside the tx, which is delivered at commit
   - Image posts follow the same order. The member and room checks come first, so the 422 order matches a text post.

5. **The replay key has no `room_id`.** `chat_message_org_author_request_key` is on `(org_id, author_id, request_id)`, as SIM-202's `security-review.md` and `review.md` flagged. `chat_image.created_at` defaults to `now()`, but the review asks for it to equal the message's `created_at`.

6. **The DTO and list query.**
   - `MESSAGE_COLUMNS` and `MESSAGE_FROM` in `src/server/chat/sql.ts` feed list, post and unsend, so one change covers every response.
   - Extend `MESSAGE_FROM` with `left join chat_image ci on ci.org_id = m.org_id and ci.message_id = m.id`, and select only `ci.width as image_width, ci.height as image_height`. Never select `bytes`. `deleteMessage` uses `for update of m`, so the outer join is safe.
   - Alternatively use scalar subqueries in `MESSAGE_COLUMNS`, like `mentions`. The PK `(org_id, message_id)` makes either cheap.
   - Add `image: {width, height} | null` to `ChatMessageDto` in `src/lib/chat/types.ts`. `toDto` returns `null` if `deleted` or the join is null.
   - Existing mocks and fixtures that build `ChatMessageDto` need the field. Alternatively declare it optional (`image?`) like `hasSeat?` and `mentions?` and tolerate a missing field in the UI. Spec wording is "gains `image`", so required is cleaner, but optional avoids touching many fixtures. This is a choice for the plan.
   - `has_image` stays true after unsend, so rely on the join (the row is gone) plus the `deleted` flag.

## Recommendations

**Routes and codes (R7 order)**

POST `/api/rooms/[id]/chat/images` (`withAuth`, `{ tier: "user" }`; 401/403 only from the wrapper):
1. Room id not a canonical UUID: 404 `not_found`.
2. Query shape. The AC says missing or malformed `requestId` is 422; music uses 400 `invalid_request` for query shape. The AC wins, but the ticket must name the code. I suggest 422 `invalid_request`, using `isCanonicalUuid`, with unknown query keys also refused. Ask Ming (below).
3. `readBytes(req, 1_048_576, ["image/png","image/jpeg"])`:
   - `type`, `empty` and `read` → 422 `image_invalid`
   - `too_large` → 422 `image_too_large`
   - Photo route precedent uses `image_not_supported` for the type, but spec §Server checks says `image_invalid`.
4. Validate (pure), check the declared type against the header magic, run the strip, validate the stripped bytes again, compute sha256 in the server layer (`node:crypto`; keep `src/lib/validate/chat-image.ts` pure).
5. `getPool()` null → 503.
6. `postImageMessage`, all DB refusals as domain codes:
   - 404 `not_found`
   - 422 `room_disabled`
   - 422 `not_allowed`
   - 429 `too_many_messages` or `too_many_images` with `Retry-After`
   - 409 `chat_images_full`
   - replay conflict (below)
7. Success: 201 `{message}` with `Cache-Control: no-store`. Replay: 200 with the same body shape. The music route returns 200 on replay, so this is consistent and lets tests tell them apart.

Everything that can return 4xx for auth or access reasons happens before the transaction writes. The wrapper does 401/403, and the domain refusals roll back. So R7 holds. Do not add any `forbidden` or 401 path inside the handler.

**Header checks before DB.** The ticket says "before any DB write". Everything above (steps 1-4) is before `getPool`, which also keeps a rejected upload from taking a connection. One cost to accept: a non-member or a disabled-room caller streams up to 1 MB before the 422. That matches the music route, except the music route reserves first. A cheap pre-read refusal would need a DB read before the body. I would not add one. The wrapper already authenticates, and the rate limit protects writes.

**Replay semantics**
- Look up replays inside the transaction after `lockRoom`: `select ... from chat_message where org_id=$1 and author_id=$2 and request_id=$3` (by the replay index).
  - Same room → return the stored DTO, 200, nothing written. This happens before the rate limits and the cap, so a retry never gets a 429 or 409.
  - Different room → refuse with a domain code. I recommend 409 with a new code such as `request_id_reused`, or 422 `invalid_request`. It must not leak the other room's message, and it is a domain refusal that creates nothing.
  - The stored row is unsent: return the DTO with `deleted: true, image: null`, 200 (music returns 404 for a deleted replay).
  - The stored row is expired but not yet swept: this needs a decision. Recommended: delete that expired row in the same tx (it is org data in the caller's own org), then insert as new, so a stale replay does not fail on the unique index.
- Backstop for a race: the room lock does not serialize two requests with the same `requestId` in different rooms. Use `insert ... on conflict (org_id, author_id, request_id) where request_id is not null do nothing returning id`. If it returns 0 rows, re-select the existing row and answer as a replay or conflict. This is the pattern SIM-202's schema-check already proved (it checked the `on conflict ... where request_id is not null do nothing` form and found it returns 0 rows). Never rely on catching 23505.
- Take `org_id` only from `ctx.scope` for both inserts (R6). Set `chat_image.created_at` to the same `now` as the message.
- The replay response must not include any other room's data. Compare `room_id` before building the DTO.

**Rate limits**
- Text limit first (`decideChatRate`, same query as a text post). This is the existing limiter.
- Image limit: a DB count in the same transaction, after the room lock:
  ```
  select created_at from chat_message
  where org_id=$1 and author_id=$2 and has_image and created_at > $now - interval '10 minutes'
  order by created_at desc limit 10
  ```
  - 10 rows means refuse. `retryAfterS` = seconds until the oldest of those 10 ages out (at least 1), computed in a pure `decideImageRate` in `src/lib/chat/rate.ts` with `CHAT_LIMITS` additions (`imagesPer10Min: 10`).
  - The DB count counts unsent image messages too (`has_image` stays true), so unsend-and-resend does not dodge the limit. This is deliberate. An expired row that was swept no longer counts, which is fine (10 minutes is far under 7 days).
  - It holds on the single instance and on several, since it is under the room lock and a member's posts across rooms are not serialized. Concurrent posts by one member in two rooms can exceed by a few. Apply the same advisory org lock below (or a per-member lock) if strictness is wanted. The text limit has the same property today.
- Add a test and the index check: the query uses `chat_message` with `org_id, author_id`. The DB optimizer consult may already cover indexes. I did not check whether an `(org_id, author_id, created_at)` index exists (the text rate query uses the same filter).

**Org cap**
- `select coalesce(sum(size_bytes),0) from chat_image where org_id=$1 and created_at > $now - interval '7 days'`. This is index-only over `chat_image_org_created_idx` (its `include (size_bytes)` exists for this). It relies on `chat_image.created_at = message created_at`, so write it explicitly.
  - Unsent images have no row. Expired but unswept rows are excluded by the date filter. This matches the spec ("neither expired nor unsent").
  - Refuse when `sum + stored.length > 250 * 1024 * 1024` with 409 `chat_images_full`.
  - Order: replay, text rate, image rate, cap. That way a replay never fails on the cap.
- The cap races across rooms, because the room lock is per room. The worst case is an overshoot of one image per concurrent room. To make it exact, take `pg_advisory_xact_lock(hashtextextended('simap.chat-images:' || org_id, 0))` after `lockRoom` in image posts only. The order is always room then org lock, and text posts and unsend never take the org lock, so there is no deadlock. Accepting a small overshoot is also defensible; record the decision either way.
- Run the org-wide sweep after the insert, as the spec says:
  ```
  delete from chat_message where org_id=$1 and id in (
    select id from chat_message where org_id=$1 and has_image and created_at <= $now - interval '7 days'
    order by id limit 20 for update skip locked)
  ```
  The `chat_image` rows and mentions go by cascade. `skip locked` avoids waiting on or deadlocking with other rooms' transactions. No room signal is needed for those, because reads skip them already.
- Doing the sweep before the cap check would free space for this post. The spec says expired images do not count even before the sweep, so either order gives the same result. Keep it after the insert and the room sweep.
- **Spec conflict to resolve:** the AC line says the org sweep runs "in its own transaction"; the ticket's Scope and spec PRE-08 *Post* say "in one transaction with the room locked", and spec *Retention* says "Nothing is removed after a commit and nothing can be orphaned". I recommend the same transaction (spec wins) and noting the AC wording as a ticket typo.

**Unsend** (`deleteMessage`):
- Add `delete from chat_image where org_id=$1 and message_id=$2::bigint` in the unsend transaction, after the update and before the audit write. Re-unsend returns early at `row.deleted`, so it writes nothing.
- The audit `meta` gains `hadImage: row.has_image` (a boolean only; never bytes, hash or size). That needs `m.has_image` in the select. Adding it to `MESSAGE_COLUMNS` as an extra field also changes `MessageRow`; selecting it just for unsend is cleaner.
- Rights are unchanged (author, or Admin). A Manager gets 422 `not_allowed`. There is no `Refusal` change.

**GET** `/api/rooms/[id]/chat/images/[messageId]`
- 404 for a non-canonical room id or a bad `messageId` (`isMessageId`).
- One query, scoped to `ctx.scope`:
  ```
  select i.mime, i.sha256, i.bytes from rooms r
  join chat_message m on m.org_id=r.org_id and m.room_id=r.id
  join chat_image i on i.org_id=m.org_id and i.message_id=m.id
  where r.org_id=$1 and r.id=$2 and m.id=$3::bigint and m.deleted_at is null
  and m.created_at > $now - interval '7 days' and <visibleRoomSql("r", tier)>
  ```
  Any miss is 404 `not_found`. This covers other-org, other room, unsent, expired, no image and a disabled room for a User. A Manager or Admin can read a disabled room's chat list (`visibleRoomSql` is `true` for them), so the same applies for images. That matches the list route. `ctx.access === "super_admin"` can read, as with the list.
- Read the sha256 first for the 304 check, so the bytes need not leave the database on a match. Do a second query for the bytes only when needed, or accept reading them (1 MB at most). A cheap option is one query selecting `sha256` and then `bytes` only if the ETag differs.
- Headers: take the photo route's `IMAGE_HEADERS` (`X-Content-Type-Options: nosniff`) plus `Content-Type` (from the stored mime, not the request), `Content-Disposition: inline`, `Content-Security-Policy: sandbox`, `Content-Length`. Replace `Cache-Control` with `private, max-age=604800, immutable`.
  - ETag: a strong quoted hex, `"<sha256 hex>"`. Compare `If-None-Match` as a list and handle `*` and the weak `W/` prefix, since `getOwnPhoto` in `src/server/members/photo.ts` has the existing matcher; reuse it if it is exported, otherwise add a small pure helper with tests.
  - 304 carries `ETag` and `Cache-Control` and no body.
- `immutable` plus `max-age=604800` is safe because the content for a message id never changes. A browser may keep a copy after unsend. The server cannot revoke it, and the response is private. Mention it in the PR note, since the spec chose it.
- A wrong-room request for a real message id in another room of the same org is 404 (the join includes `r.id`).

**DTO and sweeps in the list.** The list needs no image-specific code beyond the join. The list's window excludes expired messages, so `image` is never shown for them.

**Mentions and notifications.** Image posts insert no `chat_message_mention` rows, call no `writeNotifications`, no `sendMentionPushes`, no `writeAudit`, no points. Keep the route free of `after()`. The room signal is `notifyRoom(c, scope, roomId, "chat")` inside the transaction, as a text post.

**Test matrix**
- Unit `chat-image.test.ts`:
  - PNG and JPEG OK; WebP, GIF and APNG (`acTL`) refused.
  - Type mismatch both ways (declared PNG with JPEG bytes and the reverse).
  - Truncated header; CRC error; a trailing byte after IEND or EOI.
  - 2,048 px passes and 2,049 px fails, on each side separately. 1 px passes, 0 fails.
  - 1,048,576 bytes passes and +1 fails (the cap is on the raw body; also the stripped output is never larger).
  - Metadata is stripped: JPEG APP1 EXIF and XMP, APP13, COM; PNG `tEXt`, `eXIf`, `zTXt`, `iTXt`, `tIME`. State what survives (APP0, APP2, `iCCP`) so the test is honest.
  - Idempotent: stripping a stripped image changes nothing. The output revalidates.
- Unit: DTO mapping (`image` for a live image row, `null` for text, `null` for unsent); `decideImageRate` boundaries (9 ok, 10 refused, `retryAfterS` rounding); ETag/`If-None-Match` matcher (list, `*`, weak).
- Route tests (mocked, like `chat/route.test.ts`):
  - Order and codes: bad room id 404; missing, malformed or duplicated `requestId` 422; wrong content type 422; over the cap by header 422 `image_too_large` and by stream with no content-length (assert the stream was cancelled, not fully read); WebP, GIF and APNG 422 `image_invalid`; 429 sets `Retry-After`; 201 and 200 replay; the pool is not touched on any pre-DB refusal.
  - GET 200 headers (all of them), 304 (no body, `ETag` present), 404 variants, bad ids, no token in the URL.
- DB tests (`*.db.test.ts`): replay in the same room (nothing written: count rows before and after, including `chat_image`); replay in another room; replay by another author (a new message); concurrent same `requestId` across two rooms; rate 429 text and image (unsent still counts, other member is unaffected); cap 409 (seed a large `chat_image` sum, check exactly at the cap, an expired row not counted); org sweep (30 expired image messages in a quiet room → one image post in another room deletes exactly 20; a text post in another room deletes none); room sweep; unsend (row deleted, GET 404, audit meta has the flag and no bytes or hash, re-unsend writes nothing, Manager 422); disable and delete (cascade); R6 (other org's room and message 404, an image with the same message id in another org not served); a User on a disabled room 404 for GET, Admin 200; no member row (D86 super-admin) 422 `not_allowed`; the byte-level storage check (stored bytes equal the stripped bytes, `sha256` equals `sha256(stored)`, `size_bytes` equals length, `created_at` equals the message's); no `audit_log`, notification or points rows from an image post; a post failure rolls back both rows (force a failure after the message insert).

## Risks
- A **cross-room replay** answer must not leak the other room's message. Treat it as a security test.
- The **cap and image-rate counts under a per-room lock** can overshoot across rooms or across a member's rooms. This is bounded, but note it in the plan. An org-level advisory lock fixes the cap.
- Holding the room lock while writing up to 1 MB and sweeping 520 rows is short, but run the sweeps after the insert, and keep the bytes parameter as a `Buffer`.
- **Large bind parameters and logging:** make sure the DB layer or pool never logs query parameters. Check `src/server/db/**` and any slow-query logging. Bytes and hash must not appear in logs.
- The strip leaves ICC (APP2, `iCCP`) and other chunks, so "no metadata" is "none of the privacy-sensitive ones the photo parsers drop".
- `Refusal` and `ApiErrorCode` additions touch `src/lib/api/error.ts` and `src/ui/copy/api.ts`. This is the one place SIM-204 depends on, so keep the codes final.
- The `immutable` cache lets a browser keep an unsent image until the entry expires; this follows the spec.
- If the test matrix is too big, the ticket's own split applies (validator and post, then serve and unsend). I think it fits one M if the DTO change stays a join.

## Open questions
1. A malformed or missing `requestId`: the AC says 422, music says 400. Which code? Suggest 422 `invalid_request`.
2. A replay of a `requestId` stored in another room: 409 with a new code (`request_id_reused`) or 422 `invalid_request`?
3. Dimensions over 2,048 px: `image_too_large` (spec/ticket) or `image_invalid`? I assume `image_too_large`.
4. The org sweep: same transaction (spec and ticket Scope) or its own (AC wording)? Recommend same.
5. A replay of an unsent message: 200 with the deleted DTO (my recommendation) or 404 as music does?
6. Org cap exactness: accept a small cross-room overshoot, or add the org advisory lock? Recommend the lock, since it is cheap.
7. Is `ChatMessageDto.image` required (fixtures change) or optional like `hasSeat`/`mentions`?
8. The leftover ICC/APP2/`iCCP` chunks after the strip: acceptable for v1, or extend the drop set? Extending `PNG_DROP`/`JPEG_DROP` would change profile-photo behaviour, so it would need a separate chat-only strip or a ticket decision.

Files read: `/home/user/simap/work/tickets/SIM-203/ticket.md`, `/home/user/simap/docs/spec-v1.md` (lines 1680-1730), `/home/user/simap/db/migrations/20261211150000_chat_images.sql`, `/home/user/simap/db/migrations/20261211150100_chat_images_validate.sql`, `/home/user/simap/work/tickets/SIM-202/security-review.md`, `/home/user/simap/work/tickets/SIM-202/review.md`, `/home/user/simap/src/server/chat/chat.ts`, `/home/user/simap/src/server/chat/sql.ts`, `/home/user/simap/src/lib/chat/types.ts`, `/home/user/simap/src/lib/chat/rate.ts`, `/home/user/simap/src/lib/validate/photo.ts`, `/home/user/simap/src/lib/validate/png.ts`, `/home/user/simap/src/server/request/read-bytes.ts`, `/home/user/simap/src/app/api/rooms/[id]/chat/route.ts`, `/home/user/simap/src/app/api/rooms/[id]/chat/[messageId]/route.ts`, `/home/user/simap/src/app/api/rooms/[id]/music/queue/upload/route.ts`, `/home/user/simap/src/app/api/me/photo/route.ts`, `/home/user/simap/.github/risk-tiers.yml`. I did not read `src/server/members/photo.ts` or `src/server/db/**`, so the ETag helper reuse and the no-logging claim are unchecked.
