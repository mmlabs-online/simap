# SIM-203: Chat images: validation, post and serve API

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-202 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/440 |

## Goal
A member can post one PNG or JPEG image to a room's chat and every member who can read that chat can fetch it, with the image checked, stripped of metadata, org-scoped and gone exactly when its message goes.

## Scope reference
`docs/spec-v1.md` PRE-08 *Images* (*Server checks*, *Post*, *Storage and serving*, *Abuse limits*, *Retention and deletion*), PRE-08 *Message body*, §4 *Chat message* and *Chat image*, ROO-01, ROO-03, SYS-03, NTF-01 chat mention; OQ-218 to OQ-224, OQ-227 (answered); D192, D92, D100, D168, R6, R7.

## Scope
- `src/lib/validate/chat-image.ts` (pure): declared type `image/png` | `image/jpeg`; header matches the type; static only (PNG `acTL` refused); width and height from the header, each 1–2,048 px; size ≤ 1 MB; metadata strip via the profile-photo parsers (`src/lib/validate/photo.ts`, `png.ts`); returns mime, width, height and the stripped bytes, or `image_invalid` / `image_too_large`.
- `postImageMessage` in `src/server/chat/`: access as a text post (member row, open room), message rate limit plus 10 image messages per member per 10 minutes (429 `too_many_images`); in one transaction with `lockRoom`: `room_disabled` check, org cap 250 MB of live images (409 `chat_images_full`), request-id replay (same author + requestId → stored message, nothing written), insert message (`body = ''`, `has_image`) and `chat_image` (sha256 of stored bytes), the room's bounded expired-row sweep, and an org-wide sweep of up to 20 expired image messages (OQ-223); room signal after commit as a text post.
- Unsend deletes the message's `chat_image` row in the unsend transaction; the SYS-03 unsend row notes whether the message had an image (never bytes, hash or size).
- Message DTO gains `image: {width, height} | null` (null for text and unsent messages) on list, `after`/`before` and post responses.
- Routes: `POST /api/rooms/[id]/chat/images?requestId=<uuid>` (raw body, body capped at 1 MB while streaming, header checks before any DB write); `GET /api/rooms/[id]/chat/images/[messageId]` with the chat list's visibility rule, photo-route headers plus `Cache-Control: private, max-age=604800, immutable`, ETag from sha256, 304 on `If-None-Match`.
- DB tests and route tests.

## Out of scope
- Any UI (SIM-204); captions or mentions on image messages (none in v1, D192); thumbnails, WebP, GIF (D192); Drive; Admin-configurable limits; a server image library (no `sharp`).

## Acceptance criteria
- [ ] "static PNG and JPEG only (no WebP, no GIF or animation)"; "server limit 1 MB and each side ≤ 2048 px" (D192, PRE-08 *Server checks*): a WebP, GIF, animated PNG, header/type mismatch or truncated header is 422 `image_invalid`; over 1 MB is 422 `image_too_large` without reading the rest of the body; over 2,048 px on a side is refused with 422; all before any DB write.
- [ ] "The bytes are stored after the photo parsers' metadata strip, so a stored image carries no metadata segments or chunks" (PRE-08 *Server checks*): a JPEG with APP1 EXIF/XMP and a PNG with `tEXt`/`eXIf` are stored without them.
- [ ] "In one transaction with the room locked, the server inserts the message (empty body, has image) and its `chat_image` row" (PRE-08 *Post*); a disabled room is 422 `room_disabled`; a caller without a member row (including a D86 super-admin) is 422 `not_allowed`; no 401/403 after a side effect (R7).
- [ ] "A re-send with the same request id by the same author returns the stored message and writes nothing (D168 precedent)"; a missing or malformed `requestId` is 422.
- [ ] "at most 10 image messages per member per 10 minutes (429 `too_many_images`, nothing written) and at most 250 MB of live chat images per org (… 409 `chat_images_full`)"; the text-message rate limit still applies to image posts.
- [ ] "each image POST also deletes, in its own transaction, up to 20 expired image messages of the whole org (not only the room)" (OQ-223): a test with expired image messages in a quiet room shows they are deleted by an image post in another room, and at most 20 per post.
- [ ] GET: "Whoever may read the room's chat list may read its images (every member of the org for an open room, D100; a User gets 404 for a disabled room, ROO-03); another org's room or message is 404 (SYS-01, R6); an unsent or expired message, or a message without an image, is 404."
- [ ] GET headers: the photo route's headers plus `Cache-Control: private, max-age=604800, immutable` and a sha256 ETag; `If-None-Match` with that ETag answers 304 with no body. No token in any URL.
- [ ] "Unsending deletes the message's `chat_image` row in the unsend transaction"; rights unchanged (author or Admin; Manager 422 `not_allowed`, OQ-227); idempotent re-unsend writes nothing.
- [ ] "Room delete (ROO-01) and room disable (ROO-03) delete the messages as today and their images go by cascade in the same transaction."
- [ ] "The message DTO gains `image: {width, height} | null` (null for text and unsent messages)."
- [ ] Image posts write no audit row and no points; bytes and hash never appear in logs, audit, notifications or push (§4, SYS-03); an image message creates no mention notification or push (NTF-01).
- [ ] DB tests cover: R6 cross-org 404 (room and message), expiry (list skips, GET 404, org-wide sweep), unsend, room disable, room delete, re-send replay, cap 409, rate 429. Checks green (R5).

## Technical notes
- Files: `src/lib/validate/chat-image.ts` (+ test), `src/server/chat/chat.ts` / `sql.ts` (or a new `src/server/chat/images.ts`), `src/app/api/rooms/[id]/chat/images/route.ts`, `src/app/api/rooms/[id]/chat/images/[messageId]/route.ts`, DTO type in `src/lib/`, `src/server/chat/*.db.test.ts`, route tests.
- Reuse: `lockRoom` in `src/server/chat/chat.ts`, the existing chat rate limiter, photo parsers in `src/lib/validate/photo.ts` / `png.ts`, the profile-photo GET route (`src/app/api/members/[id]/photo/route.ts`) for headers, the announcements request-id replay (D168).
- Risks / open questions: if streaming the capped raw body needs a change under `src/server/http/**` (High path), the Gate becomes plan-approval; how the image rate limit is counted (DB count by `has_image` and `created_at`, or in-memory) is a plan choice that must hold on the single instance (as the text limit); size L and split (validator + post / serve + unsend) if the plan grows.

## Test plan
- Unit: `chat-image.ts` (PNG/JPEG ok, WebP/GIF/APNG refused, mismatch, truncation, 2,048/2,049 px, 1 MB boundary, metadata stripped); DTO mapping.
- DB: the list in the last acceptance criterion.
- Route: POST status codes and headers; GET 200/304/404 and headers.
- Manual: `curl` a PNG to the POST route with a dev token, GET it back, unsend, GET 404.

## Notes / answers from Ming
Ming, 2026-12-11: "theo architect, giữ mặc định, tạo ticket và mở PR" (D192).

## Handoff

### 2026-12-11 — claude — DONE
- Agent calls: 5, tokens ~481k total (api-platform-engineer×1 default 70k, planner×1 default 125k, implementer×1 default 128k, reviewer×1 default 77k, security-ai-generated-code-auditor×1 default 81k)
- Done: chat image validator, POST/GET image routes, image service with replay/rate/cap/sweeps, DTO image field, unsend deletes image; review attempt 1 PASS, security review no blockers. PR #440.
- In progress / next: Ming confirms A1–A9 and merges PR #440; then SIM-204 (must honour Retry-After for the text after an image).
- Gotchas: test:db ran against a local throwaway Postgres 16 in the container (DATABASE_URL inline).
