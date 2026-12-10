Status: READY

> Re-planned 2026-12-10 with Ming's answers (batch 2026-12-10-1): plan and merge approved, all defaults accepted,
> except Q2/Q6 (old numbering) which Ming changed: SIM-183's migration adds `music_tracks.source`, this ticket writes
> `source = 'lounge'` for member uploads, exposes `source` on the track DTO, and counts `member_quota` over lounge
> uploads only. See *Blocking questions* for the recorded answers.

# Plan — SIM-185: Lounge member MP3 upload API

## Scope summary
- `docs/spec-v1.md` PRE-15 *Member upload* (lines 1947-1958): "any member of every tier with an active check-in in
  the lounge room uploads an MP3 file from the queue panel. MP3 only (an MP4 is 422 `audio_invalid`), the PRE-13
  per-file limits (15 MB, 10 minutes, OQ-179), title and artist rules and licence confirmation (OQ-178). The upload
  adds the track to the org library (uploaded by the member, with the time) and puts it at the end of the queue as the
  member's item, in one request (OQ-180). Every check runs before any DB or Drive call, in this order: the add refusals
  above (`not_checked_in`, `not_checked_in_here`, `not_allowed` for the D86 super-admin, `not_a_lounge`, `queue_limit`,
  `queue_full`), then `licence_not_confirmed`, the `audio_*` checks, 409 `library_full`, and the member quota: at most
  100 MB of the member's own tracks in the org, hidden included, deleted not (409 `member_quota`, OQ-179). If the DB
  write fails after the Drive write, the Drive file is removed. A network retry may create a second track (an
  idempotency key is a plan choice); a 401/403 re-send cannot, since auth refusals come before any side effect (R7).
  The library row, not the queue, is audited (SYS-03)."
- PRE-15 *Add* (lines 1940-1946): the refusal codes and statuses, and the limits "at most 10 pending items per member
  (409 `queue_limit`), 50 in the queue (409 `queue_full`)".
- PRE-13 *Upload checks* (1826-1831), *Title and artist* (1832-1834), *Licence* (1835-1837: "Who confirmed and when
  is stored on the track and audited"), *Library limit* (1842-1843: "Admin and member uploads and hidden tracks
  included ..., deleted tracks not").
- OQ-179 (3046-3049): "at most 100 MB of own tracks per member inside the org's 1 GB, hidden included, deleted not
  (409 `member_quota`); Admin uploads have no per-person quota."
- OQ-181 (SIM-186: "member uploads are marked and can be filtered"): served by the stored `source` column that
  SIM-183 adds and this ticket sets and exposes (Ming, 2026-12-10, batch 2026-12-10-1).
- OQ-185 (3075-3079): "every upload and delete is scoped by the token's `org`; auth codes only from the auth wrapper,
  before any Drive or DB call; every check in PRE-15 *Member upload* runs before the Drive write; domain refusals are
  409 ... or 422 ...; New codes join the OQ-163 list: `member_quota`."
- PRE-15 *Queue storage* (1972-1973): "No audit row, never in exports, search, the Dashboard or logs (no member id plus
  track pair in logs)."
- D177 (`work/decisions.md` line 184). CLAUDE.md R1, R6, R7.
- Ming's answers 2026-12-10 (batch 2026-12-10-1), quoted from the orchestrator: "SIM-183's migration adds
  `music_tracks.source text not null default 'admin' check (source in ('admin','lounge'))`. This ticket inserts
  `source = 'lounge'` for member uploads (Admin route keeps the default 'admin'), exposes `source: "admin" | "lounge"`
  on the track DTO(s) the library list returns (SIM-186 reads it), and computes `member_quota` over live tracks with
  `uploaded_by = sub and source = 'lounge'` (Admin-route uploads never count)."
- The spec says "before any DB or Drive call", but the check-in checks need DB reads. The ticket's own wording is
  "all before any Drive or DB write" (Scope, AC 2), and this plan follows it: every listed refusal returns before the
  first Drive call and the first DB write. Only reads (check-in, room, quota sums) come before.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A checked-in member uploads an MP3; it is in the library with uploader and time, and last in the queue as their item. | `lounge-upload.db.test.ts` › "a User uploads: track row has uploaded_by = licence_confirmed_by = sub, uploaded_at and source = 'lounge'; listTracks shows it with uploadedByName and source 'lounge'; the queue's last item is the track with the member's id; one music signal". `upload-route.test.ts` › "201 returns { track, state } with no-store". Manual: `pnpm dev`, User account checked in to a lounge, upload an MP3 with `curl` (see Approach step 10). |
| 2 | Every listed refusal (12 codes) writes nothing to Drive or the DB. | `upload-route.test.ts` › "refusals" table: one case per code. Each case asserts the status and code, and that `uploadToLounge` (the only path to Drive and DB writes) was not called. The reservation is also released. `library.test.ts` › "uploadMemberTrack: library_full / member_quota pre-check, no Drive call". `lounge-upload.db.test.ts` › "preflight refusals" (real DB): `not_checked_in`, `not_checked_in_here`, `not_allowed` (super-admin and no member row), `not_a_lounge`, `queue_limit`, `queue_full`, with the `music_tracks` and `audit_log` counts unchanged. `upload-route.test.ts` › "order" cases (see Tests). |
| 3 | The upload is audited with the member and the licence confirmation. | `library.test.ts` › "uploadMemberTrack writes music.upload with actor = member sub and meta { source: 'lounge', licenceConfirmed: true, ... }". `lounge-upload.db.test.ts` happy path reads the `audit_log` row: actor sub, action `music.upload`, entity id = track id. |
| 4 | A failed DB write after the Drive upload removes the Drive file. | `library.test.ts` › "member upload: in-tx member_quota re-check deletes the Drive file", "throw before insert deletes the file", "throw after insert (audit fails, rollback): row absent → file deleted", "row present after the throw → file kept, orphan logged with trackId only". |
| 5 | Org-scoped by the token (R6); auth codes only from the auth wrapper (R7). | `upload-route.test.ts` › "no auth is 401 from the wrapper, no service call" and "a refused member never gets 401/403". `lounge-upload.db.test.ts` › "another org's token: room 404, member_quota sums only the token org". Every new SQL goes through `orgQuery` with `org_id = $1`. `pnpm check:layers` passes. |
| 6 | Checks pass (R5). | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. CI runs `pnpm test:db`. |
| 7 | (Ming 2026-12-10) Member uploads are stored as `source = 'lounge'`, Admin-route uploads as `'admin'`; the library list DTO carries `source`; `member_quota` counts only the member's live lounge uploads. | `lounge-upload.db.test.ts` › "member_quota ignores the member's Admin-route uploads under the same sub" and "Admin-route upload row has source 'admin'". `library.test.ts` › "member sum SQL has org_id = $1, uploaded_by = $2, source = 'lounge', deleted_at is null" and "uploadTrack (Admin) inserts source 'admin' and never runs the member sum". `tracks.test.ts` › "toTrackDto returns exactly the ten DTO keys" (now includes `source`). `library.db.test.ts` › "listTracks returns source for admin and lounge rows". |

## Ming verification after merge
- On the deployed app, as a User checked in to a lounge: upload a real MP3 of about 5 to 15 MB. Check that it lands
  in Drive, plays for every listener and shows the uploader in the library. This depends on SIM-182's reverse-proxy
  body limit note. The UI is SIM-187, so before that ships use the browser devtools or `curl` with a dev token.
- Watch the logs for `music_drive_orphan` after the first real member uploads.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/app/api/rooms/[id]/music/queue/upload/route.ts` | **New.** `POST`, `withAuth({ tier: "user" })`. Orchestrates the check order (Approach step 7). | Ticket scope item 1 (new upload route) | No |
| `src/app/api/rooms/[id]/music/queue/upload/upload-route.test.ts` | **New.** Route tests with mocked services. | AC 1, 2, 5 | No |
| `src/server/music/lounge.ts` | Extract `checkInLocked(c, scope, sub, access, tier, roomId, today)` from `addToLounge` (lines 208-241). `addToLounge` calls it and passes reservations to `planAdd`. New `reserveLoungeUpload(...)` (preflight + reservation) and `appendUploadedTrack(...)` (append after the commit). Update the lock-order comment (lines 38-41). | Scope item 4 (share the checks, no copy), preflight, queue append | No |
| `src/server/music/lounge-store.ts` | Add upload reservations next to the queue map: `reserve(org, room, memberId) → id`, `release(org, room, id)` (idempotent), `reserved(org, room) → memberId[]`. Reservations are not counted by `roomsOfOrg` or `size`. | Holds the queue slot while the Drive upload runs (Q3, accepted) | No |
| `src/server/music/lounge-upload.ts` | **New.** `uploadToLounge(db, drive, scope, sub, reservation, track, deps?, lounge?)`: `uploadMemberTrack`, then `appendUploadedTrack`. It is a separate module because `library.ts` already imports `syncLounges` from `lounge.ts`. Putting this in `lounge.ts` would create a `library` ↔ `lounge` import cycle. | Scope item 3 (one request: library + queue) | No |
| `src/server/music/library.ts` | Add `source` to `COLS` (line 52-53), so the list, insert, rename and hide `returning` all map it. Extract the body of `uploadTrack` (lines 113-174) into a private `storeTrack(db, drive, scope, sub, t, o)` with options `{ source: MusicTrackSource; memberQuota: boolean }`. The insert's column list gains `source` (`$11::text`). `uploadTrack` keeps its signature and behaviour (`source: "admin"`, equal to the column default), apart from the post-insert failure rule (Approach step 4). New export `uploadMemberTrack(...)` (MP3 only, `source: "lounge"`, member quota on). Extend `LibraryRefusal` with `Refusal<"member_quota", 409>`. | Scope items 2, 3; AC 3, 4, 7 | No |
| `src/server/music/tracks.ts` | `toTrackRecord` maps `source: row.source as MusicTrackSource`; `toTrackDto` copies `source`; `trackById`'s select list (line 58-59) gains `source`. Add `memberBytesUsed(db, scope, sub)`, SQL: `select coalesce(sum(size_bytes), 0)::text as n from music_tracks where org_id = $1 and uploaded_by = $2 and source = 'lounge' and deleted_at is null`. | DTO `source` (AC 7); member quota (OQ-179, Ming 2026-12-10). Next to `libraryBytesUsed`. | No |
| `src/lib/music/types.ts` | `MUSIC_TRACK_SOURCES = ["admin", "lounge"] as const`, `MusicTrackSource`. `MusicTrackDto.source: MusicTrackSource` with a comment ("who uploaded through which route; SIM-186 filters on it"). `MUSIC_LIMITS.memberBytes: 100 * 1024 * 1024` with a comment. New `LoungeUploadDto = { track: MusicLibraryTrackDto; state: MusicStateDto \| null }`. | One source for the values; the DTO field SIM-186 reads; the response type for SIM-187. | No |
| `src/lib/music/lounge.ts` | New pure `queueLimit(s, memberId, reserved: readonly string[]): "queue_limit" \| "queue_full" \| null`. It counts pending items plus reservations. `planAdd(s, item, now, reserved = [])` uses it, so limits now also apply when `s` is `undefined` and reservations exist. The refusal order stays `already_queued`, `queue_limit`, `queue_full`. | Queue limits shared by add, preflight and append (pure logic first) | No |
| `src/lib/music/lounge.test.ts` | Add cases for `queueLimit` and `planAdd` with reservations. | Rule 6 | No |
| `src/lib/validate/music.ts` | Split `validateUploadQuery` into `parseUploadQuery(params)` (strict keys, each once, title present → 400 `invalid_request`), `uploadLicence(raw)` (→ 422 `licence_not_confirmed`) and `uploadFields(raw)` (title/artist → 422 `invalid_option`). `validateUploadQuery` composes them in its current order: 400, `invalid_option`, licence. Add `MEMBER_UPLOAD_CONTENT_TYPES = ["audio/mpeg", "audio/mp3", "application/octet-stream"]`. | Licence before title/artist for members (Q7), without copying the validator | No |
| `src/lib/validate/music.test.ts` | Add tests for the three parts. The existing `validateUploadQuery` tests stay green, unchanged. | Rule 6 | No |
| `src/lib/api/error.ts` | Add `"member_quota"` to `API_ERROR_CODES` (after `library_full`, line 120). | `apiError` only accepts known codes (`respond.ts:5`). OQ-185 "New codes join the OQ-163 list". | No |
| `src/ui/copy/api.ts` | Add `member_quota: "You have used your 100 MB for uploads. Delete one of your tracks to upload another."` | `satisfies Record<ApiErrorCode, string>` (line 152) does not compile without it (D36) | No |
| `src/server/music/library.test.ts` | Add `uploadMemberTrack` cases. Change the existing "throw after insert" case (lines 111-130) to the new rule. Teach `fakeDb` to tell the member sum (`uploaded_by = $2`) from the org sum. Add `source: "admin"` to `trackRow` (line 15-26). | AC 3, 4, 7 | No |
| `src/server/music/tracks.test.ts` | Add `source: "lounge"` to `row` (line 4-18) and to the `toTrackRecord` expectation; the key list test (lines 47-61) becomes ten keys with `source`. | AC 7 | No |
| `src/server/music/sql-sync.test.ts` | Add a case that reads SIM-183's migration (`db/migrations/20261210120000_music_track_tombstone.sql`, or whatever name SIM-183 merges with) and asserts it contains `source in (${MUSIC_TRACK_SOURCES.map(q).join(", ")})`. Match SIM-183's exact merged SQL text (spacing) when writing the string. | Keeps the TS constant equal to the DB check, as this file does for formats | No |
| `src/server/music/library.db.test.ts` | One added case: "listTracks returns source: an Admin `uploadTrack` row is 'admin', a row inserted with source 'lounge' is 'lounge'". | AC 7 | No |
| `src/app/api/music/music-routes.test.ts` | Add `source: "admin"` to the DTO fixture (line ~112-122). | Type change of `MusicTrackDto` | No |
| `src/ui/music/LoungePanel.test.tsx`, `src/ui/music/MusicPanel.test.tsx`, `src/ui/music/MusicView.test.tsx`, `src/ui/music/RenameDialog.test.tsx`, `src/ui/music/music-state.test.ts` | Add `source: "admin"` to each `MusicLibraryTrackDto` fixture (lines 34-44, ~139-142, 8-18, 8-18, 27-37). No behaviour change; SIM-186 owns the UI use. | `pnpm typecheck` fails without it | No |
| `src/server/music/lounge-store.test.ts` | Reservation cases. | Reservations | No |
| `src/server/music/lounge.unit.test.ts` | Cases for `reserveLoungeUpload` and `appendUploadedTrack` (fake DB, injected deps and store). | Preflight and append logic | No |
| `src/server/music/lounge.db.test.ts` | One added case: "add counts an open upload reservation toward queue_limit / queue_full". The existing refusal-order test must stay green, which proves the extraction kept the order. | Scope item 4 | No |
| `src/server/music/lounge-upload.db.test.ts` | **New.** Full flow against a real DB with a fake Drive. | AC 1-5, 7 | No |

No High path is touched (`src/server/http/**`, migrations and config are untouched). No migration in this ticket: the
`source` column comes from SIM-183.

## Data model / migration
None in this ticket. It depends on SIM-183's migration, which (per Ming 2026-12-10) adds:
- `deleted_at`, `deleted_by` (tombstone) and the partial index `music_tracks_org_member_live_idx`
  `(org_id, uploaded_by) include (size_bytes) where deleted_at is null`;
- `music_tracks.source text not null default 'admin' check (source in ('admin','lounge'))`. Existing rows and any
  insert that omits the column (the previous image) get `'admin'`.

This ticket writes `source` on insert: `'lounge'` from `uploadMemberTrack`, `'admin'` from `uploadTrack` (the same
value as the default, passed explicitly so one insert statement serves both). Rename and hide never change `source`.
The tombstone columns stay null on insert.

The member sum filters `uploaded_by = $2 and source = 'lounge' and deleted_at is null`. It uses the index on
`(org_id, uploaded_by)`; `source` is filtered on the heap unless SIM-183's index covers it. The rows scanned are bounded
by one sub's live tracks inside the org's 1 GB, so this is fine either way (see Assumptions).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/[id]/music/queue/upload?title=…&artist=…&licence=confirmed` | Raw body: the MP3 bytes. `Content-Type` is one of `audio/mpeg`, `audio/mp3`, `application/octet-stream`. Query keys are strict: `title` (required), `artist` (optional, empty means null), `licence`. Each key at most once. No idempotency key (Q5). | 201 `LoungeUploadDto` = `{ track: MusicLibraryTrackDto, state: MusicStateDto \| null }`, `Cache-Control: no-store`. `track.uploadedBy` is the member's sub, `uploadedByName` their display name, `source` is `"lounge"`. `state` is the lounge state with the new item last. If the room stopped being a lounge, or was disabled while the file uploaded, `state` is the room's current `readMusic` state and the track is only in the library (race only, see Approach step 8). | 401/403 from the wrapper only. 404 `not_found` (non-UUID or invisible room, or another org's room). 400 `invalid_request` (query shape). 409 `not_checked_in`. 422 `not_checked_in_here`. 422 `not_allowed`. 409 `not_a_lounge`. 409 `queue_limit`. 409 `queue_full`. 422 `licence_not_confirmed`. 422 `invalid_option`. 422 `audio_invalid` (wrong content type, not MP3, MP4 bytes, empty body). 422 `audio_too_large`. 422 `audio_too_long`. 409 `library_full`. 409 `member_quota`. 502 `drive_error`. 503 `unavailable`. | Any tier (`tier: "user"`). Needs a member row with an active check-in in this room. The D86 super-admin gets 422 `not_allowed`. |
| GET (existing) | `/api/music/tracks` and every route that returns `MusicTrackDto` (Admin upload, rename, hide) | Unchanged | Each track DTO gains `source: "admin" \| "lounge"` (additive field). | Unchanged | Unchanged |

Check order, as implemented (Q7, accepted):
1. Wrapper (401/403).
2. Room id format → 404.
3. Query shape → 400.
4. `getPool` → 503.
5. Preflight, inside the room task: room 404, `not_a_lounge`, `not_allowed`, `not_checked_in`, `not_checked_in_here`,
   `queue_limit`, `queue_full`. This reuses `addToLounge`'s existing order (`lounge.ts:224-241`), which the spec
   lists as "the add refusals above".
6. `licence_not_confirmed`.
7. `invalid_option` (title/artist).
8. Body: content type → `audio_invalid`. `Content-Length` and the streaming cap at `MUSIC_LIMITS.fileBytes` →
   `audio_too_large`. Empty or unreadable body → `audio_invalid`.
9. `inspectAudio` → `audio_invalid`. MP4 format → `audio_invalid`. Duration → `audio_too_long`.
10. `library_full` (pre-check).
11. `member_quota` (pre-check, lounge uploads only).
12. Drive upload.
13. Transaction: re-check `library_full`, then `member_quota`, then insert (`source = 'lounge'`) and audit.
14. Queue append.

A 400 for a malformed query comes before the preflight. It is not a domain refusal; it is input shape at the
boundary, like the existing queue add route (`queue/route.ts:19-22`).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/music/lounge.test.ts` › "queueLimit counts reservations: 9 pending + 1 reserved for m1 → queue_limit; 49 + 1 reserved → queue_full; none → null" | Pure limits |
| `src/lib/music/lounge.test.ts` › "planAdd on an empty state with 50 reservations → queue_full; order already_queued, queue_limit, queue_full kept" | Edge: empty state plus reservations |
| `src/lib/validate/music.test.ts` › "parseUploadQuery: unknown key, repeated key or missing title → 400" | Shape |
| `src/lib/validate/music.test.ts` › "uploadLicence: only `confirmed` passes (absent, `yes`, empty → licence_not_confirmed)" | Licence |
| `src/lib/validate/music.test.ts` › "uploadFields: decomposed 'Sóng gió' → NFC; title of 100 code points ok, 101 → invalid_option; whitespace-only title → invalid_option; empty or absent artist → null" | Title/artist rules, Vietnamese diacritics, empty fields |
| `src/lib/validate/music.test.ts` › "validateUploadQuery keeps its order: bad title with no licence → invalid_option" | Admin route unchanged |
| `src/server/music/tracks.test.ts` › "toTrackRecord maps source"; "toTrackDto returns exactly the ten DTO keys (with source); no Drive id, ETag or licence confirmation" | AC 7 |
| `src/server/music/sql-sync.test.ts` › "tombstone migration's source check equals MUSIC_TRACK_SOURCES" | DB/TS sync |
| `src/server/music/lounge-store.test.ts` › "reserve / reserved / release; release is idempotent; keys are org-prefixed; reservations do not show in roomsOfOrg or size" | Reservation store, R6 |
| `src/server/music/lounge.unit.test.ts` › "reserveLoungeUpload: each check-in refusal in order, with no reservation made" | Preflight order |
| `src/server/music/lounge.unit.test.ts` › "reserveLoungeUpload: 10 own pending → queue_limit; 50 pending → queue_full; a reservation counts like an item" | Queue limits before any write |
| `src/server/music/lounge.unit.test.ts` › "appendUploadedTrack: releases its reservation, appends last with the member id, one music signal, returns the DTO with the new item" | AC 1 |
| `src/server/music/lounge.unit.test.ts` › "appendUploadedTrack after a UTC+7 day end: a new state with today's work date, the item plays at now" | Domain focus: UTC+7 |
| `src/server/music/lounge.unit.test.ts` › "appendUploadedTrack in a room no longer a lounge, or disabled: value null, no queue write, reservation released" | Race branch |
| `src/server/music/library.test.ts` › "uploadMemberTrack: library_full pre-check before member_quota, no Drive call" | Order, AC 2 |
| `src/server/music/library.test.ts` › "uploadMemberTrack: member sum + size > 100 MB → 409 member_quota, no Drive call; exactly 100 MB passes" | Quota boundary |
| `src/server/music/library.test.ts` › "uploadMemberTrack: member sum SQL has org_id = $1, uploaded_by = $2, source = 'lounge', deleted_at is null" | R6, OQ-179, AC 7 |
| `src/server/music/library.test.ts` › "uploadMemberTrack: in-tx member_quota re-check → Drive file deleted, 409" | AC 4 |
| `src/server/music/library.test.ts` › "uploadMemberTrack: insert sets uploaded_by = licence_confirmed_by = sub and source 'lounge'; audit music.upload with meta { source: 'lounge', licenceConfirmed: true, format, sizeBytes, durationMs }; Drive name music-<uuid>.mp3, audio/mpeg; returned DTO source 'lounge'" | AC 1, 3, 7 |
| `src/server/music/library.test.ts` › "a throw after the insert: row absent → file deleted; row present or the check throws → file kept, orphan log has trackId only" (replaces lines 111-130) | AC 4, no file id or title in logs |
| `src/server/music/library.test.ts` › "uploadTrack (Admin) inserts source 'admin' and never runs the member sum" | OQ-179 "Admin uploads have no per-person quota", AC 7 |
| `src/server/music/library.db.test.ts` › "listTracks returns source for admin and lounge rows" | AC 7 (SIM-186 contract) |
| `src/server/music/lounge.db.test.ts` › "add counts an open upload reservation toward queue_limit and queue_full" | Shared limits |
| `src/server/music/lounge-upload.db.test.ts` › "a User uploads: row (source 'lounge'), uploader, time, audit row, last queue item, one signal" | AC 1, 3, 7 |
| `src/server/music/lounge-upload.db.test.ts` › "preflight refusals write nothing" (the six codes plus super-admin and no member row; `music_tracks` and `audit_log` counts unchanged, fake Drive not called) | AC 2 |
| `src/server/music/lounge-upload.db.test.ts` › "member_quota counts hidden lounge tracks and not tombstoned ones (set deleted_at, deleted_by directly)" | OQ-179 |
| `src/server/music/lounge-upload.db.test.ts` › "member_quota ignores the member's Admin-route uploads under the same sub: 100 MB of source 'admin' rows, then a lounge upload passes" | Ming 2026-12-10, AC 7 |
| `src/server/music/lounge-upload.db.test.ts` › "another org's sums and rooms are not seen" | R6 |
| `src/server/music/lounge-upload.db.test.ts` › "two concurrent uploads at the quota edge: one 201, one 409 member_quota, the loser's Drive file deleted" | Advisory-lock race |
| `src/server/music/lounge-upload.db.test.ts` › "Drive upload fails → 502, reservation released, no row" | Clean failure |
| `upload-route.test.ts` › "no auth → 401 from the wrapper, no service call" | R7 |
| `upload-route.test.ts` › "non-UUID room → 404; bad query → 400; neither reserves" | Boundary |
| `upload-route.test.ts` › "refusals": table of the 12 AC codes. Preflight codes come from the mocked `reserveLoungeUpload`. `licence_not_confirmed`. `audio_invalid` cases: MP4 bytes with `application/octet-stream`, `video/mp4` content type, garbage bytes, empty body. `audio_too_large`: declared 15 MB + 1, and a streamed body over the cap. `audio_too_long`. `library_full` and `member_quota` come from the mocked `uploadToLounge`. Each case asserts the status and code, that the reservation was released, and, for every code before step 12, that `uploadToLounge` was not called. | AC 2 |
| `upload-route.test.ts` › "order: not_checked_in wins over a missing licence; missing licence wins over a bad title; a bad title wins over a bad body; licence missing on an oversized body → licence_not_confirmed (body not read)" | Spec order, Q7 |
| `upload-route.test.ts` › "super-admin token: preflight 422 not_allowed, never 403" | D86, R7 |
| `upload-route.test.ts` › "201: body is { track, state } with track.source 'lounge', no-store; null state → readMusic answers" | AC 1, Q6 |
| `upload-route.test.ts` › "uploadToLounge throws → reservation released, error propagates (500)" | Reservation leak |

Domain focus. Diacritics: title NFC. UTC vs UTC+7: day-end append. Empty or null fields: artist, empty body.
Pagination does not apply.

## Approach
1. **Types and limits (pure).** Add `MUSIC_TRACK_SOURCES`, `MusicTrackSource`, `MusicTrackDto.source` and
   `MUSIC_LIMITS.memberBytes`. Fix the DTO fixtures listed in the file table so `pnpm typecheck` is green. In
   `src/lib/music/lounge.ts` add `queueLimit` and the `reserved` parameter of `planAdd`, then their tests.
2. **Validator.** Split `validateUploadQuery` into `parseUploadQuery`, `uploadLicence` and `uploadFields`. Keep
   `validateUploadQuery` as the composition, so the Admin route and its tests do not change. Add
   `MEMBER_UPLOAD_CONTENT_TYPES`.
3. **Track mapping and quota read (`tracks.ts`).** Map `source` in `toTrackRecord`/`toTrackDto`; add `source` to
   `trackById`'s select. Add `memberBytesUsed` using `orgQuery` with `uploaded_by = $2 and source = 'lounge' and
   deleted_at is null`. SIM-184 has already added `deleted_at is null` to `libraryBytesUsed`; check it on rebase.
   Add the `sql-sync.test.ts` case.
4. **Library service (`library.ts`).** Add `source` to `COLS`. Move `uploadTrack`'s body into
   `storeTrack(db, drive, scope, sub, t, o)`:
   - Pre-check `library_full`. If `o.memberQuota`, also pre-check `member_quota` (`memberBytesUsed + size >
     MUSIC_LIMITS.memberBytes`).
   - Upload to Drive (unchanged).
   - Transaction: advisory lock `simap.music:<org>`, re-check `library_full`, then `member_quota` when on, insert
     (the SIM-153 SQL plus `source` as `$11::text` = `o.source`), and `writeAudit`; when `o.source === "lounge"`,
     `meta.source = "lounge"` is added (the Admin meta is unchanged).
   - A refusal inside the transaction deletes the Drive file and returns the refusal.
   - New post-insert failure rule: after a throw with `inserted = true`, run
     `select 1 from music_tracks where org_id = $1 and id = $2` on the pool (through `orgQuery`).
     - Row absent: the transaction rolled back, so call `discardFile`.
     - Row present, or the check throws: keep the file and log `music_drive_orphan` with `trackId` only.
     - Then rethrow.
     - This meets "If the DB write fails after the Drive write, the Drive file is removed" for every case where the
       outcome is knowable. The Admin route gets the same improvement through the shared core (Assumptions).
   - `uploadTrack` = `storeTrack(..., { source: "admin", memberQuota: false })`.
   - `uploadMemberTrack(db, drive, scope, sub, t: { bytes, durationMs, title, artist })` =
     `storeTrack(..., { format: "mp3" }, { source: "lounge", memberQuota: true })`.
   - Audit meta (member): `{ format, sizeBytes, durationMs, licenceConfirmed: true, source: "lounge" }`. No room id
     and no queue data (PRE-15: "The library row, not the queue, is audited"). The actor is the member's sub (OQ-178).
5. **Lounge service (`lounge.ts`).**
   - Extract `checkInLocked(c, scope, sub, access, tier, roomId, today)`. It holds the member query (`for share`),
     the room query (`for share of r`), the lazy presence import and the refusals of lines 224-241, in the same order.
     It returns `{ ok: true, member: { id, displayName } }` or a `LoungeRefusal`.
   - `addToLounge` keeps the track query first (lock order: track, member, room). It then calls `checkInLocked`,
     then runs the track 404 and `track_hidden` checks. The existing refusal-order DB test proves nothing moved.
     `planAdd` gets `lounge.reserved(org, roomId)`.
   - `reserveLoungeUpload(db, scope, sub, access, tier, roomId, deps, lounge)`:
     - Runs inside `deps.queue.run(keyOf(org, roomId))`.
     - `withTx` → `checkInLocked`, then commit (read-only).
     - Then `normalizeLocked` and `queueLimit(state, member.id, lounge.reserved(...))` → 409.
     - Otherwise `lounge.reserve(org, roomId, member.id)`.
     - Returns `{ ok: true, value: { member, release } }`, where `release` is idempotent.
     - The room task is released when the function returns. It is **not** held across the Drive upload (Q3).
   - `appendUploadedTrack(db, scope, roomId, reservationId, member, track: JukeboxTrackDto, deps, lounge)`:
     - Runs inside the room task.
     - Releases the reservation first.
     - Re-reads the room (`music_lounge`, `disabled_at`, `visibleRoomSql(..., "admin")` as in `removeFromLounge`). If
       it is not a lounge or is disabled, it returns `value: null`.
     - Otherwise `normalizeLocked`, then `planAdd(state, item, now, lounge.reserved(...))`.
     - A refusal here cannot happen, because the reservation held the slot. If it does anyway, log
       `{ event: "lounge_upload_not_queued" }` (no ids) and return `value: null`.
     - On success: `lounge.set`, one `music` signal, and the DTO, as in `addToLounge` lines 255-263.
   - Update the lock-order comment:
     - Upload preflight: room task → member row → room row (`for share`). Released before Drive.
     - Store: `simap.music:<org>` advisory lock only, outside any room task. It never takes a jukebox lock.
     - Append: room task, then reads only.
     - No log line carries a member id plus track id pair.
6. **`lounge-upload.ts`.** `uploadToLounge(db, drive, scope, sub, reservation, t)`:
   - Calls `uploadMemberTrack`. On a refusal, returns it (the route's `finally` releases the reservation).
   - On success, calls `appendUploadedTrack` with the track as `JukeboxTrackDto`.
   - Returns `{ track: { ...dto, uploadedByName: member.displayName }, state }` (the DTO already carries
     `source: "lounge"`).
7. **Route (`queue/upload/route.ts`).**
   - Room id: `isCanonicalUuid`, else 404.
   - `parseUploadQuery`, else 400.
   - `getPool`, else 503.
   - `reserveLoungeUpload(pool, ctx.scope, ctx.sub, ctx.access, ctx.tier, id)`, else `apiError`.
   - Then `try { … } finally { reservation.release() }`:
     - `uploadLicence`.
     - `uploadFields`.
     - `readBytes(req, MUSIC_LIMITS.fileBytes, MEMBER_UPLOAD_CONTENT_TYPES)`: `too_large` →
       `audio_too_large`, any other failure → `audio_invalid`.
     - `inspectAudio`: not ok → its code. `format !== "mp3"` → `audio_invalid`. Over `durationMs` →
       `audio_too_long`.
     - `uploadToLounge(pool, getDrive, …)`.
   - When `state` is null, call `readMusic(pool, ctx.scope, ctx.tier, id)`, as the remove route does.
   - Respond 201 with `no-store`.
   - Every refusal is 4xx after the wrapper. No 401/403 (R7).
   - The body is never read before the preflight and licence pass, so a refused member does not upload 15 MB to
     the server.
8. **Races, documented in code comments.**
   - A member who checks out during the upload still gets the item ("a member's pending items stay after they check
     out", PRE-15).
   - A room unmarked or disabled during the upload keeps the track in the library only, and the response shows the
     room's state.
   - A track hidden or deleted (SIM-184) between the commit and the append is trimmed by `normalizeLocked`'s facts
     backstop.
9. **Error code and copy.** Add `member_quota` to `API_ERROR_CODES` and to `apiCopy.errors`.
10. **Manual check (`pnpm dev`).**
    - Sign in as a User, check in to a lounge, then run
      `curl -X POST -H "authorization: Bearer $T" -H "content-type: audio/mpeg" --data-binary @song.mp3 "http://127.0.0.1:3000/api/rooms/<id>/music/queue/upload?title=S%C3%B3ng%20gi%C3%B3&licence=confirmed"`.
    - Then GET `/api/rooms/<id>/music` and `/api/music/tracks` (the new track shows `"source":"lounge"`, older ones
      `"admin"`).
    - Repeat without `licence`, as an Admin not checked in (409 `not_checked_in`), and with an MP4.
11. **Run the Checks**, and `pnpm test:db` against the compose Postgres (with SIM-183's migration applied).

Rules:
- R1: the route imports server, lib and `@/server/http` only. The new server module starts with `import "server-only"`.
- R6: every query uses `orgQuery` scoped by the token org. Reservations are keyed `org:room`.
- R7: refusals are domain 4xx after the wrapper, and no 401/403 comes after a side effect. The reservation is memory,
  not an audited side effect, and is released on every exit.
- R3: no config.
- R5: tests are listed above.
- R4: files outside the table are recorded in impl-log.

## Specialist input used
From `consult-api-platform-engineer.md`:
- Finding 1 (SIM-182 and SIM-183 not in this tree; quota must use `deleted_at is null`): **adopted**. See
  Assumptions.
- Finding 2 and rec. "Phase 1: `preflightLounge` … shared helper": **adopted** as `checkInLocked` plus
  `reserveLoungeUpload`.
- Finding 3 and rec. "preflight before `readBytes`": **adopted**.
- Finding 4 and rec. "Title validation timing": **adopted**. The validator is split; the member order is licence,
  then title/artist (Q7, accepted). The Admin order is unchanged.
- Finding 5 and rec. "same pattern as `uploadTrack`": **adopted, refined**. The post-insert case checks whether the
  row exists before deleting, so AC 4 holds when the audit insert fails.
- Finding 6 (`uploaded_by` and `licence_confirmed_by` store the sub; the queue item stores the member id):
  **adopted**.
- Rec. "room task held across the Drive upload": **rejected**. Holding it stalls the lounge for up to 120 s. The
  plan uses an in-memory **reservation** taken in the preflight (Q3, accepted by Ming).
- Rec. "Quota SQL `uploaded_by = sub`, `memberBytes` constant": **adopted, narrowed** by Ming's answer: the sum also
  requires `source = 'lounge'`.
- Rec. "Idempotency: optional, suggest no": **adopted** (Q5, accepted).
- Rec. "Route 201 `MusicStateDto` plus the new track": **adopted** as `{ track, state }` (Q6, accepted).
- Rec. "MP3-only `Content-Type` allowlist; `.mp3` name": **adopted**.
- Rec. "Audit: `music.upload`, `meta.source = "lounge"`, `roomId`, ...": **adopted without `roomId`**. Spec: "The
  library row, not the queue, is audited". A room id would record queue placement. The stored `source` column is now
  the authoritative mark; the audit meta keeps `source` for the trail.
- Rec. "Tests" (each refusal with no Drive or DB call, `deleteFile` on DB failure, hidden counts and deleted not,
  super-admin, advisory-lock race): **adopted**.
- Risks (lock order, orphans, body cap): **adopted** into Approach steps 4, 5 and 7. Abuse risk: no extra logging in
  this ticket, because the quota and the 1 GB limit bound it (see Assumptions).

## Assumptions
- **Builds on earlier plans of batch 2026-12-10-1, all merged before this is implemented:**
  - SIM-182 (`MUSIC_LIMITS.fileBytes` = 15 MB and `DRIVE_LARGE_MAX_BYTES` = 15 MB). This plan uses the constant and
    hard-codes no size.
  - SIM-183 (`deleted_at`/`deleted_by`, the partial index `music_tracks_org_member_live_idx`, and, per Ming's
    2026-12-10 answer, `music_tracks.source text not null default 'admin' check (source in ('admin','lounge'))`).
    If SIM-183 merges without `source`, this ticket stops (it must not add its own migration: High path, not planned).
  - SIM-184 (delete API). It adds `deleted_at is null` to `libraryBytesUsed`, `trackById`, `listTracks`, `factsOf`
    and other reads. If SIM-184 does not filter `factsOf`, a track deleted mid-upload could be queued until the next
    read. This is noted for the reviewer, not fixed here.
  - In the current tree `fileBytes` is still 10 MB and neither `deleted_at` nor `source` exists. The implementer must
    start from a `main` that contains all three.
- **Index coverage of `source`:** SIM-183's index is planned as `(org_id, uploaded_by) include (size_bytes) where
  deleted_at is null`. If it does not also cover `source`, the member sum reads the heap for one sub's live rows,
  bounded by the org's 1 GB. No change requested here; SIM-183 may include `source` if it is still open.
- **`source` on `MusicTrackDto`, not only on `MusicLibraryTrackDto`:** every track DTO comes from `toTrackDto`, so
  adding it there makes the library list, the Admin upload/rename/hide responses and the lounge upload response
  consistent with one mapping. The field is additive; the existing UI ignores it until SIM-186.
- **Shared core changes the Admin path's post-insert failure rule.** It now deletes the Drive file when the row is
  verifiably absent, where before it always kept it. This is strictly safer and the Admin route file is unchanged.
  `library.test.ts` lines 111-130 are updated. The Admin insert now passes `source = 'admin'` explicitly, the same
  value as the column default.
- **The add refusal order is the existing code order** (room 404, `not_a_lounge`, `not_allowed`, `not_checked_in`,
  `not_checked_in_here`). This differs from the spec's listing order, which this plan reads as a group ("the add
  refusals above"), not a strict sequence. Changing it would change `addToLounge`'s tested behaviour, which is out of
  scope.
- **`already_queued` does not apply** to an upload: the track id is new.
- **Reservations** are per process (single instance, §8), short-lived (one request) and released in `finally`. A
  process crash loses them along with the queue (OQ-160). They are never logged.
- **No idempotency key** (Q5): a retry after a lost response creates a second track, bounded by `member_quota` and
  `queue_limit`. A 401/403 re-send cannot duplicate (R7).
- **Abuse:** each member's 100 MB and the org's 1 GB bound it. About 10 members can fill the library and block Admin
  uploads with `library_full`. Admins can hide or delete. No rate limit (out of scope, spec §10 territory).
- **Size:** about 440 product lines and about 620 test lines (the `source` field adds ~20 product lines and ~15
  fixture lines). That is at the top of one cycle, but it is one coherent request path, so no split.
- **Hotspots** (open tickets of the batch):
  - SIM-182 edits `src/lib/music/types.ts`, `src/ui/copy/api.ts` (line 136) and `src/server/music/library.test.ts`
    (line 77).
  - SIM-183 edits `tracks.db.test.ts` and the migration this ticket depends on (not touched here).
  - SIM-184 edits `src/server/music/tracks.ts` (`trackById`, `libraryBytesUsed`), `library.ts` (`COLS` neighbours,
    `listTracks`), `lounge.ts` and probably `library.test.ts`, `src/lib/api/error.ts` and `src/ui/copy/api.ts`.
  - Expect rebases on `library.ts`, `tracks.ts`, `lounge.ts`, `types.ts`, `error.ts`, `api.ts` and the UI test
    fixtures.
  - SIM-186 reads `MusicLibraryTrackDto.source`; SIM-187 (UI) consumes `LoungeUploadDto` and `member_quota`.

## Blocking questions
None. All were answered by Ming on 2026-12-10 (batch 2026-12-10-1):
1. (Q3) Queue slot during the Drive upload: in-memory reservation. **Accepted.**
2. (Q4/Q8, changed) Marking member uploads and the quota scope: SIM-183 adds `music_tracks.source`; this ticket
   inserts `'lounge'` for member uploads, keeps `'admin'` for the Admin route, exposes `source` on the track DTO, and
   counts `member_quota` over live `uploaded_by = sub and source = 'lounge'` tracks only.
3. (Q5) Idempotency key: none. **Accepted.**
4. (Q6) Response: 201 `{ track, state }`. **Accepted.**
5. (Q7) Order: 400 malformed query, then check-in/queue refusals, licence, title/artist, audio. **Accepted.**

## Split proposal
None. The size is at the upper bound (see Assumptions). If the reviewer finds it too large, the natural split is:
(a) the `source` DTO field, the validator split, the `checkInLocked` extraction, reservations, limits,
`member_quota` and `storeTrack`; (b) the route, `lounge-upload.ts` and the DB flow tests.
