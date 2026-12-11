## Summary
SIM-184 can be built mostly by reusing the existing hide path in `/home/user/simap/src/server/music/library.ts`. The real risk is not the delete itself but the six read paths that have to start ignoring tombstoned rows. If any one is missed, the "deleted track is 404 everywhere" and quota criteria fail without any error. SIM-183 is not merged yet (no `deleted_at` on `music_tracks` in `db/migrations/20261208170000_music.sql`), so SIM-184 must not start implementing until it lands.

## Findings
1. **The hide path is the right base.** `setTrackHidden` already does, in order: lock the row (`lockRow`, `for update`), then the advisory lock (`lockJukeboxPlaylists`), then delete the playlist entries, then `renumberPlaylists`. After the commit it runs `syncJukeboxes(affected)` and `syncLounges(scope, id)`. Delete can follow the same steps, writing `deleted_at`/`deleted_by` instead of `hidden`.
2. **Reads that must exclude tombstones.** Each currently filters only by `org_id` (and sometimes `hidden`):
   - `tracks.ts` `libraryBytesUsed`: org 1 GB sum. Used by `listTracks` and by both upload limit checks.
   - `tracks.ts` `trackById`: used by `getTrackAudio`. The 404 must happen before the ETag/304 check, which already holds once `trackById` filters.
   - `library.ts` `listTracks`.
   - `library.ts` `lockRow`: used by rename and hide/show, which must answer 404 on a deleted track.
   - `library.ts` `lockTrackForPlaylistAdd`: playlist add.
   - `lounge.ts:204` `addToLounge` track select: queue add.
   - `lounge.ts:82` `factsOf`: the queue's read-time safety net. **Easy to miss.** Today it drops only hidden tracks, so if `syncLounges` fails, a deleted track stays in the queue.
   - `playback.ts:62-66` `loadJukeboxRoom` join: safe in practice because the entries are deleted in the same transaction, but worth filtering as a defensive measure.
3. **The never-delete trigger is unaffected.** A tombstone is an UPDATE, so `music_tracks_never_deleted_trg` stays. The doc comments in `library.ts` (lines 222, 280-284: "OQ-154 never deleted") become wrong and need updating.
4. **Concurrency holds with the existing lock order.** Both adds re-read the row after the delete's row lock is released (Postgres re-checks the latest row version on a locking select):
   - `lockTrackForPlaylistAdd` (`for share`) sees `deleted_at` and returns 404, as long as it reads `deleted_at` in that same locking select.
   - `addToLounge` runs inside the room task; `syncLounges` queues on the same room key, so an add that commits first is removed afterwards.
   - Delete only lowers the quota sum, so it does not need the per-org `simap.music:` upload lock. A racing upload sees the larger old sum and refuses conservatively. There is no lock cycle with upload (advisory lock then insert) versus delete (row lock then jukebox lock).
5. **The R7 shape matches the existing routes.** The `[id]/route.ts` PATCH and `hidden/route.ts` use `withAuth(..., { tier: "user" })` and turn a non-Admin into a domain 422. For delete, the non-Admin check needs `uploaded_by` from the database, so the 422 `not_allowed` must come from the server function under the row lock, not from the route. That is still a domain code, so R7 is satisfied. `ctx.sub` compared to `uploaded_by` works because both are subject claims; the D86 grant has `tier === "admin"`.
6. **Drive removal.** `discardFile` (`useDrive(drive).deleteFile`, logs `{event:"music_drive_orphan", trackId}`) already fits "best effort, file reference only". The tombstone keeps `drive_file_id`, so the track id is enough for a later clean-up. Get the Drive handle the same way the audio route does (`getDrive`).
7. **Signals.** `syncLounges` signals once per changed room, and `syncJukeboxes` signals through `applyReconcile` only when the structure changes. A room is either a lounge or a jukebox, and marking a room as a lounge stops its jukebox (the stored state becomes `stopped`, so `syncJukeboxes` returns early). That makes one signal per room in practice.

## Recommendations
- **R-1 (AC "404 everywhere", AC quota).** Add `deleted_at is null` to every query in Finding 2. Put the predicate next to the queries rather than in a shared helper; that matches the codebase's hand-written SQL (D2) and is easier to review. Add a db test per path: list, audio, audio with `If-None-Match`, rename, hide, show, playlist add, lounge add, the `factsOf` safety net, and `usedBytes`.
- **R-2 (AC repeat delete is 200).** Add a new `deleteTrack(db, drive, scope, actor: {sub, isAdmin}, id)` in `library.ts`, with its own locking select that returns `deleted_at`, instead of reusing `lockRow`. That keeps `lockRow` as "live rows only" for rename/hide/show. Order inside the transaction:
  1. No row: 404.
  2. Not Admin and `uploaded_by <> sub`: 422 `not_allowed`.
  3. Already deleted: 200, no write, no audit, no Drive call.
  4. `lockJukeboxPlaylists`, then tombstone, then delete the entries, renumber and write the audit row.

  After the commit, call `syncJukeboxes(affected)`, then `syncLounges`, then the best-effort Drive delete. The Drive delete runs only when this call did the tombstone, so a re-sent delete never touches Drive.
- **R-3 (AC audit).** Action `music.delete`, entity `music_track`, entityId = the track id. Meta `{ title, sizeBytes, entriesRemoved, rooms, own: boolean }`. The spec allows title in meta (PRE-13); do not add the uploader's name.
- **R-4 (R7, OQ-185).** In the route, check in this order: canonical UUID check (404), then pool (503), then the server function. No body. Return `200 { ok: true }` (or `{ id }`) with `Cache-Control: no-store`. Never let a Drive failure change the status.
- **R-5 (AC 404 for another org).** Every query goes through `orgQuery(scope)`. Add a test that deletes another org's track id as both Admin and the uploader's own sub and expects 404, not 422.
- **R-6 (AC moves on + signal).** Reuse `syncJukeboxes` and `syncLounges` unchanged. Write tests for:
  - a jukebox playing the track moves on and signals;
  - a lounge whose head is the track moves to the next item;
  - another member's queue item of the track is removed (the accepted OQ-181 exception).
- **R-7 (coordination).** SIM-185's member quota sum must use the same `deleted_at is null` predicate. Note in the handoff that `libraryBytesUsed` changed here, so SIM-185 should follow its pattern (the ticket already says "deleted not").
- **R-8.** Do not add a `deleted` field to `MusicTrackDto`. Tombstones are never returned.

## Risks
- **Missing a read path (high).** The `factsOf` safety net and the `lounge.ts` add select live outside `library.ts`/`tracks.ts`, which are the files the ticket names. A grep for `music_tracks` across `src/server` should be part of the plan and the review.
- **Drive deleted mid-stream.** An in-flight audio GET may fail partway. That is acceptable, but the client (SIM-186/187) should treat it like any other playback error.
- **Unknown commit outcome.** If the COMMIT itself fails or its result is unknown, the Drive delete must not run, the same rule as upload's `inserted` flag. Only call Drive after `withTx` resolves.
- **Shared playlist code.** Reusing `lockJukeboxPlaylists`/`renumberPlaylists` couples delete to the playlist code's lock order (SIM-157/160/164). Keep the "row lock, then advisory lock, then entries" order exactly.
- **Two signals for one room (low).** A room that is both a lounge and has a not-stopped jukebox state could get two signals. In practice the mark stops the jukebox; mention it in the tests rather than adding code.

## Open questions
1. **Non-owner re-delete of an already deleted track.** Return 404 `not_found` (deleted is "not found" for anyone who could not have deleted it) or 422 `not_allowed` (authorise against the kept row)? I recommend 404: it matches "a deleted track is 404 for every read" and exposes nothing about the tombstone. The spec only fixes 200 for the repeat; planner/PM to confirm (the next free OQ number is OQ-186).
2. **Uploader no longer active but still has a token.** OQ-181 says "while an active member". This relies on `withAuth`'s member gate (`member_deactivated`) running before the handler; confirm the gate covers `tier: "user"` routes. No extra check is needed in the domain code.
3. **Response body for DELETE.** `{ ok: true }` or the room states touched? I recommend the minimal body; the UI refetches the library and reacts to `music` signals.

Files: `/home/user/simap/src/server/music/library.ts`, `/home/user/simap/src/server/music/tracks.ts`, `/home/user/simap/src/server/music/lounge.ts` (lines 82, 204), `/home/user/simap/src/server/music/playback.ts` (lines 62-66, 206-229), `/home/user/simap/src/app/api/music/tracks/[id]/route.ts`, `/home/user/simap/db/migrations/20261208170000_music.sql`, `/home/user/simap/docs/spec-v1.md` (PRE-13 Delete, lines 1849-1859; OQ-181/182/185, lines 3054-3079).
