Status: BLOCKED

# Plan — SIM-184: Music track delete API (Admin and own upload)

## Scope summary
- `docs/spec-v1.md` lines 1849-1859, PRE-13 *Delete*: "an Admin (including the D86 grant) deletes any track, shown or
  hidden ... any other member deletes only their own upload, no check-in needed (another's: 422 `not_allowed`,
  OQ-181). In one transaction the track is tombstoned (`deleted at`, `deleted by`; title, artist, uploader and licence
  fields kept for the audit trail) and its playlist entries are deleted; then its pending queue items leave every
  lounge queue and a source playing it moves on to its next track, with one `music` signal per affected room. After
  the commit the Drive file is removed; its size no longer counts toward the limit. A failed Drive removal does not
  undo the delete: it is logged by file reference only (no title, no member) for a later clean-up. A deleted track is
  not found (404 `not_found`) for every read, the audio GET, a rename, hide, show or add. Deleting a deleted track
  returns 200 and changes nothing (a re-sent delete is harmless, R7); another org's track is 404 (SYS-01). The audit
  row (action `delete`, the track id as entity id, title and size in meta) is kept".
- `docs/spec-v1.md` lines 1842-1843, PRE-13 *Library limit*: "at most 1 GB of audio per org in total, Admin and member
  uploads and hidden tracks included (their files are kept), deleted tracks not".
- `docs/spec-v1.md` lines 1823-1825: "deleted tracks are not listed ... only an Admin changes it (422 `not_allowed`),
  except a lounge member's own upload and own delete (PRE-15, OQ-181)".
- OQ-181 (lines 3054-3060): "The uploader (any tier) deletes their own upload at any time while an active member,
  without a check-in ... deleting another member's track is 422 `not_allowed`. Trade-off: an own delete also drops
  other members' pending items of that track and can skip the playing one, a narrow exception to OQ-157".
- OQ-182 (lines 3061-3067): tombstone, "the Drive file is removed after the commit and its size is freed (a failed
  removal is logged by file reference only, not retried in v1); the audit row is kept with the track id and title; a
  deleted track is 404 `not_found` everywhere; a repeated delete is 200 (R7)".
- OQ-185 (lines 3075-3079): "every upload and delete is scoped by the token's `org`; auth codes only from the auth
  wrapper, before any Drive or DB call; ... 422 (`not_allowed`, ...); delete is idempotent (200)".
- OQ-179 (lines 3046-3048): member quota "hidden included, deleted not" (the member sum itself is SIM-185).
- CLAUDE.md R6 (org scope), R7 (auth codes only from the wrapper; domain refusals 409/422), R1 (route → server only).
- Ticket: Ming 2026-12-09 accepted every default of OQ-178 to OQ-185 (D177).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | An Admin deletes any track; the uploader deletes their own (no check-in needed); anyone else gets 422 `not_allowed`; another org's track is 404. | `track-delete.test.ts` (decision table). `library.db.test.ts` › "deleteTrack › Admin deletes another member's shown and hidden track", "› the uploader (tier user, no member row / no check-in) deletes their own", "› another member's live track is 422 not_allowed with no write, no audit", "› another org's id is 404 for Admin and for the same sub", "› unknown id and non-canonical id are 404 with no query". `music-routes.test.ts` › "DELETE track" cases. |
| 2 | After delete the track is gone from jukebox playlists and lounge queues; a source playing it moves on to its next track and a `music` signal is sent. | `library.db.test.ts` › "deleteTrack removes the entries in every room and renumbers densely". `playback.db.test.ts` › "deleting the playing jukebox track moves to the next entry with one music signal". `lounge.db.test.ts` › "own delete removes every queue item of the track (other members' too), head moves on, one signal". |
| 3 | The track's size no longer counts toward the org 1 GB or the member quota; the Drive file is removed after the commit. | `tracks.db.test.ts` › "libraryBytesUsed excludes tombstoned tracks". `library.db.test.ts` › "deleteTrack frees quota: listTracks.usedBytes drops and an upload that was library_full now fits", "› calls Drive deleteFile once with the row's drive_file_id after the commit", "› a Drive delete failure still returns 200, the tombstone stays, and the log line holds only event + driveFileId". Member quota: see Assumptions (the member sum is SIM-185's; it must reuse the predicate). |
| 4 | Every read of a deleted track (list, audio GET, add to playlist or queue) is 404 `not_found`. | `library.db.test.ts` › "a tombstoned track: not listed (Admin or user), getTrackAudio 404 (also with a matching If-None-Match, no Drive call), rename 404, hide 404, show 404, lockTrackForPlaylistAdd 404". `tracks.db.test.ts` › "trackById is null for a tombstoned track". `playlist.db.test.ts` › "adding a deleted track is 404 not_found". `lounge.db.test.ts` › "adding a deleted track is 404 not_found; a stale queue item of a deleted track is dropped on the next read". `playback.db.test.ts` › "loadJukeboxRoom skips a tombstoned entry". Grep check: `grep -n "from music_tracks\|join music_tracks" src/server` — every live-row query carries `deleted_at is null` (except the delete's own lock select and the insert). |
| 5 | A repeated delete returns 200 and changes nothing; auth refusals only from the auth wrapper (R7). | `library.db.test.ts` › "a repeat delete by Admin or uploader is 200 with no second audit row, no Drive call, no sync". `music-routes.test.ts` › "DELETE: no token is 401 from the wrapper with no service call; a User gets the service's 422, never 403; route never returns 401/403 after calling the service". Read the route: no work between `withAuth` and `deleteTrack` besides the UUID check and pool lookup. |
| 6 | The delete is audited (`music.delete`) with track id and title. | `library.db.test.ts` › "deleteTrack writes one music.delete audit row: entity music_track, entityId = id, meta { title 'Sóng gió', sizeBytes, entriesRemoved, rooms, own }" (written inside the tombstone transaction). |

Standard checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, and `pnpm test:db`
against the local compose Postgres (with SIM-183's migration applied).

## Ming verification after merge
- On the deployed app, delete a track whose Drive file exists and confirm in the org's Drive folder that the
  `music-<id>.*` file is gone (the reviewer only sees a mocked Drive).
- Manual walk-through in `pnpm dev` with an Admin and a User account (ticket test plan): Admin deletes any track; the
  User deletes their own upload (after SIM-185 exists; until then insert a row with `uploaded_by` = the User's sub via
  `pnpm seed:dev`/psql) and gets 422 on another's.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/music/track-delete.ts` | New, pure. `trackDeleteDecision(row: { deleted: boolean; uploadedBy: string } \| null, actor: { sub: string; isAdmin: boolean }): "delete" \| "repeat" \| "not_found" \| "not_allowed"` (table in Approach step 1). | CLAUDE.md "pure logic first"; AC 1, 5 | No |
| `src/lib/music/track-delete.test.ts` | New. Unit table for every branch. | R5 | No |
| `src/server/music/library.ts` | Add `deleteTrack` and a private `removeTrackFile` (best-effort Drive delete); add `Refusal<"not_allowed", 422>` to `LibraryRefusal` (line 28-33); add `and deleted_at is null` to `listTracks` (line 69), `lockRow` (line 215) and `lockTrackForPlaylistAdd` (line 294); update the doc comments at lines 55, 221-229 ("OQ-154: never deleted") and 280-284. | AC 1-6 | No |
| `src/server/music/tracks.ts` | `libraryBytesUsed` (line 43) and `trackById` (line 60): add `and deleted_at is null`; update doc comments (lines 38, 48). | AC 3, 4; SIM-185 reuses the predicate | No |
| `src/server/music/lounge.ts` | `factsOf` (line 82) and the `addToLounge` track select (line 204, inside the same `for share` query): add `and deleted_at is null`; doc at lines 102 and 307 mention deleted. | AC 2, 4 (read-time backstop, add 404) | No |
| `src/server/music/playback.ts` | `loadJukeboxRoom` join (line 65): `and t.deleted_at is null`; doc at line 203. | AC 2, 4 (defensive) | No |
| `src/app/api/music/tracks/[id]/route.ts` | Add `export const DELETE = withAuth(..., { tier: "user" })`. | AC 1, 5 | No |
| `src/app/api/music/music-routes.test.ts` | Add `deleteTrack: vi.fn()` to the `svc` mock (line 5-11), import `DELETE`, add a `describe("DELETE track")` block. | AC 1, 5 | No |
| `src/server/music/library.db.test.ts` | Add `describe("deleteTrack", ...)` blocks; extend `insertTrack` (line 46-65) with optional `uploadedBy` and `deleted` (sets `deleted_at = now(), deleted_by = uploaded_by`). | AC 1-6 | No |
| `src/server/music/tracks.db.test.ts` | Tombstone cases for `libraryBytesUsed` and `trackById` (append; SIM-183 also appends a `describe` here). | AC 3, 4 | No |
| `src/server/music/lounge.db.test.ts` | Delete cases next to "hide, disable, deactivation" (line 175). | AC 2, 4 | No |
| `src/server/music/playback.db.test.ts` | Delete moves a playing jukebox on; tombstoned entry skipped. | AC 2, 4 | No |
| `src/server/music/playlist.db.test.ts` | Adding a deleted track is 404. | AC 4 | No |

`src/app/api/music/tracks/[id]/hidden/route.ts`, `.../audio/route.ts` and `src/server/music/playlist.ts` need no
change: they reach the filtered `lockRow`, `trackById` and `lockTrackForPlaylistAdd`. No file matches a High path.

## Data model / migration
None in this ticket. Uses SIM-183's `music_tracks.deleted_at timestamptz null`, `deleted_by uuid null`, check
`music_tracks_deleted_check` and the partial index `music_tracks_org_member_live_idx ... where deleted_at is null`.
The `music_tracks_never_deleted_trg` guard stays: the delete is an UPDATE.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| DELETE | `/api/music/tracks/[id]` | No body (ignored) | `200 { "id": "<uuid>" }`, `Cache-Control: no-store`; same body for a repeat | 200; 404 `not_found` (non-canonical id, unknown, another org's, tombstone for a non-owner non-Admin per Q1); 422 `not_allowed` (live track of another member, caller not Admin); 503 `unavailable` (no pool); wrapper only: 401 `unauthenticated`, 403 `forbidden` / `member_deactivated` / `org_required` | `withAuth` tier `user`; Admin (incl. D86 grant: `ctx.tier === "admin"`) any track; otherwise `uploaded_by === ctx.sub` |

A Drive failure never changes the status (the delete already committed). A DB error surfaces as the wrapper's usual 500.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/music/track-delete.test.ts` › "null row is not_found" | AC 1 |
| `track-delete.test.ts` › "Admin: live → delete, tombstone → repeat (own or not)" | AC 1, 5 |
| `track-delete.test.ts` › "uploader (non-Admin): live → delete, tombstone → repeat" | AC 1, 5 |
| `track-delete.test.ts` › "non-Admin non-owner: live → not_allowed, tombstone → not_found" | AC 1, Q1 |
| `track-delete.test.ts` › "sub comparison is exact (case-differing or empty sub is not the owner)" | AC 1, Domain focus empty fields |
| `music-routes.test.ts` › "DELETE track › non-canonical id is 404 with no service call" | AC 1 |
| `music-routes.test.ts` › "DELETE track › Admin token calls deleteTrack(pool, getDrive, scope, { sub, isAdmin: true }, id) and returns 200 { id } with no-store" | AC 1 |
| `music-routes.test.ts` › "DELETE track › User token passes isAdmin false; the service's 422 not_allowed and 404 not_found are passed through" | AC 1, R7 |
| `music-routes.test.ts` › "DELETE track › no pool is 503 with no service call" | R7 |
| `music-routes.test.ts` › "DELETE track › missing token is 401 from the wrapper and the service is never called" | AC 5, R7 |
| `src/server/music/library.db.test.ts` › "deleteTrack › Admin deletes another member's shown and hidden track: deleted_at/deleted_by set (deleted_by = actor sub), title/artist/uploaded_by/licence/drive_file_id kept, hidden unchanged" | AC 1, OQ-182 |
| `library.db.test.ts` › "deleteTrack › the uploader as a non-Admin with no check-in deletes their own (shown and hidden)" | AC 1 |
| `library.db.test.ts` › "deleteTrack › another member's live track is 422 not_allowed: no tombstone, no entry removed, no audit, no Drive call" | AC 1, R7 |
| `library.db.test.ts` › "deleteTrack › another org's id is 404 for Admin and for the uploader's sub; the other org's row is untouched" | AC 1, R6 |
| `library.db.test.ts` › "deleteTrack removes the track's entries in every room of the org, renumbers densely, leaves another org's entries" | AC 2 |
| `library.db.test.ts` › "deleteTrack frees quota: listTracks.usedBytes drops by size_bytes; an upload that was library_full at 1 GiB now succeeds" | AC 3 |
| `library.db.test.ts` › "deleteTrack calls Drive deleteFile once with the row's drive_file_id, after the commit" (assert the row is tombstoned when the mock runs) | AC 3 |
| `library.db.test.ts` › "deleteTrack › a Drive delete failure still returns 200, the tombstone stays, the log line is exactly { event: 'music_drive_delete_failed', driveFileId }" (spy on `console.error`) | AC 3, spec "file reference only" |
| `library.db.test.ts` › "a tombstoned track: listTracks (Admin and user) omits it; getTrackAudio is 404 also with a matching If-None-Match and makes no Drive call; renameTrack, setTrackHidden(true/false) and lockTrackForPlaylistAdd are 404" | AC 4 |
| `library.db.test.ts` › "a repeat delete by Admin or the uploader is 200 { id }: deleted_at unchanged, one music.delete audit row total, no Drive call" | AC 5 |
| `library.db.test.ts` › "a repeat delete by a non-Admin non-owner is 404" (per Q1 default) | Q1 |
| `library.db.test.ts` › "deleteTrack writes one music.delete audit row: entity music_track, entityId id, meta { title: 'Sóng gió', sizeBytes, entriesRemoved, rooms, own }, no uploader name" | AC 6, diacritics |
| `library.db.test.ts` › "deleteTrack takes the simap.jukebox lock" (pattern of lines 330-356: waits on a held lock, completes after release) | Lock order |
| `src/server/music/tracks.db.test.ts` › "libraryBytesUsed excludes tombstoned tracks (hidden still counted)" | AC 3 |
| `tracks.db.test.ts` › "trackById is null for a tombstoned track" | AC 4 |
| `src/server/music/lounge.db.test.ts` › "own delete by a User removes every queue item of the track, another member's too; the head moves to the next item; exactly one music signal for the room" | AC 2, OQ-181 exception |
| `lounge.db.test.ts` › "adding a deleted track is 404 not_found" and "a queue item whose track was tombstoned behind the store's back (plain SQL update) is dropped on the next readMusic" | AC 4, backstop |
| `src/server/music/playback.db.test.ts` › "deleting the playing jukebox track moves to the next entry with one music signal; deleting a non-playing entry keeps the current track" (global `getPlayback()` store, reset `globalThis.__simapPlayback` after) | AC 2 |
| `playback.db.test.ts` › "a tombstoned track's entry (left by plain SQL) is not in the room's tracks" | AC 4 (defensive filter) |
| `src/server/music/playlist.db.test.ts` › "adding a deleted track is 404 not_found" | AC 4 |

Domain focus: Vietnamese diacritics in the audited title; empty/null (null row, `artist` null kept on the tombstone,
empty sub). UTC vs UTC+7: the "no check-in needed" own delete is tested with no presence row; `deleted_at` is an
instant. Pagination: not applicable (the library list is unpaged).

## Approach
1. **Pure rule** `src/lib/music/track-delete.ts`:
   - `row === null` → `not_found`.
   - `actor.isAdmin || row.uploadedBy === actor.sub` → `row.deleted ? "repeat" : "delete"`.
   - otherwise → `row.deleted ? "not_found" : "not_allowed"` (Q1 default; a hidden live track of another member is
     `not_allowed`, see Assumptions).
2. **Filters** (one `deleted_at is null` / `t.deleted_at is null` predicate next to each query, no shared helper,
   consult architect R-1): `tracks.ts:43`, `tracks.ts:60`, `library.ts:69`, `library.ts:215`, `library.ts:294`,
   `lounge.ts:82`, `lounge.ts:204`, `playback.ts:65`. In the two `for share` selects the predicate stays in the same
   locking query, so Postgres re-checks it on the row version committed by a concurrent delete.
3. **`deleteTrack(db, drive: DriveGetter, scope, actor: { sub: string; isAdmin: boolean }, id): Promise<LibraryResult<{ id: string }>>`** in `library.ts`, after `setTrackHidden`:
   - Non-canonical id → `NOT_FOUND` with no query.
   - `withTx`: own lock select `select id, title, size_bytes, drive_file_id, uploaded_by, deleted_at is not null as deleted from music_tracks where org_id = $1 and id = $2 for update` (includes tombstones; `lockRow` stays live-only).
   - `trackDeleteDecision` → `not_found` 404 / `not_allowed` 422 / `repeat` → `{ ok: true, value: { id } }` with no write, no audit; all before any write (R7).
   - `delete`: `lockJukeboxPlaylists(c, scope)`; `update music_tracks set deleted_at = now(), deleted_by = $3, updated_at = now() where org_id = $1 and id = $2 and deleted_at is null`; `delete from jukebox_playlist_entries where org_id = $1 and track_id = $2 returning room_id`; `renumberPlaylists`; `writeAudit({ action: "music.delete", entity: "music_track", entityId: id, meta: { title, sizeBytes, entriesRemoved, rooms, own: uploaded_by === actor.sub } })`. Record `performed = true`, `affected`, `fileId` only after the transaction resolves.
   - Lock order exactly as hide: track row → `simap.jukebox` advisory lock → entry rows (doc comment at lines 227-229).
   - After `withTx` resolves and only if `performed`: `syncJukeboxes(db, scope, affected)` when non-empty, then `syncLounges(scope, id)`, then `await removeTrackFile(drive, fileId)`. If the transaction throws (including an unknown COMMIT outcome) nothing post-commit runs and the error propagates.
   - `removeTrackFile`: `try { await useDrive(drive).deleteFile(fileId) } catch { log({ event: "music_drive_delete_failed", driveFileId: fileId }) }`; never throws (a Drive 404 already resolves in the client). No title, member or track id in the log (spec). It is a separate helper from `discardFile` because that one logs `trackId` for the upload orphan case.
   - No extra `music` signal: `syncJukeboxes` (via `applyReconcile`) and `syncLounges` already signal once per changed room; a room cannot be a lounge and a running jukebox at once (marking stops it).
4. **Route** `DELETE` in `[id]/route.ts`: `isCanonicalUuid` → 404; `getPool()` null → 503; `deleteTrack(pool, getDrive, ctx.scope, { sub: ctx.sub, isAdmin: ctx.tier === "admin" }, id)`; refusal → `apiError(r.status, r.code)`; else `Response.json(r.value, { headers: { "Cache-Control": "no-store" } })`. Import `getDrive` from `@/server/drive/drive` (as the audio route). Comment: the owner check needs the row, so the 422 comes from the server function, never 403 (R7).
5. Update the doc comments listed in *Files*. Run Checks and `pnpm test:db`; grep `music_tracks` in `src/server` to confirm every read path is filtered.

Rules: R1 route → server/lib only, `src/lib/music/track-delete.ts` imports nothing; R6 every query via `orgQuery(scope)`,
roles from `ctx.tier` only, uploader identity is the token `sub` (not `members.tier`); R7 auth codes only from
`withAuth`, every domain refusal returns before the first write, Drive runs after the commit and cannot change the
status; R3 no config; R2 no schema change; R5 tests above.

## Specialist input used
`consult-api-platform-engineer.md`:
- F2/F7 reuse the hide sequence with the same lock order: **adopted**.
- F3/F4 filter list (incl. `factsOf`, `lounge.ts:204`, `playback.ts:62`, playlist add via `lockTrackForPlaylistAdd`) and widening the ticket's file list: **adopted**.
- F5 owner check `ctx.sub === uploaded_by`, no members lookup; D86 via `ctx.tier`: **adopted**.
- F6 route shape, 422 from the server function: **adopted**.
- F8 / OQ 1 non-owner repeat → 404: **adopted as default of Q1**.
- F9 new log event carrying the Drive file id, not `trackId`: **adopted** (`music_drive_delete_failed`, `driveFileId`).
- F10 audit meta: **adopted**, plus `own` from the architect.
- F12 / OQ 2 member quota: not in the tree; handled in Assumptions (SIM-185).
- OQ 4 keep the never-deleted trigger: SIM-183 keeps it (its plan, Data model).
- Risk "audit count of other members' queue items": **rejected** (optional; comes from memory after the commit, not available inside the audit transaction).

`consult-software-architect.md`:
- R-1 predicate per query, db test per path: **adopted**.
- R-2 own locking select, `lockRow` stays live-only, decision order, Drive only when this call tombstoned: **adopted**, with the decision moved into a pure `src/lib` function (planner rule 6). Order differs slightly: authorisation is checked before "already deleted" so a non-owner gets 404 on a tombstone (Q1).
- R-3 audit meta without the uploader name: **adopted**.
- R-4 response `200 { id }` with no-store: **adopted** (`{ id }` rather than `{ ok: true }` so the UI can match the row).
- R-5 another-org test for Admin and the same sub: **adopted**.
- R-6 jukebox / lounge / other-member item tests: **adopted**.
- R-7 SIM-185 reuses the predicate: **adopted** (Assumptions).
- R-8 no `deleted` field in `MusicTrackDto`: **adopted**.
- OQ 2 member gate: confirmed, `withAuth` runs `memberGate` for every tier (`src/server/http/with-auth.ts:93-96`), so a deactivated uploader gets `member_deactivated` before the handler; no domain check needed.

## Assumptions
- **Built on SIM-183** (plan `READY`, merged before this is implemented): the columns `deleted_at timestamptz null` and
  `deleted_by uuid null`, the both-or-neither check, the unchanged never-deleted trigger, and the partial index
  `music_tracks_org_member_live_idx (org_id, uploaded_by) include (size_bytes) where deleted_at is null`. Its
  obligations for SIM-184 are taken over here: `libraryBytesUsed` gets `and deleted_at is null`, `trackById` and the
  library, lounge and playback queries treat tombstones as not found, playlist entries go in the same transaction, and
  "never undone" is an app rule (no code path clears `deleted_at`; the only update of it is guarded by
  `deleted_at is null`). If SIM-183 lands with different column names, the implementer stops and reports.
- **Member quota (AC 3, second half):** there is no per-member sum in the tree (`grep member_quota src` is empty); it
  is SIM-185's. SIM-185 must write it as `... where org_id = $1 and uploaded_by = $2 and deleted_at is null`, the same
  predicate added to `libraryBytesUsed` here, and own the "delete frees member quota" test. If SIM-185 has merged
  before this is implemented, the implementer adds that test to `library.db.test.ts` and records it in impl-log.
- **Audit action name:** `music.delete` (ticket; the spec's "action `delete`" names the verb, and the codebase prefixes
  music actions: `music.upload`, `music.rename`, `music.hide`). Not a spec conflict.
- **Hidden track of another member, non-Admin caller:** 422 `not_allowed` (spec text "another's: 422"). A non-Admin
  thereby learns that a hidden id exists, which they only know if they saw it before it was hidden. Ming may ask for
  404 at approval; that is a one-line change in the pure rule plus one test.
- **The uploader may delete their own hidden track** ("at any time", OQ-181), and an Admin who is also the uploader is
  simply an Admin.
- **Demoted Admin:** an ex-Admin, now User, may still delete tracks they uploaded as Admin, because ownership is
  `uploaded_by === sub`.
- **Multi-instance:** `syncLounges` / `syncJukeboxes` act on this instance's memory only (same limit as hide); the
  `deleted_at` filters in `factsOf` and `loadJukeboxRoom` are the read-time backstop.
- **An in-flight audio stream** may break when the Drive file goes; accepted (client treats it as a playback error).
- **Release ordering** (SIM-183 plan): do not roll the image back past SIM-184 once tracks are tombstoned.
- **Hotspots** (same batch 2026-12-10-1, all PLANNING now, expect rebases):
  - SIM-185 (member upload) edits `src/server/music/library.ts`, `src/server/music/tracks.ts` (member sum next to
    `libraryBytesUsed`), `music-routes.test.ts` (svc mock list) and `library.db.test.ts` (`insertTrack` helper).
  - SIM-183 appends a `describe("music_tracks tombstone")` block to `tracks.db.test.ts`.
  - SIM-182 (15 MB limit) may touch `src/lib/music/types.ts` and music route tests.
  - SIM-186 / SIM-187 (UI) consume `DELETE /api/music/tracks/[id]` and `200 { id }`.

## Blocking questions
1. **Non-Admin non-owner deleting an already deleted track** (spec says "Deleting a deleted track returns 200" without
   saying for whom; OQ-186 if recorded). Options: 404 `not_found` (deleted is not found for anyone who could not have
   deleted it; reveals nothing about the tombstone), 200 (literal reading, but tells any member the id was a track),
   or 422 `not_allowed` (authorise against the kept row). **Default: 404 `not_found`**; Admin and the original uploader
   get 200 with no change.
2. **Delete response body.** **Default: `200 { "id": "<uuid>" }`** with `Cache-Control: no-store`, identical for a repeat.
   Alternative: `204 No Content`, or the affected room states. Proceed with the default unless Ming says otherwise.

With both defaults accepted, the status becomes `READY` with no plan change.

## Split proposal
None. Estimate: about 140 lines of product code (rule ~25, `deleteTrack` + helper ~80, filters ~10, route ~20, docs)
and about 330 lines of tests; one implement/review cycle.
