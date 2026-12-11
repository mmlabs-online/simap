Status: READY

# Plan — SIM-203: Chat images: validation, post and serve API

## Scope summary
This ticket covers the server side of `docs/spec-v1.md` PRE-08 *Images* (lines 1649-1739). The quotes it relies on:

- *Server checks* (l.1687-1694): "The request body is the raw image with `Content-Type` `image/png` or `image/jpeg`; the body is capped at 1 MB while it streams (422 `image_too_large`). In pure code in `src/lib/validate/` (reusing the profile-photo parsers, no server image library, no `sharp`), it checks that the header matches the declared type, that the image is static (a PNG with `acTL` is refused) and that each side is at most 2,048 px, all before any DB write; a failure is 422 `image_invalid` (or `image_too_large` for the dimensions). The bytes are stored after the photo parsers' metadata strip, so a stored image carries no metadata segments or chunks."
- *Post* (l.1695-1702): "The same access and room rules as a text post apply (member row, open room; 422 `room_disabled` …, checked in the transaction), the message rate limit and the image limits below. In one transaction with the room locked, the server inserts the message (empty body, has image) and its `chat_image` row, deletes the room's expired rows (bounded, as a text post) and up to 20 expired image messages of the whole org (OQ-223). A re-send with the same request id by the same author returns the stored message and writes nothing (D168 precedent). The response is the message DTO; the room signal is sent as for a text post. The message DTO gains `image: {width, height} | null` (null for text and unsent messages)."
- *Storage and serving* (l.1703-1711): "`GET /api/rooms/[id]/chat/images/[messageId]` behind the bearer returns the bytes with the profile-photo route's headers plus `Cache-Control: private, max-age=604800, immutable` and an ETag from the sha256 (`If-None-Match` answers 304). Whoever may read the room's chat list may read its images (every member of the org for an open room, D100; a User gets 404 for a disabled room, ROO-03); another org's room or message is 404 (SYS-01, R6); an unsent or expired message, or a message without an image, is 404." "Never a public link, never a token in a URL."
- *Abuse limits* (l.1712-1717): "at most 10 image messages per member per 10 minutes (429 `too_many_images`, nothing written) and at most 250 MB of live chat images per org (sum of `chat_image` sizes of messages neither expired nor unsent, checked in the post transaction; 409 `chat_images_full` …)". Moderation is unchanged: "the author or an Admin unsends; a Manager does not (OQ-227)".
- *Retention and deletion* (l.1718-1723): "Unsending deletes the message's `chat_image` row in the unsend transaction … Room delete (ROO-01) and room disable (ROO-03) delete the messages as today and their images go by cascade in the same transaction. … until then an expired image is unreadable and not counted in the org cap. Nothing is removed after a commit and nothing can be orphaned."
- l.1738: "Posting an image message writes no audit row and earns no points (as text). It counts as one message for unread counts, the message rate limit, the signal stream and the 7-day window."
- *Mentions and push* (l.1639-1641), NTF-01 (l.1287-1289): an image message "carries no mentions in v1, so it never pushes"; "a payload never holds the image bytes or its hash".
- OQ-223 answer (l.3810-3813): "each image POST also deletes, in its own transaction, up to 20 expired image messages of the whole org (not only the room); their `chat_image` rows go with them by cascade."
- D192 (`work/decisions.md` l.199) restates all of the above (formats, 1 MB, 2048 px, raw-body POST, requestId replay, GET headers, DTO field, 20-row org sweep, 10/10 min, 250 MB, unsend rights unchanged).
- Schema (SIM-202, merged): `db/migrations/20261211150000_chat_images.sql`. It has `chat_message.has_image` (stays true after unsend) and `request_id`, the partial unique index `chat_message_org_author_request_key (org_id, author_id, request_id) where request_id is not null`, and `chat_image`, with PK `(org_id, message_id)`, a cascade FK to `chat_message (org_id, id)`, checks on mime, 1-2048 px dimensions, `size_bytes = octet_length(bytes)` ≤ 1048576 and a 32-byte sha256, and the index `chat_image_org_created_idx (org_id, created_at) include (size_bytes)`.

**Wording conflicts flagged (the spec wins)**
- **Org sweep transaction.** Spec PRE-08 *Post* says the org sweep runs "in one transaction with the room locked". The ticket AC (copying OQ-223) says "in its own transaction". This plan reads "its own" as "the image POST's own transaction", as opposed to the PM default's "after its commit". On that reading the two agree. The sweep therefore runs inside the post transaction.
- **Dimension refusal code.** Over 2,048 px gives 422 `image_too_large`, per the spec "(or `image_too_large` for the dimensions)" and the ticket Scope. The ticket AC only says "refused with 422".
- **"No metadata segments or chunks".** The spec defines the strip as "the photo parsers' metadata strip". That strip drops JPEG APP1/APP13/COM and PNG `eXIf`/`tEXt`/`zTXt`/`iTXt`/`tIME` (`src/lib/validate/photo.ts:108-109`). ICC profiles (APP2, `iCCP`) and other APPn/ancillary chunks survive. This plan follows the spec's mechanism, and the tests assert the exact dropped set. See Assumption A8.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | WebP, GIF, APNG, header/type mismatch or truncated header → 422 `image_invalid`. Over 1 MB → 422 `image_too_large` without reading the rest. Over 2,048 px → 422 (`image_too_large`). All before any DB write. | Validator unit tests: `chat-image.test.ts` › "refuses WebP", "refuses GIF", "refuses APNG (acTL)", "refuses declared PNG with JPEG bytes and the reverse", "refuses truncated header", "2048 ok / 2049 refused per side". Route tests: `images/route.test.ts` › "over cap by content-length: 422 image_too_large, pool untouched" and "over cap while streaming: stream cancelled, 422 image_too_large", plus "refusals before DB never call getPool / postImageMessage". |
| 2 | Stored bytes carry none of the stripped metadata: a JPEG with APP1 EXIF/XMP and a PNG with `tEXt`/`eXIf` are stored without them. | `chat-image.test.ts` › "strips APP1 Exif, APP1 XMP, APP13, COM", "strips tEXt, zTXt, iTXt, eXIf, tIME", "stripped output re-parses and is idempotent". DB test `chat-images.db.test.ts` › "stores the stripped bytes; sha256 = sha256(bytes); size_bytes = length; created_at = message created_at". |
| 3 | One transaction with the room locked inserts the message (empty body, `has_image`) and its `chat_image` row. A disabled room gives 422 `room_disabled`. No member row (including a D86 super-admin) gives 422 `not_allowed`. No 401/403 after a side effect (R7). | DB tests › "post inserts message + image in one tx", "disabled room 422 room_disabled, nothing written", "super_admin / no member row 422 not_allowed", "a failure after the message insert rolls back both rows". The reviewer checks by grep that no `forbidden`/401 path exists in the new handlers (only `withAuth`). |
| 4 | Same author + same requestId returns the stored message and writes nothing. A missing or malformed `requestId` is 422. | DB tests › "replay same room: 200-path, row counts unchanged (chat_message, chat_image)", "replay of an unsent message returns the deleted DTO", "replay of a requestId used in another room: 409 not_allowed, no other-room data", "same requestId by another author creates a new message". Route tests › "requestId missing / malformed / duplicated / extra key: 422 invalid_request", "replay answers 200, new post 201". |
| 5 | 10 image messages per member per 10 min (429 `too_many_images`, nothing written). 250 MB live per org (409 `chat_images_full`). The text rate limit also applies to image posts. | DB tests › "11th image in 10 min: 429 too_many_images with retryAfterS, nothing written", "unsent image messages still count", "another member unaffected", "image post 1 s after a text post: 429 too_many_messages", "cap: exactly at cap ok, over cap 409, expired rows not counted, unsent (no row) not counted". Unit `rate.test.ts` › `decideImageRate` boundaries. |
| 6 | Each image POST deletes up to 20 expired image messages of the whole org. | DB test › "30 expired image messages in quiet room R2; image post in R1 deletes exactly 20 (cascade removes their chat_image), second post deletes the other 10", "text post in R1 deletes none in R2", "another org's expired image messages untouched". |
| 7 | GET visibility: member of the org for an open room; User 404 on a disabled room; other org's room or message 404; unsent, expired or no-image message 404. | DB tests on `readChatImage` › "member reads open room image", "other org room 404", "other org message id 404", "message in another room of same org 404", "unsent 404", "expired (unswept) 404", "text message 404", "User 404 / Admin 200 on disabled room (seeded directly, since disable deletes messages)". Route tests › "bad room id / bad message id 404". |
| 8 | GET headers: photo-route headers plus `Cache-Control: private, max-age=604800, immutable` and a sha256 ETag. A matching `If-None-Match` gives 304 with no body. No token in any URL. | Route tests `images/[messageId]/route.test.ts` › "200 headers: Content-Type from stored mime, Content-Disposition inline, CSP sandbox, nosniff, Content-Length, Cache-Control, ETag = \"<64 hex>\"", "304 on matching If-None-Match (also W/ and list), no body, ETag and Cache-Control present". DB test › "If-None-Match match does not read bytes" (`kind: not_modified`). Reviewer confirms the route signature takes no query token. |
| 9 | Unsend deletes the `chat_image` row in the unsend transaction. Rights unchanged (author or Admin; Manager 422 `not_allowed`). Idempotent re-unsend writes nothing. | DB tests › "unsend image message: chat_image row gone, GET 404, DTO image null", "audit meta hadImage true, no bytes/hash/size keys", "Manager unsend of other's image 422, row kept", "re-unsend: audit count and chat_image unchanged". Existing `chat.db.test.ts` delete tests stay green. |
| 10 | Room delete and room disable remove image rows by cascade in the same transaction. | DB tests › "deleteRoom removes chat_image rows", "disableRoom removes chat_image rows". |
| 11 | DTO gains `image: {width, height} \| null` (null for text and unsent). | DB tests › "post DTO has image {w,h}", "list: image message has image, text message null", "after/before pages carry image", "unsent → null". Unit `chat-dto.test.ts` › toDto mapping. |
| 12 | No audit row and no points from an image post. Bytes and hash never appear in logs, audit, notifications or push. No mention notification or push. | DB test › "image post writes no audit_log, notifications or points_ledger rows". Route test › "image POST never calls after()" (no push import in the route). The reviewer greps the new server code: no `console.*`, and the audit meta for unsend is `{ messageId, authorId, own, hadImage }`. |
| 13 | DB test coverage list (R6 room and message, expiry, unsend, disable, delete, replay, cap 409, rate 429). Checks green (R5). | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` locally. `pnpm test:db` locally against `compose.dev.yml` Postgres, and in CI. |

## Ming verification after merge
- Manual round trip on a dev deployment with a real Identity token. Do this after SIM-202's migration is live in that environment (SIM-202 plan: "SIM-203 should not post images until this migration is live").
  - `curl -X POST -H "Authorization: Bearer $T" -H "Content-Type: image/png" --data-binary @shot.png "<base>/api/rooms/<roomId>/chat/images?requestId=$(uuidgen)"` gives 201 `{message}` with `image`.
  - `curl` GET on `/api/rooms/<roomId>/chat/images/<messageId>` gives 200 and the bytes.
  - Unsend with `DELETE /api/rooms/<roomId>/chat/<messageId>`, then GET again: 404.
- Confirm Assumptions A1-A9 in the PR (Vietnamese summary in the PR description).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/validate/chat-image.ts` (new) | Pure code. `CHAT_IMAGE_LIMITS = { maxBytes: 1_048_576, maxPx: 2048 }`. `CHAT_IMAGE_TYPES = ["image/png","image/jpeg"]`. `parseChatImageQuery(params)` returns `{requestId}` or `{ok:false}`. `validateChatImage(bytes, declaredMime)` returns `{ok:true, mime, width, height, bytes}` (stripped) or `{ok:false, code:"image_invalid"\|"image_too_large"}`. | Ticket Scope; spec *Server checks* | No |
| `src/lib/validate/chat-image.test.ts` (new) | Unit tests (see Tests). | R5 | No (low) |
| `src/lib/chat/rate.ts` | Add to `CHAT_LIMITS`: `imagesPer10Min: 10`, `orgImageCapBytes: 250 * 1_048_576`, `orgImageSweepBatch: 20`. Add pure `decideImageRate(recent: Date[], now): ChatRateDecision`. | OQ-224, OQ-223 | No |
| `src/lib/chat/rate.test.ts` (existing) | `decideImageRate` boundaries. | R5 | No (low) |
| `src/lib/chat/types.ts` | `ChatMessageDto` gains `image?: { width: number; height: number } \| null`. The server always sets it. See A7. | DTO criterion | No |
| `src/lib/api/error.ts` | Add `image_invalid`, `too_many_images`, `chat_images_full` to `API_ERROR_CODES`. `image_too_large`, `invalid_request` and `not_allowed` already exist. | `apiError` typing | No |
| `src/ui/copy/api.ts` | Copy for the 3 new codes. `chat_images_full` uses the spec text verbatim: "This organisation's chat image space is full; older images free up within 7 days". The type (`satisfies Record<ApiErrorCode,string>`) forces this. Copy only, no UI behaviour. | D36, typecheck | No |
| `src/server/chat/sql.ts` | `MESSAGE_FROM` gains `left join chat_image ci on ci.org_id = m.org_id and ci.message_id = m.id`. `MESSAGE_COLUMNS` gains `m.has_image, ci.width as image_width, ci.height as image_height`. Never `ci.bytes` or `ci.sha256`. | DTO on list/after/before/post/unsend | No |
| `src/server/chat/chat.ts` | (a) `MessageRow` gains `has_image`, `image_width`, `image_height`. `toDto` sets `image` (null if `deleted` or no join row). (b) Export `lockRoom`, `inTx`, `Abort`, `refusal`, `toDto`, `MessageRow` for `images.ts`. (c) Extract the room sweep (l.196-204) into an exported `sweepRoom(c, scope, roomId, now)`, called by both posts with unchanged SQL. (d) `Refusal`: status gains `409`, code gains `too_many_images`, `chat_images_full`. (e) `deleteMessage`: after the mention delete, `delete from chat_image where org_id = $1 and message_id = $2::bigint`. The audit `meta` gains `hadImage: row.has_image`. | Unsend criterion, reuse | No |
| `src/server/chat/images.ts` (new) | `postImageMessage(...)` and `readChatImage(...)` (see Approach). | Ticket Scope | No |
| `src/server/chat/chat-dto.test.ts` (new) | Unit test of `toDto` image mapping. | Test plan "DTO mapping" | No (low) |
| `src/server/chat/chat-images.db.test.ts` (new) | DB integration tests (see Tests). | AC 13 | No (low) |
| `src/app/api/rooms/[id]/chat/images/route.ts` (new) | `POST`. | Ticket Scope | No |
| `src/app/api/rooms/[id]/chat/images/route.test.ts` (new) | Route tests, mocked like `chat/route.test.ts`. | R5 | No (low) |
| `src/app/api/rooms/[id]/chat/images/[messageId]/route.ts` (new) | `GET`. | Ticket Scope | No |
| `src/app/api/rooms/[id]/chat/images/[messageId]/route.test.ts` (new) | Route tests. | R5 | No (low) |

No other file changes. `src/lib/validate/photo.ts` and `png.ts` are reused unchanged: `parsePng`, `parseJpeg` and `stripPhotoMetadata` are already exported. `PNG_SIGNATURE` is not needed, because `parsePng` checks the signature itself. `src/server/request/read-bytes.ts` is reused unchanged. `etagMatches` is reused from `src/server/drive/image-flow.ts:54`. That is an import only; it reads no Drive config.

**High paths: none.** No change under `src/server/http/**`, `db/migrations/**`, `**/*.sql`, `**/config.*`, `src/proxy.*` or `.env.example`. `apiError` and `withAuth` are imported, not edited. The Gate stays `none`.

## Data model / migration
None. SIM-202's schema is used as is. All new SQL is inline in TypeScript (a `.sql` file would be High). Writes follow the SIM-202 guidance (`plan.md` l.146):
- `org_id` comes only from `ctx.scope` for both inserts (R6). It goes through `orgQuery` and the `select o.org_id from (select $1::uuid as org_id) o` insert pattern of `chat.ts:158-160`.
- `chat_image.created_at` is written as the same `$now` as the message, never the column default.
- `sha256` is computed in SQL as `sha256($bytes::bytea)` (PG 11+ built-in), so it is the hash of the stored bytes by construction (SIM-202 security-review follow-up). `size_bytes` is `octet_length($bytes::bytea)`.
- Bytes go as a `Buffer` parameter. `bytes` is selected only by the GET's byte query. No `select *` on `chat_image`.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/[id]/chat/images?requestId=<uuid>` | Raw body. `Content-Type: image/png` or `image/jpeg` (parameters ignored). At most 1,048,576 bytes. The query has exactly one key, `requestId`, a canonical UUID. | 201 `{ message: ChatMessageDto }` for a new post. 200, same shape, for a replay. `Cache-Control: no-store`. | 401/403 only from `withAuth`. 404 `not_found` (bad or unknown room id, other org). 422 `invalid_request` (requestId missing, malformed, repeated, or extra query keys). 422 `image_invalid` (wrong or missing content type, empty or unreadable body, not a valid static PNG/JPEG, header ≠ declared type, side 0). 422 `image_too_large` (body > 1 MB by header or stream; side > 2048). 503 `unavailable` (no pool). 422 `room_disabled`. 422 `not_allowed` (no member row). 409 `not_allowed` (requestId already used by this author in another room). 429 `too_many_messages` or `too_many_images` with `Retry-After`. 409 `chat_images_full`. | `tier: "user"`. Any member with a member row, in an open room. |
| GET | `/api/rooms/[id]/chat/images/[messageId]` | Bearer header. Optional `If-None-Match`. | 200 with the bytes. Headers: `Content-Type` (stored mime), `Content-Disposition: inline`, `Content-Security-Policy: sandbox`, `X-Content-Type-Options: nosniff`, `Content-Length`, `Cache-Control: private, max-age=604800, immutable`, `ETag: "<sha256 hex>"`. 304 with no body and `ETag`, `Cache-Control`, `nosniff`. | 401/403 only from `withAuth`. 404 `not_found` (bad ids, other org, other room, unsent, expired, no image, User on a disabled room). 503 `unavailable`. | `tier: "user"`. Same visibility as the chat list (`visibleRoomSql`). A D86 super-admin can read, as the list allows. |
| DELETE | `/api/rooms/[id]/chat/[messageId]` (existing) | unchanged | `message.image` is `null` | unchanged | unchanged |
| GET / POST | `/api/rooms/[id]/chat` (existing) | unchanged | each message has `image` (`{width,height}` or `null`) | unchanged | unchanged |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/chat-image.test.ts` › "accepts a minimal static PNG / baseline JPEG; returns mime, width, height" | AC1 |
| › "refuses WebP (RIFF), GIF (GIF89a), APNG (acTL) as image_invalid" | AC1 |
| › "refuses declared image/png with JPEG bytes and declared image/jpeg with PNG bytes" | AC1 |
| › "refuses truncated header, bad CRC, trailing byte after IEND / EOI" | AC1 |
| › "2048 x 1 and 1 x 2048 ok; 2049 on either side image_too_large; PNG IHDR width 0 image_invalid" | AC1 |
| › "bytes over 1,048,576 → image_too_large before parsing; exactly 1,048,576 accepted (padded fixture)" | AC1 |
| › "strips JPEG APP1 Exif, APP1 XMP, APP13, COM; keeps APP0 and APP2 (documented)" | AC2, A8 |
| › "strips PNG tEXt, zTXt, iTXt, eXIf, tIME; keeps iCCP (documented)" | AC2, A8 |
| › "stripped output re-parses with the same dimensions; stripping twice is identical" | AC2 |
| › `parseChatImageQuery` "ok uuid; missing, malformed, non-canonical, repeated, extra key refused" | AC4 |
| `src/lib/chat/rate.test.ts` › "decideImageRate: 9 in window ok, 10 refused, retryAfterS = until oldest leaves (≥1), rows older than 10 min ignored" | AC5 |
| `src/server/chat/chat-dto.test.ts` › "toDto: image {w,h} when joined and live; null for text; null when deleted even if a join row exists" | AC11 |
| `src/server/chat/chat-images.db.test.ts` › post: "inserts message (body '', has_image, request_id) and chat_image; DTO image {w,h}; 201-path replay false" | AC3, AC11 |
| › "stored bytes = stripped input; sha256 = sha256(bytes); size_bytes = length; chat_image.created_at = message created_at; mime as validated" | AC2 |
| › "disabled room 422 room_disabled; super_admin and sub without member row 422 not_allowed; unknown room and other-org room 404; nothing written" | AC3, R6 |
| › "a failure after the message insert rolls back both rows" (force with a mime that violates `chat_image_mime_check`, called directly) | AC3 |
| › replay: "same room returns stored DTO, replay true, counts of chat_message and chat_image unchanged, even when over the image rate"; "unsent stored message returns deleted DTO with image null"; "requestId used in another room → 409 not_allowed, response carries no message"; "same requestId by another author → new message"; "expired unswept stored row is deleted and the post proceeds" | AC4, A2, A3 |
| › rate: "10 image posts ok, 11th 429 too_many_images with retryAfterS, nothing written"; "an unsent image message still counts"; "another member unaffected"; "image post < 1 s after a text post → 429 too_many_messages" | AC5 |
| › cap: "sum + size = cap ok; sum + size = cap + 1 → 409 chat_images_full"; "expired rows not counted"; "unsent (row deleted) not counted"; "another org's rows not counted" | AC5, R6 |
| › org sweep: "30 expired image messages in quiet room R2: image post in R1 deletes exactly 20 (messages and chat_image), next post the remaining 10"; "text post in R1 deletes none in R2"; "other org untouched"; "room sweep still runs on image post" | AC6 |
| › GET (`readChatImage`): "member 200-path with mime, bytes, etag"; "If-None-Match match → not_modified"; "other org room 404"; "other org message id (same id via other org's room) 404"; "message in another room of same org 404"; "unsent 404"; "expired 404"; "text message 404"; "User on disabled room 404, Admin and Manager readable" | AC7, AC8, R6 |
| › unsend: "chat_image row deleted in the same tx; DTO image null; GET 404"; "audit meta has hadImage true and no bytes/sha256/size keys"; "Manager on another member's image 422 not_allowed, row kept"; "re-unsend writes nothing (audit count, rows)"; "text unsend meta hadImage false" | AC9 |
| › cascade: "deleteRoom removes the room's chat_image rows"; "disableRoom removes them in the same tx" | AC10 |
| › list: "list, after and before pages carry image for image messages and null for text" | AC11 |
| › side effects: "image post writes no audit_log, notifications or points_ledger rows" | AC12 |
| `src/app/api/rooms/[id]/chat/images/route.test.ts` › "bad room id 404"; "requestId missing / malformed / twice / extra key → 422 invalid_request"; "wrong content type 422 image_invalid"; "content-length > 1 MB → 422 image_too_large, body not read"; "streamed > 1 MB without content-length → 422 image_too_large, stream cancelled"; "WebP / GIF / APNG → 422 image_invalid"; "2049 px → 422 image_too_large"; "none of the above call getPool or postImageMessage"; "postImageMessage called with stripped bytes and declared mime"; "429 sets Retry-After"; "409 chat_images_full"; "new 201, replay 200, both no-store"; "never calls after()" | AC1, AC4, AC5, AC12, R7 |
| `src/app/api/rooms/[id]/chat/images/[messageId]/route.test.ts` › "bad room id / bad message id 404 without pool"; "200 with all headers"; "304 with no body, ETag and Cache-Control"; "404 passthrough"; "503 without pool" | AC7, AC8 |

Fixtures: build the PNGs in code (signature + IHDR + IDAT + IEND with real CRCs; add `tEXt`/`eXIf`/`acTL`/`iCCP` chunks as needed) and the JPEGs (SOI, APP0, APP1 "Exif\0\0…", APP1 XMP, APP13, COM, APP2, DQT, SOF0, DHT, SOS, scan bytes, EOI). Look first for a fixture builder in existing `photo.test.ts`/`png.test.ts` and reuse it if it is exported or importable from a test helper. Do not add binary files.

## Approach
1. **Validator (pure, `src/lib/validate/chat-image.ts`).**
   - `validateChatImage(bytes, declared)`:
     - If `bytes.length > maxBytes`, return `image_too_large`.
     - If declared is `image/png`: `parsePng(bytes)`. It already checks the signature, CRCs, IHDR first, IDAT, no `acTL` and IEND last. On failure, return `image_invalid`.
     - If declared is `image/jpeg`: require `FF D8 FF`, then `parseJpeg(bytes)`. On failure, return `image_invalid`.
     - The parser is chosen by the declared type, so a mismatch fails its parser and gives `image_invalid`.
     - If `width < 1 || height < 1`, return `image_invalid`. If `width > 2048 || height > 2048`, return `image_too_large`.
     - `stripped = stripPhotoMetadata(bytes, type)`. Re-parse `stripped`. If that fails or the dimensions differ, return `image_invalid` (fail closed, never store).
     - Return `{ mime, width, height, bytes: stripped }`.
   - `parseChatImageQuery`: exactly one entry with key `requestId`, a canonical UUID (`isCanonicalUuid`, `src/lib/validate/uuid.ts`).
   - R1: lib-only imports.
2. **Rate (pure).** `decideImageRate`: keep times with `now - t < 600_000`. If there are ≥ 10, then `retryAfterS = max(1, ceil((oldest_of_the_10 + 600_000 - now)/1000))`. It mirrors `decideChatRate` (`rate.ts:17-30`).
3. **DTO.** Change `sql.ts` as listed. In `toDto`: `image: r.deleted || r.image_width === null ? null : { width: r.image_width, height: r.image_height }`. `deleteMessage`'s `for update of m` stays valid with the left join, because it locks only `m`.
4. **`postImageMessage(db, scope, sub, access, roomId, img: {mime, width, height, bytes: Buffer}, requestId, now = new Date())`** in `src/server/chat/images.ts` (`import "server-only"`). It returns `Result<{ message: ChatMessageDto; replay: boolean }>` and runs in one `inTx`:
   1. Own member row `for no key update`. Room `for share`: 404, then 422 `room_disabled`, then 422 `not_allowed` if there is no member row (`access === "super_admin"` or no row). This copies `chat.ts:112-129`, so refusals come in the same order as a text post.
   2. `lockRoom(c, scope, roomId)`. Then the org image lock: `select pg_advisory_xact_lock(hashtextextended('simap.chat-images:' || $1::text, 0))` through `orgQuery`. Image posts are the only code that takes this lock, always after the room lock, so there is no deadlock (A6).
   3. Replay: `select id::text, room_id, created_at <= $now - interval '7 days' as expired from chat_message where org_id = $1 and author_id = $2 and request_id = $3`.
      - Live, same room: build the DTO with `select MESSAGE_COLUMNS … where m.id = …` and return `replay: true`. Nothing is written, and this runs before the limits.
      - Live, other room: abort 409 `not_allowed`, with no data from the other room (A2).
      - Expired: `delete from chat_message where org_id = $1 and id = $2::bigint` (the cascade removes its image), then continue (A3).
   4. Text rate: the same query and `decideChatRate` as `chat.ts:142-154`, giving 429 `too_many_messages`.
   5. Image rate: `select created_at from chat_message where org_id = $1 and author_id = $2 and has_image and created_at > $now - interval '10 minutes' order by created_at desc limit 10`. This uses `chat_message_author_time_idx (org_id, author_id, created_at)`. `decideImageRate` gives 429 `too_many_images`.
   6. Cap: `select coalesce(sum(size_bytes), 0)::bigint as n from chat_image where org_id = $1 and created_at > $now - interval '7 days'`. This is index-only on `chat_image_org_created_idx`. If `n + img.bytes.length > CHAT_LIMITS.orgImageCapBytes`, return 409 `chat_images_full`.
   7. Insert the message: `insert into chat_message (org_id, room_id, author_id, body, has_image, request_id, created_at) select o.org_id, $2, $3, '', true, $4, $5 from (select $1::uuid as org_id) o where o.org_id = $1::uuid on conflict (org_id, author_id, request_id) where request_id is not null do nothing returning id::text`. With 0 rows (impossible under the org lock, but kept as a backstop), re-run step 3's lookup and answer as a replay or a 409. Never catch 23505.
   8. Insert the image: `insert into chat_image (org_id, message_id, mime, width, height, size_bytes, sha256, bytes, created_at) select o.org_id, $2::bigint, $3, $4, $5, octet_length($6::bytea), sha256($6::bytea), $6::bytea, $7::timestamptz from (select $1::uuid as org_id) o where o.org_id = $1::uuid`.
   9. `notifyRoom(c, scope, roomId, "chat")`. It is delivered at commit, as for a text post.
   10. `sweepRoom(c, scope, roomId, now)`, the existing 500-row bounded sweep.
   11. Org sweep. It locks message rows first, the same lock order as the room sweep and the cascade, so it cannot deadlock with them:
       ```
       delete from chat_message where org_id = $1 and id in (
         select m.id from chat_image ci
         join chat_message m on m.org_id = ci.org_id and m.id = ci.message_id
         where ci.org_id = $1 and ci.created_at <= $2::timestamptz - interval '7 days'
           and m.created_at <= $2::timestamptz - interval '7 days'
         order by ci.created_at, ci.message_id limit 20
         for update of m skip locked)
       ```
       It is driven by `chat_image_org_created_idx`.
   12. Read the DTO back (`MESSAGE_COLUMNS`) and return `replay: false`. There are no mention rows, no `writeNotifications`, no `writeAudit` and no points.
5. **`readChatImage(db, scope, tier, roomId, messageId, ifNoneMatch, now)`** in `images.ts`:
   - Query 1: `select ci.mime, encode(ci.sha256, 'hex') as sha from rooms r join chat_message m on m.org_id = r.org_id and m.room_id = r.id join chat_image ci on ci.org_id = m.org_id and ci.message_id = m.id where r.org_id = $1 and r.id = $2 and m.id = $3::bigint and m.deleted_at is null and ${windowWhere("$4")} and ${visibleRoomSql("r", tier)}`. Any miss is 404 `not_found`.
   - `etag = "\"" + sha + "\""`. If `etagMatches(ifNoneMatch, etag)`, return `{ kind: "not_modified", etag }` without reading bytes.
   - Otherwise query 2 is the same query selecting `ci.bytes` only. If the row is gone in between, return 404.
   - Return `{ kind: "bytes", bytes, mime, etag }`. It never writes.
6. **Unsend** (`chat.ts` `deleteMessage`). After the `chat_message_mention` delete (l.381-386), run `delete from chat_image where org_id = $1 and message_id = $2::bigint`. The audit meta becomes `{ messageId, authorId, own, hadImage: row.has_image }`. The early return on `row.deleted` (l.370) keeps re-unsend write-free. Rights are unchanged.
7. **POST route** (`images/route.ts`), in R7 order inside `withAuth(..., { tier: "user" })`:
   1. `isCanonicalUuid(id)`, else 404.
   2. `parseChatImageQuery`, else 422 `invalid_request`.
   3. `readBytes(req, CHAT_IMAGE_LIMITS.maxBytes, CHAT_IMAGE_TYPES)`. `too_large` gives 422 `image_too_large`. `type`, `empty` and `read` give 422 `image_invalid`.
   4. `validateChatImage(bytes, declared)`, else 422 with its code. The declared type is the lowercased media type, already checked by `readBytes`.
   5. `getPool()`, else 503.
   6. `postImageMessage(..., Buffer.from(v.bytes.buffer, v.bytes.byteOffset, v.bytes.byteLength), ...)`.
   7. On a refusal: `apiError(r.status, r.code)`, plus `Retry-After` for 429, copying `chat/route.ts:55-58`.
   8. Otherwise `Response.json({ message }, { status: replay ? 200 : 201, headers: NO_STORE })`.
   - No `after()`, no push.
8. **GET route** (`images/[messageId]/route.ts`):
   - `isCanonicalUuid(id) && isMessageId(messageId)`, else 404. Then pool, else 503.
   - `readChatImage(pool, ctx.scope, ctx.tier, id, messageId, req.headers.get("if-none-match"))`.
   - Headers constant: `{ "Cache-Control": "private, max-age=604800, immutable", "X-Content-Type-Options": "nosniff" }`. Response shapes copy `members/[id]/photo/route.ts:26-38`, with `Content-Type` taken from the stored mime.
9. **Copy and codes:** add the 3 codes and their texts.
10. Run all Checks and `pnpm test:db` locally (compose Postgres).

**Rules**
- **R1:** the lib validator is pure. The routes import server code only through `src/app/api/**`. Every new server file starts with `import "server-only"`. `pnpm check:layers` verifies this.
- **R2:** no schema change.
- **R3:** no env.
- **R6:** every query has `org_id = $1` from `ctx.scope` through `orgQuery`. Joins repeat `org_id`. Inserts take org from scope. There is no cross-org read: the cap sum and the sweep are per org.
- **R7:** 401/403 only from `withAuth`. Every handler refusal is 404, 409, 422, 429 or 503, and DB refusals abort the transaction.
- **R4:** no UI behaviour. Only copy strings that the type forces.
- **R5:** tests as listed.
- **Logs:** the pool and `withAuth` log only error codes (`src/server/db/pool.ts:28`, `src/server/http/with-auth.ts:117-121`). The new code adds no logging.

## Specialist input used
From `consult-api-platform-engineer.md`:
- Adopted:
  - Finding 1: `readBytes` instead of `src/server/http`; no High path; the new error codes; `Retry-After` in the route.
  - Finding 2: call `parsePng`/`parseJpeg` directly, not `validatePhoto`; check that a PNG side is ≥ 1.
  - Finding 3: assert the exact strip set; re-validate the stripped bytes. One change: a failed re-validation is refused as 422 `image_invalid` (fail closed in pure code) rather than a 500.
  - Finding 4: lock order copied from `postMessage`.
  - Finding 6: the DTO through a left join in `MESSAGE_FROM`; never select bytes; `null` when deleted.
  - Recommendations kept: the R7 route order; header checks before `getPool`; replay looked up after the lock and before the limits; an unsent replay answers 200 with the deleted DTO; an expired replay row is deleted, then the post proceeds; `on conflict … do nothing` as a backstop; the image rate as a DB count with pure `decideImageRate`; the order replay → text rate → image rate → cap; the org advisory lock; the org sweep in the same transaction; unsend deletes the row and audits `hadImage`; the GET with one scoped query, a 304 before reading bytes, strong sha256 ETag and reused `etagMatches`; the test matrix.
- Adjusted:
  - A cross-room replay uses **409 `not_allowed`**, not a new `request_id_reused` code. It follows the D168 announcements precedent (`src/server/announcements/announcements.ts:99-101`: a repeat of a request id by another publisher is 409 `not_allowed`), so no new code is added.
  - The org advisory lock is taken right after `lockRoom` and **before** the replay lookup, which makes the replay, the image rate and the cap all exact.
  - The org sweep is driven from `chat_image` via `chat_image_org_created_idx`, because `chat_message` has no `(org_id, created_at)` index. It locks `m` rows (`for update of m skip locked`), not `chat_image` rows. Locking `chat_image` first could deadlock with a concurrent room sweep that cascades into the same image row.
  - sha256 is computed in SQL (`sha256(bytea)`) instead of `node:crypto`, so it always matches the stored bytes (SIM-202 security-review optional hardening).
- Rejected:
  - Making `image` required on `ChatMessageDto` (see A7).
  - A chat-only extended strip set (see A8).

From SIM-202 follow-ups (`security-review.md` l.59-65, `review.md` l.44, `plan.md` l.146): org from token for both inserts; refuse a cross-room replay; enforce the org cap; check magic bytes and decoded dimensions; sha256 integrity; delete the image in the unsend transaction with a test; `created_at` equal to the message's. All are covered above. The README wording fix for rollback is a SIM-202 doc follow-up under `db/migrations/README.md`. It is not done here: R4, and it is not in this file list.

## Assumptions
Ming confirms these in the PR. Each is the consultant's recommendation or follows the spec.
- **A1 (consult Q1).** A missing, malformed, repeated or extra query key gives **422 `invalid_request`**, as the ticket AC says ("is 422"). The music upload uses 400 for query shape. The ticket wins here. The spec is silent.
- **A2 (consult Q2).** A requestId this author already used in another room gives **409 `not_allowed`** (D168 announcements precedent). It never returns or describes the other message.
- **A3.** A requestId whose stored message is expired but not yet swept: that row is deleted in the transaction (the cascade removes its image) and the post proceeds as new.
- **A4 (consult Q3, settled by spec).** A side over 2,048 px gives 422 `image_too_large`.
- **A5 (consult Q4, settled by spec).** The org sweep runs inside the image POST's transaction. "In its own transaction" (OQ-223 answer, ticket AC) is read as "the POST's own", per the spec's *Post* line.
- **A6 (consult Q6).** The org cap is exact: image posts take an org advisory xact lock (`'simap.chat-images:' || org_id`) after the room lock. All image posts of an org are serialized for the few milliseconds of the transaction. The 10-per-10-min image limit is therefore exact too. The text limit keeps today's per-room behaviour.
- **A7 (consult Q7).** `ChatMessageDto.image` is declared **optional** (`image?: {width,height} | null`), like `hasSeat?` and `mentions?`. The server always sends it (`null` for text and unsent). This keeps the ~9 UI and lib test fixtures that build DTOs untouched (R4; UI is SIM-204). SIM-204 may make it required.
- **A8 (consult Q8).** The strip is exactly the photo parsers' strip, as the spec prescribes. ICC (APP2, `iCCP`) and other APPn/ancillary chunks survive. They carry no location or authoring data in normal files, and browser-prepared images (canvas re-encode, spec *Prepared in the browser*) carry none anyway. Extending the drop set would change profile-photo behaviour, so it would be a follow-up ticket if Ming wants it.
- **A9.** "250 MB" = 250 × 1,048,576 bytes, consistent with "1 MB" = 1,048,576 in the schema check (`chat_image_size_check`).
- The `image_too_large` copy in `src/ui/copy/api.ts:69` names the 100 KB device-image limit. It is left unchanged because it is shared with other features. SIM-204 shows its own chat copy ("This image is too large to send", spec l.1684).
- **For SIM-204 (not this ticket).** An image counts toward the 1-message-per-second text limit (spec l.1738). A text sent "right after the image post succeeds" (spec l.1676) within 1 s gets 429 `too_many_messages`. SIM-204 must wait for or honour `Retry-After` before posting the trailing text. Recorded here so the orchestrator can carry it into SIM-204.
- **Hotspots.** `src/lib/api/error.ts` and `src/ui/copy/api.ts` are append-only lists that many tickets touch. SIM-119.1 (IN_PROGRESS) may add codes there, so a trivial rebase conflict is possible. No other open ticket edits `src/server/chat/**`.
- **Size.** Production code is about 450-550 changed lines, and tests add about 800-900. That is above the ~400-line guide, mostly because of tests. The pieces share the DTO, codes and fixtures, so this plans one PR (consultant: "I think it fits one M if the DTO change stays a join"). See the Split proposal for the fallback.
- **Deploy order.** SIM-202's migration must be live before this code is released. Nothing in the UI posts images until SIM-204.

## Blocking questions
None.

## Split proposal
None required. Fallback if the implementer's diff exceeds ~1,500 changed lines or the first review asks for it:
- **SIM-203a**: validator; rate and DTO changes; error codes and copy; `postImageMessage` and the POST route; the unsend `chat_image` delete and `hadImage`. Unsend ships with the post, so no image can outlive its unsend. Tests for those parts.
- **SIM-203b**: `readChatImage` and the GET route with their tests.

Until 203b merges, images exist but cannot be fetched. That is harmless, because the UI (SIM-204) depends on both.
