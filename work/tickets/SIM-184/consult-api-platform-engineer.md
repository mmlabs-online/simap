## SIM-184 consult: music track delete API

Read-only review. I read the ticket, spec PRE-13 *Delete* and OQ-181 to OQ-185, `src/server/music/*`, the three track route files and the music migration. I did not run any checks.

### Findings

1. **SIM-183 is not in the tree yet.** The only music migration is `db/migrations/20261208170000_music.sql`. `deleted_at` and `deleted_by` appear nowhere in the music code, only in unrelated chat and push code. That migration also has a `before delete` trigger, `music_tracks_never_deleted`, which refuses hard deletes (errcode 55000). The tombstone UPDATE is therefore the only possible delete path, and SIM-184 cannot start until SIM-183 merges.
2. **Where the new code goes.** `setTrackHidden` in `src/server/music/library.ts` is the pattern to copy:
   - `lockRow` takes the row `for update`.
   - `lockJukeboxPlaylists` takes the advisory lock.
   - The playlist entries are deleted with `returning room_id`, then `renumberPlaylists` runs.
   - After the commit, `syncJukeboxes(db, scope, affected)` and `syncLounges(scope, id)` run.
3. **Places that need a deleted filter.** None of these filter `deleted_at` today:
   - `COLS` and the `lockRow` query, so renameTrack and setTrackHidden would act on a tombstone.
   - `listTracks`. It has no deleted filter, and the Admin path also lists hidden tracks.
   - `libraryBytesUsed` in `tracks.ts` (`sum(size_bytes)`).
   - `trackById` in `tracks.ts`, which `getTrackAudio` uses.
   - `lockTrackForPlaylistAdd`, which selects only `hidden`.
   - The lounge add query at `lounge.ts:204`.
   - `factsOf` at `lounge.ts:82`. Its `!r.hidden` test is the read-time backstop that drops queue items, so it must also drop deleted tracks.
   - `playback.ts:62` (`loadJukeboxRoom`), which has `not t.hidden` only.
   - The playlist save path in `playlist.ts` (around lines 56 to 101). I only skimmed it. It must refuse a deleted id with 404, probably through `lockTrackForPlaylistAdd`.
4. **The ticket's file list is too narrow.** It names `library.ts` and the route only. The filters above also touch `tracks.ts`, `lounge.ts` and `playback.ts`. That is still inside the ticket's "every read excludes deleted" criterion, so it does not count as scope creep under R4.
5. **Uploader identity.** `uploaded_by` holds the member's `sub`. The upload insert writes `actorSub`, and `listTracks` joins `m.sub = t.uploaded_by`. The own-upload check is therefore `ctx.sub === uploaded_by`, with no members lookup. This also works for the D86 super-admin, who has no member row. `ctx.tier === "admin"` already covers that grant, as the PATCH and hidden routes show.
6. **Route.** Add `DELETE` to `src/app/api/music/tracks/[id]/route.ts` with `withAuth({ tier: "user" })`, like PATCH:
   - A non-canonical UUID returns 404.
   - The Admin or own-upload decision needs the row, so it belongs in the server function. The route cannot make it before the DB read, unlike PATCH.
   - The server function returns 422 `not_allowed` for a non-owner who is not Admin. The route must not use 403 (R7).
   - The route passes `getDrive` and returns 200 with a small body.
7. **Order of checks.**
   - Lock the row first (including deleted rows), then decide.
   - Already tombstoned: 200, no write, no audit, no sync, no Drive call. This is the idempotent repeat.
   - Otherwise authorise, then run `lockJukeboxPlaylists`.
   - Tombstone with `deleted_at = now()` and `deleted_by = actor`.
   - Delete the playlist entries `returning room_id`, run `renumberPlaylists`, then write the audit row.
8. **Open point: should non-owners get 404 for a deleted track?** The spec says a deleted track is 404 for read, audio GET, rename, hide, show and add. It also says a repeated delete is 200. A repeat by a non-owner of a tombstone is not specified. I recommend 200 only for Admin or the original uploader. Otherwise return 404, so row existence does not leak.
9. **Drive file removal.** `useDrive(drive).deleteFile(fileId)` exists, and `discardFile` is the matching best-effort helper. Two differences:
   - It logs `{ event: "music_drive_orphan", trackId }`. The spec says log by file reference only, with no title and no member. The track id is not the Drive file id, so a new log event is needed that carries `drive_file_id`.
   - It takes `DriveGetter`, so the new function signature needs `drive` added, as `uploadTrack` has.
   - `drive_file_id` has a unique constraint `(org_id, drive_file_id)`. Keep the value on the tombstone.
10. **Audit.** Use `writeAudit` with `action: "music.delete"`, `entity: "music_track"`, `entityId: id`, and meta `{ title, sizeBytes, entriesRemoved, rooms }`. Check `src/server/audit/write.ts` for an action allow-list or length limits. A grep found no registry in `src/server/audit` or `src/lib/audit`, so I expect none.
11. **Signals.**
    - `syncJukeboxes` reconciles only rooms that held the track. It calls `applyReconcile`, which signals on a structural change.
    - `syncLounges` signals only rooms whose queue changed.
    - One `music` signal per room therefore holds as long as the delete calls both and does not add its own signal. A room that is both is not possible, because a lounge is not a jukebox room.
12. **Quota.** `libraryBytesUsed` needs `and deleted_at is null`. `uploadTrack`'s advisory-lock re-check uses the same function, so it is fixed too. The member quota is SIM-178's work and was not found here. Whichever query computes it must apply the same filter. Check for a per-member sum when planning.
13. **Tests the repo pattern calls for.**
    - `src/app/api/music/music-routes.test.ts`: route handler tests.
    - `library.test.ts` and `library.db.test.ts`: server tests.
    - `lounge.db.test.ts`, `playback.db.test.ts` and `playlist.db.test.ts`: deleted-track exclusion.
    - `scripts/schema-check.mjs` already covers music, but SIM-183 owns that.

### Recommendations (by acceptance criterion)

- **AC1 (who may delete):** `deleteTrack(db, drive, scope, actorSub, isAdmin, id)` returns the existing `LibraryResult`. Add a `not_allowed` 422 refusal to `LibraryRefusal`. Admin or `uploaded_by === actorSub` passes. Another org's id is 404, which `orgQuery` scoping already gives (R6).
- **AC2 (gone from playlists and queues):** reuse the hide sequence from finding 2. Also add the deleted filters from finding 3, so a stale in-memory queue item is dropped by the read-time backstop.
- **AC3 (quota and Drive):** apply the filter in `libraryBytesUsed`. Call the best-effort Drive delete after the commit, in a try/catch that never throws. Delete the Drive file only when this call actually performed the tombstone.
- **AC4 (404 on reads):** add `deleted_at is null` to the queries in finding 3. The cheapest way to make rename and hide return 404 on a tombstone is for `lockRow` to return null for tombstoned rows. The delete function then needs its own locking select that includes them, for the idempotent 200.
- **AC5 (idempotent, R7):** auth refusals come only from `withAuth`. Every domain refusal happens before any write. The DELETE route does no work between the wrapper and the server call that could fail late.
- **AC6 (audit):** write the audit row inside the same transaction as the tombstone.
- **R2 (migration):** if SIM-183 does not already do it, add `deleted_at is null` partial indexes (not required). Do not add a migration in SIM-184 beyond SIM-183's, since the ticket has none.

### Risks

- **Ordering with the SIM-183 expand/contract rule.** Old images that do not know `deleted_at` would still count tombstoned rows in quota. This is acceptable during a rolling deploy but worth a note. Merge SIM-183 and SIM-184 close together.
- **Lock order.** Same as hide: track row, then advisory lock, then playlist rows. The delete must take them in that order. A reordering would deadlock against playlist edits and lounge add.
- **Lounge add race.** The lounge add takes `for share` on the track row. A concurrent delete blocks on it and then adds nothing, because the tombstone check reads `deleted_at` after the lock. The check must therefore be in the same `for share` query.
- **Drive removal.** A crash after the commit leaves an orphan file. The spec accepts this for v1, with no retry. The log line must carry the file reference only, with no title and no member name (privacy).
- **Own delete drops other members' queue items.** This is the accepted exception to OQ-157, recorded in the ticket. The audit meta should keep the count of other-member items removed. That count comes from the in-memory queue, not the DB, so it is optional.
- **In-memory state.** A multi-instance deployment would miss `syncLounges` on other instances. The existing hide path has the same limit. The read-time backstop with the `deleted_at` filter covers it, which is another reason to add the filter in `factsOf`.

### Open questions

1. Should a non-Admin, non-owner repeat of delete on a tombstoned track return 404 or 200? My recommendation is 404 (finding 8). The spec is silent.
2. Is the per-member quota query (SIM-178 or its successor) already in the tree? I did not find it. If it exists, it needs the same deleted filter, and the ticket's "member quota" criterion cannot be tested without it.
3. Should `listTracks`, for an Admin, ever show tombstones? The spec says no ("never shown"). Confirm that SIM-183 does not add a DTO field.
4. Does SIM-183's migration also change or drop the `music_tracks_never_deleted` trigger? It should keep it.

Relevant files:
- /home/user/simap/work/tickets/SIM-184/ticket.md
- /home/user/simap/src/server/music/library.ts
- /home/user/simap/src/server/music/tracks.ts
- /home/user/simap/src/server/music/lounge.ts
- /home/user/simap/src/server/music/playback.ts
- /home/user/simap/src/server/music/playlist.ts
- /home/user/simap/src/app/api/music/tracks/[id]/route.ts
- /home/user/simap/src/app/api/music/tracks/[id]/audio/route.ts
- /home/user/simap/db/migrations/20261208170000_music.sql
