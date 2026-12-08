# Consult — api-platform-engineer — SIM-157

SIM-157 API contract consult (read-only). I read the ticket, spec PRE-13/PRE-14, library.ts, the emote/emotes/disable routes, emotes.ts, the jukebox_playlist_entries migration, and the signal kinds. I did not read src/server/rooms/disable.ts or rooms.ts beyond grepping their exports, and I did not read the layout save path or the hub.

## Findings
- **Room routes today.** Handlers are `withAuth<{id:string}>`, with `isCanonicalUuid(id)` else 404 `not_found`, then `getPool()` else 503 `unavailable`. They return `Response.json(value, {headers: {"Cache-Control":"no-store"}})` and map domain refusals with `apiError(r.status, r.code)`. Reads use `{tier:"user"}`.
  - `disable/route.ts` uses `{tier:"manager"}` and checks `atLeast(ctx.tier,"admin")` first, returning 422 `not_allowed`, before any DB access. That is the pattern for Admin-only music writes. The D86 super-admin grant is already folded into `ctx.tier`.
  - `emotes/route.ts` and `emotes.ts` show the cross-org and visibility pattern. A room query scoped by org plus `visibleRoomSql` returns 404 `not_found` for another org's room or a room the member cannot see.
  - `emotes.ts` keeps its in-memory state in a store under `src/server/realtime/*`, with a `getX()` singleton. Domain functions take `deps = getX()` for tests and call `signalRoomLocal(orgId, roomId, kind)` after the change. Mirror this for the jukebox.
- **Signal kinds.** `ROOM_SIGNAL_KINDS` in `src/lib/realtime/signal.ts:4` is `["presence","chat","positions","emotes"]`. Add `"music"`.
  - The client dispatch in `src/ui/checkin/useRoomEvents.ts` is an if/else per kind. It needs an `onMusic` handler, but that belongs to SIM-158. Check that adding the kind does not break the exhaustive `hub`/`stream`/`notify` code or their tests.
- **Library code (SIM-153, SIM-154).**
  - `lockTrackForPlaylistAdd(c, scope, id)` already exists for this ticket. It takes `for share` on the track row and returns 404 `not_found` for an unknown, other-org or non-UUID track, and 422 `track_hidden` for a hidden one. `track_hidden` is already in `src/lib/api/error.ts:121`.
  - Lock order is documented: lock the `music_tracks` row before any `jukebox_playlist_entries` row.
  - `setTrackHidden` deletes playlist entries in every room and renumbers them densely, but it does not touch playback state. That gap is a SIM-157 requirement (PRE-13: a source playing a hidden track "moves on to its next track").
  - The schema has primary key `(org_id, room_id, track_id)`, which enforces "no duplicates". Position is 0..99 and unique per room (deferrable, immediate), which enforces the 100 cap. A reorder must be a single `UPDATE ... set position = ...`, or run `set constraints ... deferred` first.
  - `no_jukebox` and `playlist_empty` are not yet in `src/lib/api/error.ts` or `src/ui/copy/api.ts`. `jukebox_limit` already exists.
- **Jukebox detection.** `no_jukebox` needs a "room has a placed jukebox" check. The layout validator uses `JUKEBOX_KEY` from `src/lib/sprites/jukebox`. I did not find how layout rows are stored, so the plan must locate the placed-fixture query.

## Recommendations
Resources under `src/app/api/rooms/[id]/music/`:

| Method | Path | Tier | Behaviour |
|---|---|---|---|
| GET | `/music` | user | Read state. |
| POST | `/music/play` | Admin | Play. |
| POST | `/music/pause` | Admin | Pause. |
| POST | `/music/skip` | Admin | Skip; body `{trackId}`. |
| POST | `/music/pick` | Admin | Pick; body `{trackId}`. |
| POST | `/music/playlist` | Admin | Add; body `{trackId}`. |
| DELETE | `/music/playlist/[trackId]` | Admin | Remove. |
| PUT | `/music/playlist/order` | Admin | Reorder; body `{trackIds:[...]}`. |

- **Reorder semantics.** Prefer a full ordered list that must be an exact permutation of the current entries. A mismatch is 409 `playlist_changed`, or a no-op; add the code to `error.ts`. This keeps reorder idempotent and safe against concurrent edits.
- **Playlist reads.** Put the playlist inside the GET body (same call as state) so every member sees it ("panel for every member"). Do not add a separate GET.
- **Auth order for writes (R7).** Use `withAuth` `{tier:"manager"}` with an Admin check first, as `disable` does, so the 422 `not_allowed` comes before any DB or memory access. Then run this order:
  1. Validate the id (404).
  2. Validate the body (400 `invalid_request`).
  3. Check the room is in the org (404).
  4. Check a jukebox is placed (409 `no_jukebox`).
  5. Check the playlist is non-empty for play (409 `playlist_empty`).
  6. Do the change.
  7. Audit playlist edits only.
  8. Signal after commit.
  - A 404 for another org's room and a 422 for a Manager must not leak existence. The Admin check precedes the room lookup, matching `disable`.
- **Idempotency.**
  - `play` while playing and `pause` while paused: 200, same body as a read, no signal.
  - `skip` and `pick` carry `{trackId}`, the track the Admin saw as current for skip, and the target for pick. If `trackId` is not the current track, the skip is a no-op. For pick, a no-op happens when the target is already current. State this explicitly in the plan, because the spec says pick "names the track the Admin saw as current".
  - Ticket ambiguity: for pick, naming the target as the "saw current" track does not give you the target. The plan probably needs `{currentTrackId, trackId}` for pick. Raise this with Ming/PM.
  - The no-op must return the live state (200) and send no signal ("every change sends one signal").
  - Pick of a track not in the playlist: 404 `not_found` or 422. Choose one and test it.
  - Order the checks so that a skip naming a stale track on a stopped or empty source is still 200, not 409.
- **Read shape (GET `/music`).**
  ```
  { roomId, source:"jukebox", serverTime: <epoch ms or ISO>,
    state: "stopped"|"playing"|"paused",
    track: {id,title,artist,durationMs} | null,
    startedAt: <same unit as serverTime> | null,
    pausedOffsetMs: number | null,
    playlist: [{trackId,title,artist,durationMs,hidden:false}...] }
  ```
  - Use one time unit throughout. Emotes and chat conventions should decide ISO versus ms; check them. Epoch ms is simpler for skew correction.
  - Clients compute `offset = (serverTime - startedAt)` using the read's `serverTime`. Return `startedAt` already normalized: after lazily advancing past ended tracks, `startedAt` is the start of the current loop pass of the current track, not the original play time.
  - Add `nextEndsAt` or `remainingMs` as an optional convenience, so clients can re-read at track end without recomputing.
  - Return 200 with `state:"stopped"` and `track:null` when there is no jukebox or no state. Do not return 409 on read, so viewers do not error. If you prefer `no_jukebox`, document it.
  - Use `Cache-Control: no-store`, and `serverTime` from the same clock as the state.
- **Lazy advance (pure function).** Make it deterministic for a given `(playlist, state, now)`, in `src/lib/music/` or `src/server/music/playback.ts`, and unit-test it.
  - Apply it on every read and write.
  - Loop by total playlist duration modulo, so a long idle does not loop per track.
  - A write that advances emits no extra signal.
  - A clock that goes backwards must not produce a negative offset (clamp to 0).
  - A single-track playlist loops.
  - The advanced state must be persisted in memory on read, or recomputed identically. Pick one so skip's "current" matches what readers saw.
- **State store.** `Map` keyed `orgId:roomId`, with a `getJukebox()` singleton like `getEmotes()` and an injectable clock. Store `trackId` (not an index), so reordering and removal are handled. On removal of the playing entry, advance to the next entry by old position. After a restart or stop, "play" resumes the "entry that was current, else first, at its start".
  - Because state is cleared on stop, the "was current" memory needs either keeping `trackId` with a `stopped` state (cleared only on restart) or accepting the first-entry fallback. The spec wording ("play after a stop starts the entry that was current") implies keeping the current track id in a stopped state. Decide this in the plan.
- **Playlist edit hooks.** Removing or reordering a playlist entry that changes the current track must update memory and signal.
  - `setTrackHidden` (library.ts) must call into the playback module after commit (an extra signal per affected room). Note that `library.ts` would then import the playback module; keep that dependency one-way. The hide route may be a better place to do it.
  - Playlist add and remove run in a transaction with `lockTrackForPlaylistAdd` first, then entries. The 101st add returns 409 `playlist_full`, which is a new code. A duplicate add is 200 no-op, or 409 `already_in_playlist`. Prefer a 200 no-op for idempotency consistency, and decide this explicitly. A hidden track is 422 `track_hidden`. Add to the audit: `jukebox.playlist_add`, `jukebox.playlist_remove` and `jukebox.playlist_reorder`, via `writeAudit`. No audit for play, pause, skip or pick (OQ-164).
- **Stops (signal after commit).**
  - Disable (`src/server/rooms/disable.ts`), delete (`rooms.ts`), a layout save without the jukebox (layout route), and restart (implicit).
  - Clear and signal only after the DB commit succeeds. Signal only if state existed, to avoid noise.
  - On delete, entries cascade with the room.
  - Layout save: test both the "jukebox removed" and the "jukebox moved, same room" cases; the move must not stop playback.
  - Add `stopJukebox(org, room)` as the single entry point.
- **Error codes.** Add `no_jukebox`, `playlist_empty`, `playlist_full` and any `playlist_changed` to `src/lib/api/error.ts` and the `src/ui/copy/api.ts` copy. All domain refusals are 409/422, never 401/403.
- **Tests.** Route tests per refusal code (Admin, Manager, User, another org's room 404, no jukebox, empty playlist). Idempotency (double play, double pause, stale skip and pick, with no signal on a no-op). Lazy advance across loop boundaries with a fake clock. Disable, delete and layout hooks. Hide-while-playing. Add `.db.test.ts` for playlist add, remove and reorder, including the 100-entry cap and the deferrable position key.

## Risks
- Single-instance memory means a restart stops playback. This is accepted in the spec (§8); document it in the plan.
- A signal sent before the commit can make viewers read stale state. Always signal after the commit.
- Concurrent playlist edits against the position unique key: serialise with `select ... for update` on the playlist rows, or an advisory lock per room (a pattern in `library.ts`: `LOCK`), but respect the music_tracks-before-entries lock order.
- The read path mutates memory (lazy advance) while writes are concurrent. Node is single-threaded, so keep each read-modify-write synchronous with no `await` between them.
- Hide vs. playback consistency (above) is easy to miss.
- `apiFetch` re-sends once on 401/403 (R7). Because play and pause are idempotent, a repeat is safe. A late 401/403 after a write is forbidden, so keep the wrapper check first.
- Exhaustive switches over `ROOM_SIGNAL_KINDS` in the hub and UI may break at compile time when "music" is added.

## Open questions
1. Pick body: `{trackId}` alone, or `{expectedTrackId, trackId}`? The spec's idempotency wording for pick is ambiguous.
2. Duplicate playlist add: 200 no-op, or 409?
3. Is `startedAt` after the lazy advance the start of the current pass? (I recommend yes.)
4. Does a stopped jukebox remember the current track? (This is needed for "play after a stop starts the entry that was current".)
5. Does GET return a stopped payload when no jukebox is placed, or 409 `no_jukebox`? (I recommend a stopped payload.)
6. Time unit: ISO versus epoch ms. Match the existing chat and emotes DTO conventions; I did not verify them.
7. Where is "placed jukebox" determined for a room (layout tables)? I did not trace it.
8. Reorder payload: the full list, or a move operation (`{trackId, position}`)?

Files: work/tickets/SIM-157/ticket.md, src/server/music/library.ts, src/app/api/rooms/[id]/disable/route.ts, src/app/api/rooms/[id]/emotes/route.ts, src/server/emotes/emotes.ts, src/lib/realtime/signal.ts, src/lib/api/error.ts, db/migrations/20261208170000_music.sql.
