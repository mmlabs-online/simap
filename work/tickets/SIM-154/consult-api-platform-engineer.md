# Consult — api-platform-engineer — SIM-154

Read: ticket, PRE-13 spec, SIM-153 security review, `src/server/music/tracks.ts`, `src/lib/music/types.ts`, the music migration (grep), `src/server/drive/{client,drive,image-flow}.ts`, `src/server/request/read-bytes.ts`, `src/server/http/with-auth.ts`, `src/server/device-types/image.ts` and `src/app/api/device-types/[id]/image/route.ts`.

### Findings
1. **Drive client.** `client.ts` caps every read and write at `DRIVE_MAX_BYTES` = 256 KB. `readCapped` runs inside `once()` whenever `media` is true. `createFile` builds one `Buffer.concat` multipart body and refuses bytes over the cap. `request()` always consumes the response (`res.text()` or capped bytes) before returning, so there is no way to hand back an open stream today. Raising the cap would weaken the image path's safety net, so don't.
2. **Existing precedents.**
   - `readBytes` buffers the whole body. It checks the content type, checks `content-length` first, then caps again while streaming. It is fine for 10 MB, because the upload is capped at 10 MB, but it requires an exact media type and has no way to read the header early.
   - `setDeviceTypeImage` has a pattern worth copying: no lock held across the Drive upload, then a short compare-and-set transaction, and the Drive file is deleted if the DB step loses or fails. It marks an orphan when the commit outcome is unknown.
   - `getDeviceTypeImage` checks the ETag before any Drive call and returns 304. `mapDriveFailure` turns Drive failures into 502 or 503 and never into 401 or 403.
   - `etagMatches` is reusable.
3. **Schema from SIM-153.** `music_tracks` has `etag` (64 hex, a CHECK), `drive_file_id`, `size_bytes`, `duration_ms` and `hidden`. `(org_id, id)` is unique. The playlist FK to `music_tracks` is `on delete restrict`, and a trigger blocks deleting tracks. Hiding must therefore delete playlist entries explicitly in the same transaction. Positions are dense (0..99), so deleting entries leaves gaps. Either renumber the room's remaining rows in the same transaction (the unique `(org_id, room_id, position)` forces a two-step or deferred update), or relax the "dense" assumption. SIM-153 says "rewritten by the app", so renumber.
4. **`MusicTrackRecord`** carries `driveFileId`, `etag` and the licence fields. Nothing projects it to the DTO yet. `trackById` is the only safe org-scoped lookup.
5. **R7.** `withAuth` is the only source of 401, 403 and `org_required`. The tier options are `user` and `admin`. In `with-auth.ts`, a Manager or User on an admin-tier route gets 403 `forbidden` from the wrapper. The ticket's acceptance criterion says "Manager or User gets 422 `not_allowed`", and the spec says the same ("only an Admin changes it (422 `not_allowed`)"). These conflict with the wrapper unless the routes use `tier: "user"` and check the tier inside the handler. That in-handler check is a domain refusal before any side effect, so R7 allows it, and I recommend it. Existing admin routes use `tier: "admin"` (403). The spec wins, so use the in-handler `not_allowed` check, and flag the deviation in the plan. Confirm which behaviour Ming wants (see Open questions).

### Recommendations

**Routes** (all `export const dynamic = "force-dynamic"`, all wrapped in `withAuth`, all org-scoped via `ctx.scope`):

| Route | Tier and role check | Success | Refusals |
|---|---|---|---|
| `GET /api/music/tracks` | `user`; Admin sees hidden tracks too, others only shown ones (`?hidden=1` is Admin-only; for a non-Admin it is ignored, or 422 `not_allowed`) | 200 `{ tracks: MusicTrackDto[], usedBytes, limitBytes }` | none |
| `POST /api/music/tracks` | `user` wrapper, Admin check in the handler | 201 DTO | 422 `not_allowed`, `audio_invalid`, `audio_too_large`, `audio_too_long`, `licence_not_confirmed`, plus the title and artist validator codes; 409 `library_full`; 502 `drive_error`; 503 `unavailable` |
| `PATCH /api/music/tracks/[id]` | as POST | 200 DTO | 404 `not_found` for a non-UUID or another org's id; 422 `not_allowed`, 422 `invalid_title` and the like |
| `PUT /api/music/tracks/[id]/hidden` with `{hidden: boolean}` (or POST `/hide` and `/show`) | as POST | 200 DTO, repeats return 200 | 404, 422 `not_allowed` |
| `GET /api/music/tracks/[id]/audio` | `user` | 200, or 304 | 404 for hidden tracks (see below), 502, 503 |

- Use `PUT .../hidden` with an explicit boolean. That makes the idempotency self-evident and avoids two verbs. The ticket says "hide, show", so either shape is fine as long as it is consistent.
- Do not add DELETE (hide-never-delete).
- Order of checks in every handler: UUID parse (404), then the Admin check (422), then body read and validation, then the pool (503), then DB and Drive.
- Do not return 401 or 403 from handlers or flows. Map Drive failures through `mapDriveFailure` (502 or 503). Reuse it with a new event name like `music_drive`, or a thin wrapper.
- A JSON error shape through `apiError(status, code)` stays as is.
- Audio visibility: should a hidden track's audio be fetchable? A hidden track may still be playing in a source until it moves on, but the hide removes it from every playlist and queue "in the same change". Recommended default: members get 404 for hidden audio and Admins can fetch it (for preview on the Music page). Record it as a plan choice.

**Upload body: raw body, metadata in headers or query, not multipart.**
- Use `Content-Type: audio/mpeg | audio/mp4 | audio/x-m4a`, with a `Content-Length` pre-check (reject the declared size over 10 MB with 422 `audio_too_large` before reading).
- Put title, artist and licence in query parameters or `X-Music-*` headers. Headers must be percent-encoded UTF-8 for non-ASCII titles; query strings are simpler, with `licence=1` and URL-encoded `title` and `artist`.
- Multipart on a 10 MB body means a parser dependency or a hand-written one (`req.formData()` buffers the whole thing and cannot cap while streaming). Raw body matches the `readBytes` precedent and keeps the cap simple.
- Add a sibling to `readBytes`, for example `readCappedStream(req, maxBytes, types)`. It returns `{bytes}` but also reports `too_large` while streaming. Reusing `readBytes` itself as is would be fine too for 10 MB, as long as a content-length over the cap is refused first and the cap is checked per chunk. Its media-type check takes a list already.
- Order, all before any DB or Drive call: licence flag (422 `licence_not_confirmed`; check this first so a no-licence upload doesn't read 10 MB), declared length, streamed cap, sniff, duration, title and artist validation.
- Buffering 10 MB per upload in memory is acceptable (one Admin, rare). A concurrency cap of one upload per org (see the lock below) also bounds memory.
- Chunked bodies with no `content-length` still stop at 10 MB + 1 byte because of the streaming cap.

**Sniffing and duration, no dependencies (pure code in `src/lib/music/`, with unit tests and small synthetic fixtures built in the tests).**
- MP3: accept `ID3` (a 10-byte header with a syncsafe size; skip the tag, then require a valid frame sync after it) or an MPEG audio frame sync (`0xFF` followed by `0xE0` bits) at offset 0. After an ID3 tag, require a valid frame header (layer III, valid bitrate and sample-rate indexes), not just sync bits. Reject a tag size that runs past the body.
- MP3 duration: if the first frame contains `Xing` or `Info` (offset depends on MPEG version and channel mode) with the frames flag, duration = frames × samples per frame / sample rate. Else look for `VBRI` at offset 32 of the first frame. Else scan frames by header-computed length (CBR assumption is wrong for VBR, so walk every frame, bounded by the 10 MB size, which is cheap). Require several consecutive valid frames to avoid false positives. Refuse with 422 `audio_invalid` if no valid frames are found, 422 `audio_invalid` (or a distinct unreadable-duration code; the ticket lists only the four, so use `audio_invalid`) if the duration is 0 or unreadable.
- Do not trust the Xing frame count alone; sanity-check it against the file size (a lying header could claim 5 minutes for a 10-hour file, or the reverse). Compare against the scanned or size-based estimate and refuse a big mismatch.
- MP4: parse top-level boxes with bounds checks (32-bit size, size 1 means a 64-bit `largesize`, size 0 means to the end of file). Require `ftyp` first, with a brand in an allowlist such as `isom`, `iso2`, `mp41`, `mp42`, `M4A `, `dash`. Find `moov`, then `mvhd` (v0: 32-bit timescale and duration; v1: 64-bit). Walk `trak`, then `mdia`, then `hdlr` (`soun`), then `minf/stbl/stsd`, and require an `mp4a` sample entry (AAC; check the `esds` object type 0x40, or accept `mp4a` for the first version). Reject the file if there is no sound track. A video track is allowed and ignored (spec). Duration = `mvhd` duration / timescale; reject a timescale of 0 and absurd values (overflow; use BigInt or number checks).
- Reject fragmented MP4 where `mvhd` duration is 0 (duration unreadable).
- Walk depth and box count caps to stop adversarial recursion.
- ID3 stripping is a plan choice per the spec. Recommend not stripping: the DTO never exposes tags, and rewriting bytes would break the SHA-256 ETag = stored bytes equivalence and add risk.
- `.mp4` or `.m4a` extension and MIME checks are advisory only. The sniff decides the stored `format` (`mp3` or `mp4`), and the Drive MIME type is chosen server-side (`audio/mpeg` or `audio/mp4`), never from the client.

**Title and artist.** `src/lib/validate/music.ts`: NFC, trim, code-point counts (1–100 title, 0–100 artist; an empty artist becomes null), no control characters. Default title is the filename without extension if the header or query supplies a filename; otherwise 422 `invalid_title`. Unit-test with emoji and combining characters, and keep the lengths equal to `MUSIC_LIMITS`.

**ETag and conditional GET.**
- Compute the SHA-256 once at upload over the exact stored bytes (`node:crypto`, hex, 64 chars, matching the CHECK). Store `etag` as the hex. Serve `ETag: "<hex>"` (quoted, strong).
- On GET: look up the row org-scoped (`trackById`), check `etagMatches(If-None-Match, quoted)` and return 304 with the headers, with no Drive call. Mirror the image route's header block: `Cache-Control: private, no-cache`, `X-Content-Type-Options: nosniff`, `Content-Disposition: inline` (no filename), `Content-Security-Policy: sandbox`, and `Content-Type` from the stored format. Add `Vary: Authorization`.
- Since the bytes are immutable (rename and hide don't change them), the ETag never changes for a track id. Renaming does not change the ETag.
- Also verify while streaming? Do not recompute the hash on the way out (it needs full buffering, or a trailer, which HTTP/1.1 clients don't read). Trust the stored hash, and enforce `Content-Length` from `size_bytes`.

**Streaming Drive download.**
- Add a new method to the Drive client, for example `openFile(id): Promise<{ stream: ReadableStream<Uint8Array>; contentType; contentLength }>`. It must not touch `readCapped` or `request()`'s buffering for images. Preferred shape: a separate small request path (`requestStream`) that reuses `getToken`, the 401 refresh retry and the error mapping, but returns the open `Response` on ok, without calling `res.text()`. Extract the status-to-code mapping into a helper rather than copy it, without changing behaviour for the existing path (the image tests in `client.test.ts` must stay green unchanged).
- Retry only before the first byte (for 429 or 5xx on opening). Once headers are returned, never retry. Timeouts: a header timeout via `AbortController`, then an idle timeout while streaming (cancel the stream if no chunk for N seconds), so one stuck Drive response doesn't hold a connection forever.
- Hard cap while streaming: wrap in a `TransformStream` that errors and cancels if bytes exceed `size_bytes` (or 10 MB), and check the upstream `content-length` equals the DB `size_bytes` before returning 200 (otherwise 502). Pass `accept-encoding: identity`.
- Return `new Response(stream, {...})` with `Content-Length = size_bytes`. When the client disconnects, propagate cancel to the upstream body (`req.signal` abort calls `cancel`).
- `redirect: "follow"` on media is what the client does for images. Keep it for the audio path as well, but don't log URLs.
- Expose it on `OrgDrive` as an extra method (`openFile`) rather than changing `getFile`. Keep the "caller must look up the id org-scoped" doc comment.
- Upload to Drive: the multipart body for `createFile` is built in one `Buffer.concat`, and 10 MB passes through memory once. Add `createFile` with a separate `maxBytes` option (default stays `DRIVE_MAX_BYTES` so images are unaffected), or an `uploadOrgAudio` that passes `maxBytes: 10 MB`. The existing 30 s upload timeout is too short for 10 MB on a slow link; pass a larger `timeoutMs` for audio (for example 120 s). Do not retry creates (already the case).
- Drive name: server-chosen `music-<uuid>.mp3`; no user text in Drive names. `appProperties: { app: "simap", orgId }` is already added by `uploadOrgFile`.

**Per-org lock for the 1 GB limit.**
- Use a transaction-scoped advisory lock keyed by org: `pg_advisory_xact_lock(hashtextextended('simap.music:' || org_id::text, 0))`, as chat does. A session-scoped lock is not safe with a pool.
- Do not hold a DB transaction open across the Drive upload (the image flow deliberately avoids it, and a 10 MB upload would pin a pooled connection).
- Recommended sequence: (1) all pure checks (no DB, no Drive); (2) short transaction A with the lock: read `libraryBytesUsed`, refuse with 409 `library_full` when `used + size > 1 GiB` (decide 1 GB = 1024³ or 10⁹; the DB comment says "1 GB fits exactly in a double", so pin the constant in `MUSIC_LIMITS` and document it); (3) upload to Drive; (4) transaction B with the lock: re-read used bytes, refuse if now over (a concurrent upload won), insert the row and the audit row, commit; (5) if B refuses or fails, delete the Drive file (best effort, log an orphan like the image flow). That checks twice but only the second check is authoritative.
- Alternative that closes the race fully: a per-org in-process mutex around steps 2-5 (single instance, §8) so uploads of one org are serialized. It is simple, and the advisory lock in B stays as the cross-instance guard. Serializing also bounds memory (one 10 MB buffer per org at a time). I recommend both: an in-process "one upload per org at a time" gate that returns 409 `upload_in_progress` (or just queues), plus the advisory lock in the transaction. If you want to avoid a new code, queue rather than refuse.
- The limit counts hidden tracks, and that is what `libraryBytesUsed` does (no `hidden` filter). The delete trigger already prevents quota dodging.
- Handle the unique `(org_id, drive_file_id)` violation as impossible/500; don't map it.

**Hide and show.**
- One transaction: `select ... from music_tracks where org_id = $1 and id = $2 for update`; 404 if missing; if `hidden` already equals the target return 200 with the DTO, no write, no audit row; otherwise update `hidden`, and when hiding `delete from jukebox_playlist_entries where org_id = $1 and track_id = $2 returning room_id`, renumber each affected room's remaining positions (two-step: negative or offset, then compact), then `writeAudit`.
- Lock ordering: take the playlist-side locks the same way PRE-14 will (room row, then the track row, or whatever PRE-14 chooses). Document the order in code so the later playlist-edit ticket takes the same order (an add racing a hide must see 422 `track_hidden` or be deleted). The add path in PRE-14 should `select ... for share` the track row and re-check `hidden`. Note this in the plan as a handoff.
- The lounge queue is in memory (PRE-15) and playback state is in memory (PRE-14); neither exists yet. Provide a tiny hook (an `onTrackHidden(orgId, trackId, affectedRoomIds)` callback or event in `src/server/music/`) called after commit, as a no-op until those tickets land, plus a data-free room signal for the affected rooms if the signal bus exists. Do not build the playback state here (R4).
- Audit rows: `music.upload` (meta: trackId, format, sizeBytes, durationMs, licence confirmed), `music.rename` (meta: field names changed, not values, or old and new title; titles are not secrets, but keep meta small), `music.hide` and `music.show` (meta: playlist entries removed count, room count). Entity `music_track`, entity id the track id, actor `ctx.sub`. The licence confirmation (who, when) is stored in the row (`licence_confirmed_by`, `licence_confirmed_at`) and is also in the upload audit. Only a state change writes audit; idempotent repeats write none. `writeAudit` must run inside the same transaction.
- Rename: `PATCH` with `title` and optional `artist` (`artist: null` clears). No-op when equal: return 200, no audit row. Validate with the shared validator.

**DTO only.** Add `toTrackDto(record)` in `src/server/music/tracks.ts` (or a lib helper) that picks exactly the nine `MusicTrackDto` fields. Never `Response.json(record)`. Add a unit test that serializes the response and asserts the absence of `driveFileId`, `etag`, `licenceConfirmedBy`, `licenceConfirmedAt`. Do the same for the list. Should `uploadedBy` stay a raw Identity `sub`? The DTO already exposes it; for display the Music page may need a member name. Keep the DTO as is, and let SIM-155 resolve names from the members list.

**Logs and URLs.** No token, Drive id or track title in logs. Drive failures are logged as codes only (as the existing code does). No query-string tokens. Audio is fetched with `Authorization`, so there is nothing in the URL beyond the track UUID.

**Tests the plan should list.**
- Route handlers for every refusal code (ticket test plan), including: 422 comes before any DB or Drive call (spy on `getPool` and `getDrive`), tier 422 for Manager and User, 404 for another org's track on audio, rename and hide, 304 with no Drive call, repeat hide returns 200 and no second audit row, hiding removes playlist entries, adding a hidden track later (PRE-14's concern, but a DB-level test of the entries being gone belongs here).
- Pure unit tests for the sniffers, the duration parsers (CBR, Xing, VBRI, scan, MP4 v0 and v1, no `mvhd`, truncated boxes, size 0 and size 1 boxes, overflow), and the validators.
- A DB test for the 1 GB limit under two concurrent uploads (the second loses with `library_full`), and for renumbering after a hide.
- A client test for the new stream path: no buffering, cancel propagates, and the image path unchanged.
- `src/app/api/**` must keep passing the guard test that every route export is wrapped by `withAuth` (`WITH_AUTH_MARK`), and `pnpm check:layers`.

### Risks
1. **Spec/AC versus wrapper on the Admin check** (Findings 5): an Admin-tier wrapper would send 403 `forbidden`, contradicting the AC's 422 `not_allowed`. Using a `user` wrapper plus an in-handler check satisfies the AC and R7, but it also means a non-Admin's upload body is never read (check the tier first).
2. **Memory and DoS.** Buffering 10 MB per upload plus Drive multipart construction copies the data (body bytes, then `Buffer.concat`, so about 20 MB). Concurrent Admin uploads across orgs could stack up. The per-org gate, a global small concurrency cap (for example 4), and a streamed hash keep that bounded.
3. **A streamed audio response holds a pooled HTTP connection and a Drive request** for the length of the download. Without idle timeouts and cancel propagation, stuck downloads accumulate. Mid-stream Drive failures cannot change the status, so the client sees a truncated body; the declared `Content-Length` makes this detectable by the browser (the object URL fetch fails). Acceptable, but test it.
4. **Orphans.** A crash between the Drive upload and the DB commit leaves an orphan Drive file (as images do). The org folder is shared with images; log `drive_orphan`-style entries (with the track id, not the Drive id, where possible).
5. **MP3 duration trust.** A malicious file with a forged Xing header can lie about the duration (the playback clock in PRE-14 relies on it). The sanity check against the scan or file size is the mitigation; document the limits. A file under 10 MB at a 32 kbps CBR is about 41 minutes, so the 10-minute duration cap is not implied by the size cap.
6. **Lock order deadlocks** with PRE-14 playlist edits and hide if the two take the rows in different orders. Fix the order now.
7. **Renumbering** after deleting entries collides with the unique `(org_id, room_id, position)` unless done in two steps.
8. **Hash inconsistency risk:** the ETag is a stored value. If Drive returns different bytes (a corrupted or edited file), the client plays them under the old ETag. The `Content-Length` vs `size_bytes` check catches truncation and size changes only.
9. **Trigger blocks erasure** (carried over from SIM-153): note only.
10. **`Content-Length` on 10 MB uploads behind a proxy.** A reverse proxy's body-size limit (nginx default 1 MB) would fail uploads before the app sees them. That is an ops concern for the deploy; flag it to Ming.

### Open questions
1. Admin-only refusal: 422 `not_allowed` via an in-handler check (spec and AC) or 403 `forbidden` from an `admin` wrapper (consistent with the other admin routes)? I recommend the spec's 422.
2. Is 1 GB 10⁹ or 2³⁰ bytes? (Pin one constant.)
3. Should a hidden track's audio be fetchable by an Admin (preview), and 404 for others?
4. A concurrent upload for the same org: queue or refuse with a new 409 code? The spec's code list has no `upload_in_progress`; the default is to queue.
5. Is `audio_invalid` right for "duration unreadable", or does Ming want it separate? The AC lists only the four codes, so `audio_invalid` it is unless told otherwise.
6. Should an upload accept an empty body, `application/octet-stream` or a mismatched `Content-Type` (browsers often send `audio/mpeg` for `.mp3` but `video/mp4` for `.mp4`)? Recommend accepting `audio/mpeg`, `audio/mp4`, `audio/x-m4a`, `video/mp4`, `application/octet-stream`, and deciding on the sniff alone.
7. Should the list return `usedBytes` and `limitBytes` (the Music page needs them)? I recommend yes, in the list response, to avoid another route.
8. What is the production proxy body limit and read timeout for 10 MB uploads?

Key files: `src/server/drive/client.ts`, `src/server/drive/drive.ts`, `src/server/drive/image-flow.ts`, `src/server/request/read-bytes.ts`, `src/server/music/tracks.ts`, `src/lib/music/types.ts`, `src/server/device-types/image.ts`, `src/app/api/device-types/[id]/image/route.ts`, `src/server/http/with-auth.ts`, `src/server/chat/chat.ts` (advisory lock precedent), `db/migrations/20261208170000_music.sql`.
