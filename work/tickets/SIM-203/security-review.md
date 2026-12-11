# Security review — SIM-203

## Attempt 1

**Verdict: no blockers (🔴 none).** I found nothing to fix in this ticket. There are three 🟢 notes that are worth tracking as follow-ups, and the rest of the list confirms what I checked.

I had only Read, Grep and Glob, so I did not run the checks or tests (R5 green status is not verified by me). Files I read: the two new routes, `src/server/chat/images.ts`, `src/lib/validate/chat-image.ts`, `src/lib/chat/rate.ts`, the `chat.ts` changes, `sql.ts`, `read-bytes.ts`, `photo.ts`, `png.ts`, `pool.ts`, `with-auth.ts` (logging), `visibility.ts`, `etagMatches`, the SIM-202 migration and SIM-202's security-review follow-ups.

### Findings

**Authorization and scoping (R6, R7)**
- 🟢 **POST access matches a text post.** Order is member row `for no key update`, then room `for share`, then 404 / 422 `room_disabled` / 422 `not_allowed` (super-admin or no member row), then `lockRoom` (`/home/user/simap/src/server/chat/images.ts:74-90`). The same order is in `chat.ts:148-165`. Both inserts take `org_id` only from `ctx.scope` via the `select o.org_id from (select $1::uuid …)` pattern (`images.ts:157-159`, `174-177`). That closes the SIM-202 follow-up "org from token for both inserts".
- 🟢 **GET scoping is complete.** It checks:
  - org on every join: `r.org_id = $1`, `m.org_id = r.org_id`, `ci.org_id = m.org_id`
  - same room: `m.room_id = r.id and r.id = $2`
  - not unsent: `m.deleted_at is null`
  - not expired: `windowWhere("$4")`
  - disabled room for a User: `visibleRoomSql("r", tier)`
  - Evidence: `images.ts:217-221`; the parameter numbering lines up (`$1` scope, `$2`–`$4` = `args`, `images.ts:222`). An image-less message misses the inner join, so it is 404.
  - The meta read and the bytes read are two separate queries with the same WHERE (`images.ts:223-238`). An unsend between them gives 404, never stale bytes.
- 🟢 **R7 holds.** Neither handler returns 401/403. Refusals are 404/409/422/429/503 (`/home/user/simap/src/app/api/rooms/[id]/chat/images/route.ts:23-51`, `/home/user/simap/src/app/api/rooms/[id]/chat/images/[messageId]/route.ts:19-30`). DB refusals throw `Abort`, so the transaction rolls back (`chat.ts:58-65`).
- 🟢 **Cross-room requestId replay cannot leak.** The lookup is limited to `author_id = memberId` (the caller's own messages, `images.ts:39-41`). A live hit in another room throws 409 `not_allowed` before any DTO is read (`images.ts:111`). The only DTO read is for the same room (`images.ts:112`). The only thing revealed is "you already used this id elsewhere", which is about the caller's own data. A replay of an unsent message goes through `toDto`, which returns null body and null image when deleted (`chat.ts:95-101`).
- 🟢 **Unsend deletes the image in the same transaction** (`chat.ts:415-420`). The audit meta adds only `hadImage` (`chat.ts:433`), with no bytes, hash or size. Unsend rights are unchanged (`chat.ts:399-400`).

**Parsing untrusted images**
- 🟢 **Bounds and magic bytes are checked.**
  - The size cap is checked before parsing (`/home/user/simap/src/lib/validate/chat-image.ts:35`).
  - The parser is chosen by the declared type: `parsePng` checks the signature, every chunk's bounds and CRC, IHDR first, no `acTL`, and nothing after IEND (`png.ts:34-69`). JPEG requires `FF D8 FF` (`chat-image.ts:24`) and then a strict segment walk with an in-buffer length check, one SOF, and EOI as the last two bytes (`photo.ts:28-70`).
  - So a declared type that does not match the bytes fails. Trailing data is refused, which also blocks MPF secondary images and appended payloads.
  - Dimensions are 1–2048 per side (`chat-image.ts:38-39`).
  - The stripped bytes are parsed again and must keep the same dimensions, which fails closed (`chat-image.ts:40-42`).
  - No pixels are decoded on the server. Peak memory is about 3 MB per request (the chunk list, the joined copy and the stripped copy), and the `Buffer.from` view adds no copy.
- 🟢 **Note (follow-up, A8): JPEG metadata after the first scan survives.**
  - `stripPhotoMetadata` copies everything from the first SOS to the end unchanged (`/home/user/simap/src/lib/validate/photo.ts:136-138`).
  - `parseJpeg` accepts any segment between scans, because the scan loop exits at a marker and then re-enters the segment walk (`photo.ts:53-68`).
  - A file with APP1/COM placed after the first scan would therefore be stored with that metadata. Camera and phone files put Exif before the first scan, so the main privacy risk (a leak the author did not intend) is covered, but the spec's "stored image carries no metadata segments" is not strictly true.
  - Also, APP11 (JUMBF/C2PA, which can hold creator identity) and other APPn segments, plus PNG private ancillary chunks, are kept as documented in A8. They also let someone store up to 1 MB of arbitrary data per image, bounded by the org cap.
  - Fix (separate ticket, because the strip is shared with profile photos): drop APP1/APP13/COM (and consider APP3–APP15) anywhere before EOI, not only before the first SOS; or have the chat validator refuse APPn/COM after the first SOS.

**Response headers on the image GET**
- 🟢 **Headers are correct.**
  - `Content-Type` comes from the stored mime, which the DB check limits to `image/png` / `image/jpeg`.
  - Also set: `Content-Disposition: inline`, `Content-Security-Policy: sandbox`, `X-Content-Type-Options: nosniff`, `Content-Length`, `Cache-Control: private, max-age=604800, immutable`, and a strong `ETag` from the sha256 (`[messageId]/route.ts:11-14`, `34-44`).
  - The 304 carries the ETag, Cache-Control and nosniff (`[messageId]/route.ts:32`).
  - The bearer is in a header only; there is no token in the URL. The bytes are never a navigable URL because a navigation cannot carry the bearer, so a polyglot file cannot run script in the app's origin.
  - A matching `If-None-Match` (including `*`) answers only after the visibility query has hit (`images.ts:229-231`), so a 304 reveals nothing extra.
- 🟢 **Note (accepted by spec):** a 7-day `private, immutable` cache means a viewer's browser keeps the bytes after an unsend. Browser HTTP caches do not key on `Authorization`, so on a shared browser profile a later signed-in user who requests the same URL could get the cached bytes without a server check. The risk is low because the URL needs the room UUID and message id. This should be stated in the PR / to Ming, not fixed here.

**DoS limits**
- 🟢 **The body cap is enforced while streaming.** A declared `content-length` over 1 MB is refused before reading. While streaming, the running total is checked per chunk and the reader is cancelled once it passes the cap (`/home/user/simap/src/server/request/read-bytes.ts:19-35`). A non-numeric content-length falls through to the streaming cap. The route checks the content type through `readBytes` before reading (`read-bytes.ts:16-18`).
- 🟢 **Rate and cap limits are exact.** All run under the room lock plus the org advisory lock (`images.ts:90-96`):
  - text rate (`images.ts:117-129`)
  - image rate, which counts `has_image` so unsent images still count (`images.ts:130-142`, `rate.ts:42-52`)
  - org cap over the last 7 days of `chat_image` sizes, using the stripped length that is actually stored (`images.ts:143-152`)
  - The advisory key `'simap.chat-images:'` is a different keyspace from `'simap.chat:'` (`chat.ts:109`).
- 🟢 **Sweeps are bounded.** The room sweep is limited by `cleanupBatch` (500) with `skip locked` (`chat.ts:125-128`). The org sweep is limited to 20, uses `for update of m skip locked`, and is driven by `chat_image_org_created_idx` (`images.ts:183-194`). The pool's `statement_timeout` of 5 s bounds all of these (`pool.ts:18`).
- 🟢 **Note (follow-up):**
  - The rate limit runs after the up-to-1 MB body has been read and parsed (`route.ts:26-34`). An active member can therefore keep sending bodies that will be refused, at a cost of about 3 MB of memory and one CRC pass each. This is bounded by auth and is normal for this design. A per-member in-memory pre-check or a proxy body limit would be optional hardening.
  - Expired image rows are removed only by image posts (20 each) or by a text or image post in the same room. If an org stops posting, expired bytes stay in the shared Postgres indefinitely. They are unreadable and not counted in the cap, but they still use storage and stay stored past 7 days.

**Logging and secrets (R3)**
- 🟢 **No new logging or secrets.** `images.ts`, the routes and the validator have no `console.*`. `withAuth` and the pool log only `{event, code}` (`with-auth.ts:117`, `pool.ts:28`). The sha256 is computed in SQL from the stored bytes (`images.ts:175`), which closes that SIM-202 follow-up, and it is returned only as the ETag. There is no `after()`, push or notification on POST, and no env names, keys or tokens. The DTO columns never select `ci.bytes` or `ci.sha256` (`/home/user/simap/src/server/chat/sql.ts:5-10`).

### SIM-202 follow-ups
All six SIM-203 items are closed:
- org from token for both inserts
- cross-room replay refused
- org cap enforced
- magic bytes and decoded dimensions checked
- sha256 integrity, computed in SQL
- unsend deletes the image in the same transaction; the DB test is listed in the plan, but I did not run it

The README wording fix stays a SIM-202 doc follow-up, as the plan says.

### Follow-ups (out of scope, R4)
1. Make the JPEG strip cover the whole file, or refuse metadata segments after the first scan in the chat validator. Decide whether to drop APP11 (C2PA) and PNG private chunks (A8 extension). This is shared with profile photos.
2. A scheduled or route-independent sweep, so expired chat images (and messages) in quiet orgs and rooms are deleted after 7 days.
3. Optional: a cheap per-member pre-check before reading the image body.
4. Tell Ming in the PR that the browser cache keeps image bytes for up to 7 days after an unsend (spec-accepted).
