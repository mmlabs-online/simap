Status: READY

# Plan — SIM-154: Music library API: upload, list, rename, hide and serve audio

> **This plan covers slice 1 only** (upload, list, rename, hide/show and the pure audio checks). The audio GET and the
> streaming Drive path go to a follow-up ticket (slice 2, see `## Split proposal`). AC 4 is therefore not verified
> in this ticket.

## Scope summary
`docs/spec-v1.md` PRE-13 *Org music library (Admin)* (lines 1701-1729):
- "Any member reads the library list (the lounge needs it, PRE-15); only an Admin changes it (422 `not_allowed`).
  Every upload, rename, hide and show is audited (SYS-03) and org-scoped (R6)." "Hidden tracks are listed only on this
  page, under a 'Hidden' filter."
- "**Upload checks** (OQ-152, Ming: MP3 and MP4): MP3 (an ID3v2 tag or an MPEG audio frame header at the start of the
  body) or MP4 (an ISO BMFF `ftyp` box at the start, `.mp4` or `.m4a`, with an AAC audio track; a video track, if
  present, is never shown: only the audio plays), at most 10 MB per file, duration at most 10 minutes [...]. The header
  and size are checked on the server before any DB or Drive call, with the body size capped while it streams. The
  server reads the duration from the file (MP3: Xing/VBRI header or a frame scan; MP4: the `mvhd` box); the client never
  sends it, and a file whose duration cannot be read is refused. Refusals are 422 (`audio_invalid`, `audio_too_large`,
  `audio_too_long`), never 401/403 (R7)."
- "**Title and artist.** Title 1–100 code points after NFC and trimming (default: the file name without its
  extension); artist optional, at most 100; validators in `src/lib/validate/`. ID3 tags are never shown (whether the
  server strips them is a plan choice). No cover art."
- "**Licence** [...] without the confirmation the upload is refused (422 `licence_not_confirmed`). Who confirmed and
  when is stored and audited."
- "**Storage and serving** (as device type and map item images, D61, SIM-036.5): Google Drive, server-chosen file
  name, org-scoped [...]" (serving = slice 2).
- "**Library limit** (OQ-153, Ming): at most 1 GB of audio per org in total, hidden tracks included [...]; an upload
  over it is refused with 409 `library_full`."
- "**Hide, never delete** (OQ-154, Ming): [...] its row and Drive file are kept. A hidden track leaves every jukebox
  playlist (PRE-14) and lounge queue (PRE-15) of the org in the same change, a source playing it moves on to its next
  track, and it cannot be added to a playlist or queue (422 `track_hidden`). An Admin shows it again; it does not return
  to the playlists it left. Hiding a hidden track, or showing a shown one, returns 200 and changes nothing."

`work/decisions.md` D174: "MP3 and MP4 uploads (OQ-152, per-file 10 MB / 10 min stays the open default); 1 GB of audio
per org, hidden tracks included (OQ-153); tracks are hidden, never deleted (OQ-154)". OQ-163 default: "every music read
and write is scoped by the token's `org` [...] auth codes only from the auth wrapper; every domain refusal is 409/422".
OQ-164 default: "library uploads, renames and removals [...] are audited".

SIM-153 security review notes adopted: DTO-only responses (`toTrackDto`), Drive file id only via `trackById`-style
org-scoped lookup, per-org upload lock, delete playlist entries in the same transaction that hides a track.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Admin uploads a valid MP3 or MP4 with licence confirmed; listed with title, artist, server-read duration and size. Manager or User gets 422 `not_allowed`. | `music-routes.test.ts › POST upload: Admin gets 201 DTO with server-read durationMs and sizeBytes`; `› Manager and User get 422 not_allowed before reading the body, getPool or getDrive`; `› GET list returns the uploaded DTO`; `library.db.test.ts › uploadTrack inserts the row with licence_confirmed_by/at and an audit row music.upload`; manual in `pnpm dev` with a real MP3 and M4A |
| 2 | Bad header, over 10 MB, over 10 min, unreadable duration, missing licence → 422 (`audio_invalid`, `audio_too_large`, `audio_too_long`, `licence_not_confirmed`) before any DB or Drive call; over 1 GB per org → 409 `library_full`. | `music-routes.test.ts › each 422 refusal is returned before getPool and uploadTrack are called` (table: bad header, wrong content type, declared length > cap, streamed body > cap with no content-length, too long, zero/unreadable duration, licence missing / `licence=yes`); `audio.test.ts` (sniff and duration cases); `library.db.test.ts › library_full: pre-check refuses with no Drive call` and `› concurrent uploads: the second loses with library_full and its Drive file is deleted` |
| 3 | Hiding removes the track from every jukebox playlist of the org in the same change, keeps the row and Drive file; repeat hide/show returns 200 without change; adding a hidden track later is 422 `track_hidden`. | `library.db.test.ts › hide deletes the track's entries in every room of the org, renumbers positions densely, keeps the row, no Drive call`; `› hide leaves another org's entries alone`; `› repeat hide and repeat show return the DTO with no second audit row`; `› show does not restore entries`; `› lockTrackForPlaylistAdd returns 422 track_hidden for a hidden track and 404 for another org's track`; `music-routes.test.ts › PUT hidden repeats return 200` |
| 4 | Audio GET with ETag, org-only, 404 cross-org, no token/file id in URL or log. | **Not in this slice** (slice 2, see `## Split proposal`). Slice 1 still guarantees "no file id in a log or response": `library.test.ts › toTrackDto drops driveFileId, etag, licenceConfirmedBy, licenceConfirmedAt` and `music-routes.test.ts › list, upload, rename and hide responses never contain driveFileId or etag` |
| 5 | Auth refusals only from the auth wrapper (R7); validators in `src/lib/validate/` with unit tests. | `grep -n "apiError(40[13]" src/app/api/music src/server/music` is empty; `routes-guarded.test.ts` (existing) covers the new routes; `src/lib/validate/music.test.ts`; `pnpm check:layers` |

## Ming verification after merge
- Upload a real MP3 (with ID3v2 tag) and a real `.m4a` from an Admin account against the real Drive folder; confirm the
  files appear in the org's Drive subfolder as `music-<uuid>.mp3` / `.m4a` and the listed duration matches a player.
- Production reverse proxy: confirm the request body limit and read timeout allow a 10 MB upload (nginx default is
  1 MB). If the deploy has a lower limit, uploads fail before the app sees them (consult risk 10).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/music/types.ts` | Add to `MUSIC_LIMITS`: `fileBytes: 10 * 1024 * 1024`, `durationMs: 600_000`, `libraryBytes: 1024 ** 3`; add `MusicLibraryDto = { tracks: MusicTrackDto[]; usedBytes: number; limitBytes: number }`. | Shared limits for validators, server and SIM-155 UI | No |
| `src/lib/music/audio.ts` (new) | Pure `inspectAudio(bytes): { ok: true; format: MusicFormat; durationMs: number } \| { ok: false; code: "audio_invalid" }` (MP3 + MP4 sniff and duration). The 10-minute check stays in the route/validator so the code is explicit. | Header sniff and server-read duration (PRE-13) | No |
| `src/lib/music/audio.test.ts` (new) | Unit tests with synthetic byte fixtures built in the test (helpers that emit frames/boxes). | R5, Domain focus | No |
| `src/lib/validate/music.ts` (new) | `validateUploadQuery(params)`, `validateTrackPatch(body)`, `validateHiddenBody(body)`, `UPLOAD_CONTENT_TYPES`. Reuses `text()` from `./map-item` (NFC, whitespace collapse, trim, no Cc/Cf, code-point max). | AC 5, title/artist rules | No |
| `src/lib/validate/music.test.ts` (new) | Validator unit tests. | AC 5 | No |
| `src/lib/api/error.ts` | Add `audio_invalid`, `audio_too_large`, `audio_too_long`, `library_full`, `track_hidden` (`licence_not_confirmed`, `not_allowed`, `invalid_option`, `drive_error`, `unavailable` already exist, lines 6-115). | One error registry | No |
| `src/ui/copy/api.ts` | One English message per new code (the map `satisfies Record<ApiErrorCode, string>`, line 126, and `auth.test.ts:77` require it). | Compile + existing test; D36 | No |
| `src/server/drive/client.ts` | `createFile` accepts optional `maxBytes` (clamped to new `DRIVE_LARGE_MAX_BYTES = 10 * 1024 * 1024`) and `timeoutMs`; defaults unchanged (`DRIVE_MAX_BYTES`, `t.upload`). Line 352 is the cap, line 374 the timeout. Nothing else changes. | 10 MB audio upload without raising the image cap (consult finding 1) | No |
| `src/server/drive/client.test.ts` | Add: default cap still refuses 256 KB + 1; `maxBytes` allows up to 10 MiB; `maxBytes` above `DRIVE_LARGE_MAX_BYTES` is clamped; `timeoutMs` passed through. | R5; image path unchanged | No |
| `src/server/drive/drive.ts` | `OrgDrive.uploadOrgFile` `f` gains optional `maxBytes` and `timeoutMs`, passed to `createFile` (lines 13-16, 29-34). | Audio upload path | No |
| `src/server/drive/drive.test.ts` | One test: options are forwarded, including on the folder-forget retry. | R5 | No |
| `src/server/music/tracks.ts` | Add `toTrackDto(record): MusicTrackDto` (exactly the nine DTO fields). | SIM-153 security note | No |
| `src/server/music/tracks.test.ts` | `toTrackDto` test: serialized output has no `driveFileId`, `etag`, `licenceConfirmedBy`, `licenceConfirmedAt`. | Security note | No |
| `src/server/music/library.ts` (new) | `listTracks`, `uploadTrack`, `renameTrack`, `setTrackHidden`, `lockTrackForPlaylistAdd`, `musicDriveFailure`. | Service layer (R1: only api imports it) | No |
| `src/server/music/library.test.ts` (new) | Unit tests with fake db/drive for the upload flow branches (pre-check refusal → no Drive; Drive failure mapping; tx refusal → Drive delete; tx throw after insert → orphan log, no delete). | R5 | No |
| `src/server/music/library.db.test.ts` (new) | DB integration tests (`pnpm test:db`). | Concurrency, hide, R6 | No |
| `src/app/api/music/tracks/route.ts` (new) | `GET` list (tier `user`), `POST` upload (tier `user` + in-handler Admin check). | API | No |
| `src/app/api/music/tracks/[id]/route.ts` (new) | `PATCH` rename. | API | No |
| `src/app/api/music/tracks/[id]/hidden/route.ts` (new) | `PUT` hide/show. | API | No |
| `src/app/api/music/music-routes.test.ts` (new) | Route tests for every refusal code and order of checks. | Ticket test plan | No |

**No High path is touched.** `src/server/drive/**`, `src/server/music/**`, `src/app/api/music/**`, `src/lib/**` and
`src/ui/copy/api.ts` match none of the High patterns in `.claude/loop.config.md`; `src/server/drive/config.ts`
(`**/config.*`) and `src/server/http/**` are deliberately not edited. Gate stays `none`.

## Data model / migration
None. Uses SIM-153's `music_tracks` and `jukebox_playlist_entries`
(`db/migrations/20261208170000_music.sql:15-77`). Relevant facts: `etag` must match `^[0-9a-f]{64}$` (line 41);
`(org_id, room_id, position)` is unique **deferrable initially immediate** (lines 68-69) and positions are
`between 0 and 99` (line 70), so renumbering must be a single UPDATE (checked at statement end) and can never use
negative or offset positions (the consult's "negative then compact" two-step would violate the CHECK; rejected).
The delete trigger (lines 47-55) forbids deleting tracks; this ticket never deletes.

## API contract
All routes: `export const dynamic = "force-dynamic"`, wrapped in `withAuth`, org-scoped via `ctx.scope`, JSON errors via
`apiError`, `Cache-Control: no-store` on JSON responses (as `src/app/api/device-types/[id]/image/route.ts:16`).
`isAdmin = ctx.tier === "admin"` (the D86 super-admin grant already arrives as tier `admin` from the wrapper).

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/music/tracks` | — | 200 `MusicLibraryDto`: `tracks` ordered `uploaded_at desc, id`; Admin gets shown + hidden, others shown only; `usedBytes` (hidden included), `limitBytes` | 503 `unavailable` | wrapper tier `user` |
| POST | `/api/music/tracks?title=…&artist=…&licence=confirmed` | Raw body, `Content-Type` one of `audio/mpeg`, `audio/mp3`, `audio/mp4`, `audio/x-m4a`, `audio/m4a`, `video/mp4`, `application/octet-stream` | 201 `MusicTrackDto` | 422 `not_allowed`; 400 `invalid_request` (unknown/repeated query key, missing `title`); 422 `invalid_option` (bad title/artist value); 422 `licence_not_confirmed`; 422 `audio_invalid` (content type not listed, empty body, read error, sniff/duration failure); 422 `audio_too_large`; 422 `audio_too_long`; 409 `library_full`; 502 `drive_error`; 503 `unavailable` | wrapper tier `user`, Admin in handler |
| PATCH | `/api/music/tracks/[id]` | JSON `{ title?: string, artist?: string \| null }`, non-empty, no other keys | 200 `MusicTrackDto` (unchanged values: 200, no write, no audit) | 404 `not_found` (non-UUID, unknown, other org); 422 `not_allowed`; 400 `invalid_request` (bad JSON/shape); 422 `invalid_option` (bad value); 503 | wrapper tier `user`, Admin in handler |
| PUT | `/api/music/tracks/[id]/hidden` | JSON `{ hidden: boolean }` | 200 `MusicTrackDto` (repeat: 200, no write, no audit) | 404; 422 `not_allowed`; 400 `invalid_request`; 503 | wrapper tier `user`, Admin in handler |

Order of checks in every mutating handler (nothing before the wrapper returns 401/403):
1. `[id]` routes: `isCanonicalUuid(id)` else 404 `not_found`.
2. `if (ctx.tier !== "admin") return apiError(422, "not_allowed")` (body never read).
3. Query / JSON validation (400 / 422 as above; licence checked last in the query, as `wardrobe-upload.ts:43`).
4. POST only: `readBytes(req, MUSIC_LIMITS.fileBytes, UPLOAD_CONTENT_TYPES)` (`src/server/request/read-bytes.ts`,
   reused unchanged: declared `content-length` over the cap is refused unread, then capped per chunk) → `too_large` →
   `audio_too_large`, `type` / `empty` / `read` → `audio_invalid`; then `inspectAudio(bytes)` → `audio_invalid`; then
   `durationMs > MUSIC_LIMITS.durationMs` → `audio_too_long`.
5. `getPool()` null → 503 `unavailable`.
6. Service call; `r.ok ? Response.json(...) : apiError(r.status, r.code)`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/music/audio.test.ts › MP3: bare frame sync at offset 0, CBR, duration from frame scan` | sniff, scan |
| `› MP3: ID3v2 tag skipped by its syncsafe size (incl. footer flag), frames after it accepted` | ID3 |
| `› MP3: ID3v2 size running past the body → audio_invalid` | bounds |
| `› MP3: VBR frames with varying bitrates sum per-frame samples` | VBR scan |
| `› MP3: a forged Xing/Info frame count is ignored; the Xing frame itself is not counted` | duration trust (consult risk 5) |
| `› MP3: MPEG-2 and MPEG-2.5 layer III (576 samples per frame)` | versions |
| `› MP3: layer I/II, free-format bitrate (index 0), bitrate index 15, sample-rate index 3 → audio_invalid` | strict header |
| `› MP3: fewer than 3 consecutive valid frames → audio_invalid; trailing ID3v1 "TAG"/junk after frames is ignored` | false positives |
| `› MP4: ftyp + moov/mvhd v0 with a soun trak and mp4a/esds 0x40 → mp4, duration = duration/timescale` | MP4 happy |
| `› MP4: mvhd v1 (64-bit duration) read correctly; duration beyond Number.MAX_SAFE_INTEGER ms → audio_invalid` | v1, overflow |
| `› MP4: video trak + audio trak accepted; video-only, or mp4a without esds, or esds OTI not AAC → audio_invalid` | AAC track |
| `› MP4: no ftyp first, missing moov, missing mvhd, timescale 0, duration 0 (fragmented) → audio_invalid` | unreadable duration |
| `› MP4: box size 1 (largesize), size 0 (to end), size < 8, size past end, depth > 8, > 10 000 boxes → handled/invalid without throwing` | bounds, adversarial |
| `› random bytes, empty input, 3-byte input → audio_invalid, never throws` | robustness |
| `src/lib/validate/music.test.ts › upload query: title NFC + trim + whitespace collapse; Vietnamese diacritics (decomposed input) count as composed code points; 100 ok, 101 → invalid_option` | title, Domain focus |
| `› upload query: emoji counted by code point; control chars → invalid_option; empty artist or absent → null; artist 101 → invalid_option` | artist |
| `› upload query: unknown key, repeated key, missing title → 400 invalid_request; licence absent / "yes" / "" → 422 licence_not_confirmed (checked last)` | query rules |
| `› patch body: {} / extra key / non-object → invalid_request; artist null clears; title null → invalid_option` | patch |
| `› hidden body: only {hidden: boolean}` | hidden |
| `src/server/music/tracks.test.ts › toTrackDto returns exactly the nine DTO keys` | DTO-only |
| `src/server/music/library.test.ts › uploadTrack: pre-check over the limit returns 409 library_full with no Drive call` | AC 2 |
| `› uploadTrack: uploads to Drive with name music-<uuid>.mp3/.m4a, MIME audio/mpeg / audio/mp4, maxBytes 10 MiB, timeoutMs 120 000; etag = sha256 hex of the bytes` | storage |
| `› uploadTrack: Drive failure maps to 502 drive_error / 503 unavailable (never images_unavailable, never 401/403)` | R7 |
| `› uploadTrack: tx refuses (over limit at re-check) → Drive file deleted, 409 library_full` | race |
| `› uploadTrack: tx throws before insert → Drive file deleted, rethrow; throws after insert → orphan log with trackId only, no delete` | orphan handling |
| `src/server/music/library.db.test.ts › uploadTrack inserts row with licence_confirmed_by = sub and an audit row music.upload` | AC 1, licence audit |
| `› usedBytes counts hidden tracks; upload exactly reaching 1 GiB ok, one byte more → library_full` | OQ-153 |
| `› two concurrent uploadTrack calls that each fit alone but not together: exactly one 201, one library_full` | per-org lock |
| `› listTracks: Admin sees hidden, member does not; another org's tracks never listed` | R6, list |
| `› renameTrack: changes title/artist, audit music.rename with field names only; equal values → no audit; other org → 404` | rename |
| `› setTrackHidden(true): deletes entries for the track in every room of the org, renumbers remaining positions 0..n-1 per room, row and drive_file_id kept, audit music.hide with {entriesRemoved, rooms}` | AC 3 |
| `› setTrackHidden: another org's playlist entries for its own track untouched; other org id → 404` | R6 |
| `› repeat hide / repeat show → 200 DTO, no second audit row; show does not restore entries` | idempotency |
| `› lockTrackForPlaylistAdd: hidden → 422 track_hidden; other org or unknown → 404; shown → ok` | AC 3 "added later" |
| `src/app/api/music/music-routes.test.ts › Manager and User get 422 not_allowed on POST, PATCH, PUT hidden before reading the body, getPool or the service` | AC 1, R7 |
| `› POST refusals table (licence, content type, declared length, streamed length without content-length, sniff, too long) return 422 before getPool and uploadTrack` | AC 2 |
| `› POST Admin happy path 201 with DTO; response has no driveFileId/etag` | AC 1, DTO |
| `› GET list passes isAdmin and returns {tracks, usedBytes, limitBytes}` | list |
| `› PATCH and PUT: non-UUID id → 404 before the Admin check; 400/422 validator codes; repeat PUT 200` | order |
| `› getPool null → 503 unavailable` | availability |
| `src/server/drive/client.test.ts › createFile default cap unchanged; maxBytes and timeoutMs honoured; clamp at DRIVE_LARGE_MAX_BYTES` | image path safe |
| `src/server/drive/drive.test.ts › uploadOrgFile forwards maxBytes/timeoutMs on first try and on retry` | plumbing |

## Approach
1. **Limits and codes.** Extend `MUSIC_LIMITS` (`src/lib/music/types.ts:8`) and `MusicLibraryDto`; add the five codes to
   `src/lib/api/error.ts` and their copy to `src/ui/copy/api.ts`. `sql-sync.test.ts` stays green (it only checks
   title/artist/playlist values).
2. **`src/lib/music/audio.ts`** (pure, no dependency, never throws; wrap the whole parse in try/catch returning
   `audio_invalid`):
   - Dispatch: bytes 4-7 = `ftyp` → MP4; `ID3` or a frame sync at 0 → MP3; else `audio_invalid`.
   - MP3: skip ID3v2 (10-byte header, syncsafe size, +10 if footer flag; refuse if past end). Parse layer III frame
     headers (version 1/2/2.5, bitrate index 1-14, sample-rate index 0-2, padding); frame length
     `floor(144000·br/sr)+pad` (MPEG-1) or `floor(72000·br/sr)+pad` (MPEG-2/2.5). Walk frames requiring the same
     version and sample rate; stop at the first byte that is not a valid frame (trailing ID3v1/APE/junk ignored).
     Require ≥ 3 consecutive valid frames. If the first frame holds `Xing`/`Info`/`VBRI`, skip it in the sum.
     Duration = Σ samples / sample rate, rounded to ms. **Decision:** the frame scan is authoritative and Xing/VBRI
     counts are never trusted (the spec allows "a frame scan"; a 10 MB scan is cheap; this removes the forged-header
     risk instead of cross-checking it).
   - MP4: bounded top-level and nested box walk (size 1 → 64-bit largesize via BigInt with bounds check, size 0 → to
     end, size < 8 or past the parent → invalid; depth ≤ 8, ≤ 10 000 boxes). Require `ftyp` first (no brand
     allowlist; the AAC track check is the real gate). `moov/mvhd` v0/v1 → timescale (> 0) and duration (> 0,
     ms ≤ `Number.MAX_SAFE_INTEGER`). Some `moov/trak/mdia/hdlr` handler `soun` whose
     `minf/stbl/stsd` has an `mp4a` entry with an `esds` whose DecoderConfig objectTypeIndication is 0x40 or
     0x66-0x68 (AAC). Video tracks ignored.
   - ID3 tags are **not stripped** (plan choice allowed by spec): the stored bytes equal the uploaded bytes and the
     ETag; the DTO never exposes tags.
3. **`src/lib/validate/music.ts`**: query keys `title`, `artist`, `licence` (each at most once, else 400); title via
   `text(v, MUSIC_LIMITS.title)` from `src/lib/validate/map-item.ts:25`; artist absent/empty → null, else
   `text(v, MUSIC_LIMITS.artist)`; licence must equal `confirmed` (same wording as wardrobe). Same field rules for the
   PATCH body; `{hidden}` strict boolean.
4. **Drive** (`client.ts:341-380`, `drive.ts:13-45`): optional `maxBytes`/`timeoutMs` only; `getFile`, `readCapped`,
   `request()` and every default untouched (image tests in `client.test.ts` must pass unchanged).
5. **`src/server/music/library.ts`** (`import "server-only"`; queries through `orgQuery`):
   - `musicDriveFailure(err, op)`: `mapDriveFailure(err, op, "music_drive")` from `src/server/drive/image-flow.ts:33`,
     with 503 `images_unavailable` rewritten to 503 `unavailable`.
   - `listTracks(db, scope, { includeHidden })`: one query `... where org_id = $1 and ($2 or not hidden) order by
     uploaded_at desc, id`, mapped by `toTrackRecord` then `toTrackDto`; plus `libraryBytesUsed`.
   - `uploadTrack(db, drive, scope, sub, { bytes, format, durationMs, title, artist })`:
     (a) `libraryBytesUsed + size > MUSIC_LIMITS.libraryBytes` → 409 `library_full` (no Drive call);
     (b) `id = randomUUID()`, `etag = sha256 hex`; `useDrive(drive).uploadOrgFile(scope.orgId, { name:
     \`music-${id}.${format === "mp3" ? "mp3" : "m4a"}\`, mimeType: audio/mpeg | audio/mp4, bytes, maxBytes:
     MUSIC_LIMITS.fileBytes, timeoutMs: 120_000 })`; failures → `musicDriveFailure`; no retry;
     (c) `withTx`: advisory lock via the `src/server/devices/import.ts:143-144` pattern with key
     `'simap.music:' || o.org_id::text`; re-read used bytes; over → return null; else `insert ... returning`
     (licence_confirmed_by = uploaded_by = sub, licence_confirmed_at = now()), `writeAudit` action `music.upload`,
     entity `music_track`, meta `{ format, sizeBytes, durationMs, licenceConfirmed: true }`;
     (d) null → delete the Drive file (best effort) and 409 `library_full`; throw after insert → log
     `{ event: "music_drive_orphan", trackId }` (never the Drive id) and rethrow; throw before insert → delete, rethrow.
     No DB transaction is held across the Drive upload (as `src/server/device-types/image.ts:56-124`).
   - `renameTrack`: `withTx`, `select ... for update` org-scoped; 404 if missing; compute changed fields; none → DTO,
     no audit; else update + `updated_at = now()` + audit `music.rename` meta `{ fields: [...] }`.
   - `setTrackHidden(db, scope, sub, id, hidden)`: `withTx`; `select ... for update` (explicit, because a plain UPDATE
     of `hidden` takes only FOR NO KEY UPDATE, which does not block the FK's KEY SHARE of a concurrent playlist
     insert); same value → DTO, no audit. Hide: update `hidden = true`; `delete from jukebox_playlist_entries where
     org_id = $1 and track_id = $2 returning room_id`; renumber the affected rooms in **one** statement
     (`update ... set position = n.rn - 1 from (select room_id, track_id, row_number() over (partition by room_id order
     by position) rn ... where org_id = $1 and room_id = any($3)) n where ... and position <> n.rn - 1`; valid because
     the position key is deferrable and checked at statement end); audit `music.hide` meta `{ entriesRemoved, rooms }`.
     Show: update `hidden = false`, audit `music.show`; entries are not restored.
   - `lockTrackForPlaylistAdd(c, scope, id)`: `select hidden from music_tracks where org_id = $1 and id = $2 for
     share` → 404 `not_found` / 422 `track_hidden` / ok. **Lock order (documented in a code comment for SIM-157 and
     SIM-160):** any transaction touching both tables locks the `music_tracks` row before any
     `jukebox_playlist_entries` row.
6. **Routes** as in `## API contract`, modelled on `src/app/api/device-types/[id]/image/route.ts` and the wardrobe
   query-upload routes. Every response body goes through `toTrackDto` / `MusicLibraryDto`; never `Response.json(record)`.
7. Run Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db`
   locally with `compose.dev.yml` Postgres if available (CI runs it).

Rules: **R1** routes import `@/server/music/library`, lib only imports lib; `ui/copy` imports only lib. **R3** no new
env; logs carry codes and track ids only, never Drive ids, titles or tokens. **R4** no audio GET, no playback hook, no
UI. **R5** tests above. **R6** every query via `orgQuery` (`org_id = $1` from `ctx.scope`), tier from the wrapper's
`ctx.tier` (from `org_roles`), never `members.tier`. **R7** handlers emit only 400/404/409/422/502/503; the Admin
check is a domain refusal before any side effect. **R2** no schema change.

## Specialist input used
`consult-api-platform-engineer.md`:
- Adopted: in-handler 422 `not_allowed` on a `user`-tier wrapper (finding 5; matches spec PRE-13 and the existing
  precedent `src/app/api/devices/bulk/assign/route.ts:16`); raw body + query metadata (matches the wardrobe precedent);
  reuse `readBytes` as is; `PUT .../hidden` with a boolean; no DELETE; DTO projection; two-phase limit check with the
  authoritative re-check under a transaction-scoped advisory lock; no tx across the Drive upload; Drive delete on
  refusal and orphan logging; server-chosen Drive name and MIME; separate `maxBytes`/`timeoutMs` for createFile;
  no ID3 stripping; MP4 box bounds and depth caps; audit actions and "only state changes audit"; lock-order handoff.
- Adapted: renumbering as one UPDATE using the deferrable key (the consult's negative-offset two-step would violate
  `position between 0 and 99`); MP3 duration from the frame scan only rather than Xing with a sanity check (simpler,
  removes the forged-header risk); `invalid_option` / `invalid_request` instead of a new `invalid_title` code (existing
  codes, wardrobe precedent); `musicDriveFailure` maps 503 to `unavailable`.
- Rejected: MP4 brand allowlist (could refuse valid files; the AAC track check is the gate); in-process per-org upload
  gate / `upload_in_progress` (the advisory-lock re-check already guarantees the limit; memory is bounded by Admin-only,
  10 MB uploads); server-side default title from a `filename` parameter (the spec default is applied by the SIM-155 UI,
  which knows the file name); `onTrackHidden` no-op hook (no consumer yet, R4; SIM-157 computes source state on read
  and can skip hidden tracks).
- Moved to slice 2: `openFile` streaming path, idle/header timeouts, cancel propagation, `Content-Length` vs
  `size_bytes` check, audio route headers, hidden-audio visibility.

## Assumptions
Answers to the consult's open questions, recorded for Ming (non-blocking; each is easy to change later):
1. **Admin refusal (OQ1):** 422 `not_allowed` from the handler, as the spec and AC say, not 403 from an `admin`
   wrapper. This deviates from most other admin routes (which return 403) but has precedent (`devices/bulk/*`).
2. **1 GB (OQ2):** `1024³` = 1 073 741 824 bytes. **10 MB:** `10 × 1024²` = 10 485 760 bytes. Pinned in `MUSIC_LIMITS`.
3. **Hidden audio (OQ3):** decided in slice 2; proposed default there: Admin can fetch (preview), others get 404.
4. **Concurrent uploads (OQ4):** neither queue nor refuse; both proceed and the re-check under the advisory lock lets
   only the ones that fit commit (the loser gets 409 `library_full` and its Drive file is deleted). No new code.
5. **Unreadable duration (OQ5):** 422 `audio_invalid` (the AC lists only four codes).
6. **Content types (OQ6):** accept `audio/mpeg`, `audio/mp3`, `audio/mp4`, `audio/x-m4a`, `audio/m4a`, `video/mp4`,
   `application/octet-stream`; the sniff alone decides the format; any other type → 422 `audio_invalid`.
7. **Used/limit in the list (OQ7):** yes, `usedBytes` and `limitBytes` in the GET response for every member (not
   sensitive; avoids another route).
8. **Proxy body limit (OQ8):** listed under `## Ming verification after merge`.
9. **OQ-152 per-file limits** are still "open default" in the spec and marked "Blocks: the library API ticket"; this
   plan builds the default (10 MB / 10 min) as D174 and the ticket say, so it is treated as non-blocking. Changing it
   later is a constant edit.
10. Title/artist reuse `text()`, which rejects all `\p{Cf}` characters, so emoji ZWJ sequences (e.g. family emoji) are
    refused with `invalid_option`, as for device type and map item names. Single-code-point emoji and Vietnamese
    diacritics are fine.
11. The list is not paginated: the 1 GB cap and Admin-only uploads keep it to a few hundred rows in practice;
    pagination is a follow-up if needed.
12. `uploaded_by` and `licence_confirmed_by` are `uuid` columns; `ctx.sub` is the Identity UUID subject, as in other
    tables that store a sub.
13. Hotspots: no open ticket (`IN_PROGRESS`, `REVIEW`, `DONE`) edits these files (SIM-150 and SIM-152 are DONE and do
    not touch them). `src/lib/api/error.ts` and `src/ui/copy/api.ts` are shared registries; expect a trivial rebase if
    another ticket adds codes. SIM-157 (BACKLOG) will extend `src/server/music/library.ts` and must call
    `lockTrackForPlaylistAdd` and follow the lock order above; SIM-157 and SIM-158 also depend on slice 2 (audio GET).

## Blocking questions
None.

## Split proposal
Estimated size for the full ticket is about 1 600 changed lines (about 750 product code, the rest tests): above one
implement/review cycle. Split:
- **Slice 1 — this plan (SIM-154):** pure audio inspection, validators, Drive `createFile` size/timeout options, upload,
  list, rename, hide/show, `lockTrackForPlaylistAdd`, error codes. ACs 1, 2, 3, 5. Roughly 650 product + 700 test lines;
  it stays one ticket because the parsers have no observable behaviour without the upload route that the reviewer
  verifies end to end.
- **Slice 2 — new ticket (next free number, SIM-162): "Music audio GET: streaming Drive path with ETag".** AC 4 of
  this ticket. Files: `src/server/drive/client.ts` (new `openFile(id, { expectedBytes })` via a stream mode of
  `once()`/`request()` that returns the open `Response` on ok; retries only before the first byte;
  `accept-encoding: identity`; upstream `content-length` must equal `size_bytes`; a counting `TransformStream` errors on
  overflow or short body; idle timeout per chunk; cancel propagates), `src/server/drive/drive.ts` (`OrgDrive.openFile`),
  `src/server/music/library.ts` (`getTrackAudio`: `trackById`, hidden → 404 for non-Admins, `etagMatches` → 304 with
  no Drive call), `src/app/api/music/tracks/[id]/audio/route.ts` (tier `user`; headers `ETag: "<hex>"`,
  `Cache-Control: private, no-cache`, `Vary: Authorization`, `X-Content-Type-Options: nosniff`,
  `Content-Disposition: inline`, `Content-Security-Policy: sandbox`, `Content-Type` from format, `Content-Length` =
  `size_bytes`), plus client and route tests (no buffering, cancel, image path unchanged, 404 cross-org, 304). Depends
  on SIM-154; SIM-157/SIM-158 should depend on it. The orchestrator should add it to the board after SIM-154.
