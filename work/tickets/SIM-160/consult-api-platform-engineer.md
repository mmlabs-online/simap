# SIM-160 consult (API contract and lounge queue) — api-platform-engineer

Read-only. No files were changed.

## Findings (what the code does today)

1. **Jukebox core, `src/server/music/playback.ts`.**
   - `PlaybackDeps = {store, queue, now}` is shared through `globalThis.__simapPlayback`. `store` is a `Map<"org:room", Playback>` and `queue` is a per-key in-process mutex (`createRoomQueue`). `keyOf(org, room)` is exported.
   - `Playback` (`src/lib/music/playback.ts`) is jukebox-specific. It loops a playlist and keeps a `list` snapshot, and its `reconcile` stops when `!hasJukebox`. A one-shot FIFO that consumes items does not fit it. Reuse the plumbing, not the state type.
   - Signal pattern: `signalRoomLocal(org, room, "music")` fires only on structural change. A plain track end never signals, because clients compute it.
   - Post-commit pattern: `editPlaylist` and `setTrackHidden` commit the DB first, then call `deps.queue.run(...)`. Nothing awaits `queue.run` while holding DB locks. This is the invariant to keep.
2. **Read DTO, `src/lib/music/types.ts`.**
   - `MusicStateDto.source` is the literal `"jukebox"`. It has no queue field and no lounge flag.
   - `GET /api/rooms/[id]/music` goes through `readMusic`, which uses `loadJukeboxRoom`. That function filters hidden tracks in SQL and checks `visibleRoomSql(tier)`.
3. **Lock order, SIM-164.** The comments in `library.ts:226` and `playlist.ts:30` say: track row, then `simap.jukebox:<org>` advisory lock (`lockJukeboxPlaylists`), then room, then `jukebox_playlist_entries`.
   - `lockTrackForPlaylistAdd` (`library.ts:281`) takes the track row `for share`. It returns 404 for an unknown or other-org track and 422 `track_hidden` for a hidden one.
   - Hide takes the track row `for update`, then the advisory lock. Its sync afterwards (`syncJukeboxes`) only covers rooms where playlist entries were deleted. It does not touch lounge queues.
   - `rooms.ts:229` and `deactivateMember` order locks as member row first, then room. A lounge add that locks member `for share` before room is therefore consistent, and it does not clash with track-then-advisory-then-room.
4. **Check-in check.** `emotes.ts:50-74` is the template. `PRESENCE_FROM` plus `activeWhere(today)` with `workDateUtc7(now)`, and `members.status='active'` looked up by `sub`.
   - The super-admin has no member row. Emotes returns 409 `not_checked_in` for that case. PRE-15 instead says 422 `not_allowed`.
5. **Room setting.**
   - `rooms.music_lounge` exists (migration `20261208170000_music.sql`), but no server code reads or writes it yet.
   - `updateRoom` (`rooms.ts:143`) uses the fixed `COLUMNS = [code, name, description, floor]`. It takes the room `for update`, writes `room.update` audit with `meta.fields`, and returns `loadRoom`.
6. **Conflict between the ticket and ROO-01.** `PATCH /api/rooms/[id]` is `withAuth(..., {tier: "admin"})`, which matches ROO-01 (Admin only). A Manager therefore already gets 403 `forbidden` from the wrapper, before the handler runs. The AC "Manager gets 422 `not_allowed`" cannot be met on this route as it stands.
7. **Other places that need a hook.**
   - Disable: `rooms/disable.ts:213` calls `stopJukebox` after commit.
   - Delete: `rooms/rooms.ts:318` calls `dropJukebox` after commit.
   - Deactivation: `members/manage.ts` `deactivateMember` (line 371) and the second caller of `deactivateLocked` (line 560) have no music hook.
8. **Error codes.** `src/lib/api/error.ts` has `track_hidden`, `not_checked_in`, `not_checked_in_here` and `room_disabled`. It lacks `not_a_lounge`, `queue_limit`, `queue_full` and `already_queued`. `not_allowed` is presumably present, since `control.ts` uses it. The UI copy map in `src/ui/copy/api.ts` probably needs an entry for each new code. Check whether a test enforces that.

## Recommendations

### Routes (all `withAuth` with `tier: "user"`, `dynamic = "force-dynamic"`, `Cache-Control: no-store`)

- `POST /api/rooms/[id]/music/queue` with body `{trackId}`. Reuse `validatePlaylistAddBody`. It returns the room's full `MusicStateDto`, with the same status convention as the playlist POST.
- `DELETE /api/rooms/[id]/music/queue/[itemId]`. It returns the `MusicStateDto` with 200.
- The existing `GET .../music` returns the lounge state when the room is a lounge.
- **Check order (R7).**
  1. Wrapper.
  2. Admin check for DELETE only (non-Admin gets 422 `not_allowed` before any DB or memory access, as in `control.ts`).
  3. `isCanonicalUuid` for room and item (404 `not_found`).
  4. Body (400 `invalid_request`).
  5. Pool (503).
  6. Domain.
  - Every refusal happens before any memory write. The memory write is the last step, so no 401/403 can come after a side effect.
- **Remove by queue item id, not track id.** Give each item a random UUID at add time. A stale or re-sent DELETE then cannot remove a track that someone else re-added. An unknown or gone item id returns 200 with no signal.
- **Add refusal order (document it and test it).**
  1. Room not visible: 404.
  2. `access === "super_admin"` or no active member row: 422 `not_allowed`.
  3. Room not a lounge: 409 `not_a_lounge`.
  4. Room disabled: existing 422 `room_disabled`.
  5. No active check-in: 409 `not_checked_in`.
  6. Checked in elsewhere: 422 `not_checked_in_here`.
  7. Track not in the org: 404 `not_found`.
  8. Track hidden: 422 `track_hidden`.
  9. Track already pending: 409 `already_queued`.
  10. Member already has 10 pending: 409 `queue_limit`.
  11. Queue already has 50: 409 `queue_full`.
  - `already_queued` goes first so a re-sent add is harmless. `queue_limit` goes before `queue_full` because it is the more actionable message.
  - Add the four new codes to `API_ERROR_CODES` and to the UI copy map.
- **Add transaction.** Wrap the whole add in `deps.queue.run(keyOf(org, room), ...)`, with the DB transaction inside it.
  - The transaction locks, in order: track `for share` (via `lockTrackForPlaylistAdd`), then member row `for share`, then room `for share`. It then reads presence, and the transaction commits. Only then does the pure in-memory mutation run, still inside the same `queue.run` task.
  - The advisory `simap.jukebox` lock is not needed, because lounge add does not touch `jukebox_playlist_entries`. Taking it would serialise every playlist edit in the org for nothing. State this in the plan, and extend the lock-order comment in `library.ts` and `playlist.ts` with "lounge add: track, member, room; no advisory lock".
  - **Hide race.** Hide cannot commit while the add holds the track share lock. The hide's post-commit sweep calls `queue.run` for that room, which was already taken by the add task, so the sweep runs after the item lands and removes it. Nothing awaits `queue.run` while holding a DB lock, so there is no deadlock.
  - Also filter hidden tracks at read time as a backstop, as the jukebox does.
- **Room setting.** Choose one of these. I recommend the first.
  - **(a)** Keep `PATCH` Admin-only and add `musicLounge: boolean` to `RoomPatchValue`, `validateRoomPatch`, `COLUMNS`, `RoomDto` and `loadRoom`. A Manager then gets 403 `forbidden` from the wrapper. Ask Ming to amend the AC wording, because it conflicts with ROO-01.
  - **(b)** Add a dedicated `PUT /api/rooms/[id]/music/lounge` with `{enabled}` and `tier: "user"` plus an in-handler `atLeast(admin)` check that returns 422 `not_allowed`. This meets the AC literally, but the dialog then saves in two non-atomic calls.
  - Whichever you pick:
    - Audit the change (`room.update` with `musicLounge` in `meta.fields` plus from/to, or a distinct `room.music_lounge`).
    - Take `lockRoom`, which is `for update`.
    - After commit, if the value changed: clear the queue, stop the jukebox via `stopJukebox`, and send one `music` signal.
    - An unchanged value does no clear and no signal.

### Reuse of the playback core

- Add a pure `src/lib/music/lounge.ts` with unit tests for each function:
  - **Items.** The state is `{workDate, startedAtMs, items: [{id, trackId, durationMs, memberId, addedAtMs}]}`, with the head as the playing item.
  - **`advance(now)`.** Drop ended heads with `startedAt += head.duration`, so the clock stays exact with no drift. An empty queue is silent.
  - **Add.** It plans the add and returns the refusal code. When the queue is empty, `startedAt = now`.
  - **Remove.** Removing the head restarts the next item at `now`.
  - **Bulk trims.** Remove by member id, and remove by track ids.
  - **Rollover.** If `workDate !== workDateUtc7(now)`, treat the queue as empty on read and signal once.
- **Server module.** `src/server/music/lounge.ts` uses the same `PlaybackDeps` (mutex and clock). Add an optional `lounge` store, `Map` keyed `org:room`, with `??=` initialisation. Existing test deps and a hot-reloaded `globalThis` object then still work. Delete empty entries so the Map cannot leak.
- **Read DTO (additive).** Widen `MusicStateDto.source` to `"jukebox" | "lounge"`.
  - Add `queue: LoungeItemDto[]`, empty for a jukebox room. Each item is `{id, trackId, title, artist, durationMs, addedBy: {memberId, name}}`.
  - The queue includes the head at index 0, and `track` equals the head. Say so explicitly for SIM-161.
  - Add `lounge: boolean`. For a lounge room, `playlist: []`, status is `playing` or `stopped`, never `paused`, and `startedAtMs` is set.
  - Resolve names at read time with a members join, because deactivated adders' items are already gone.
  - Check that `MusicView` and its tests still typecheck with the widened `source`.
- **Jukebox silent in a lounge.** Add `and not r.music_lounge` to the `has_jukebox` predicate in `loadJukeboxRoom`. Reconcile then stops it with a signal, and Admin controls return 409 `no_jukebox`. Keep playlist editing working off the placed-fixture fact, because the playlist is kept. `readMusic` branches on the lounge flag.
- **Hooks (each uses `queue.run`, runs after commit, and signals only if something changed).**
  - Disable: clear the queue.
  - Delete: drop the queue.
  - `deactivateMember` and the line-560 path: trim that member's items.
  - `setTrackHidden`: sweep the org's lounge queues for that track. This needs an org-prefix scan of the lounge store.
  - Day rollover: lazy, on read or write.
  - `markMemberRemoved` and any other path that makes a member inactive need the same trim. Check them.
- **No audit rows for queue add or remove** (PRE-15). Logging is limited to event names. Never log a member plus track pair.

### Tests

- Unit tests for `lounge.ts`: FIFO, exact lazy advance across several ended items, limits, duplicates, rollover, removing the head.
- Route tests for every refusal code and the auth ordering. Add a super-admin case, a Manager and User DELETE case giving 422, and a remove-gone-item case giving 200.
- DB tests for the add versus hide race and for the lounge toggle.

## Risks

- **Cross-process or restart behaviour.** Single instance only. A restart loses the queue, which is accepted (D174).
- **Memory write after commit.** If the process dies between commit and memory write, nothing is lost beyond what a restart loses. There are no DB rows to orphan.
- **Hide sweep gaps.** A missed hook (an inactive-member path or the hide sweep) leaves a hidden or inactive item queued. The read-time filter covers hidden tracks. Add an active-member filter at read as well, or accept the gap.
- **Widening `source`.** It could break strict UI switches.
- **Mutex held across DB I/O.** The add holds the room mutex while waiting for DB locks. That only delays reads of that room. No path takes DB locks and then waits on `queue.run`, so there is no cycle. Keep it that way in review.
- **The 422 `not_allowed` AC.** It cannot be satisfied on `PATCH` without breaking ROO-01 (see option (b)).

## Open questions (for Ming or the planner)

1. Room setting: option (a), amend the AC so a Manager gets 403 `forbidden`, or option (b), a dedicated route that gives 422 `not_allowed`?
2. Does the currently playing item count toward "10 pending per member" and "already_queued"? I recommend yes: the head is still in the queue until it ends.
3. Remove addressing by queue item id (recommended) versus track id. Remove on a non-lounge room: 409 `not_a_lounge`. Remove on a disabled lounge: 200 as a gone item.
4. Order between `not_a_lounge` and `not_checked_in`. I recommend lounge first, as listed above.
5. Should a lounge room's Admin playlist edits stay allowed while it is a lounge? I recommend yes.

Relevant files: `src/server/music/playback.ts`, `src/server/music/playback-store.ts`, `src/lib/music/playback.ts`, `src/lib/music/types.ts`, `src/server/music/library.ts`, `src/server/music/playlist.ts`, `src/server/emotes/emotes.ts`, `src/server/rooms/rooms.ts`, `src/server/rooms/disable.ts`, `src/server/members/manage.ts`, `src/app/api/rooms/[id]/route.ts`, `src/app/api/rooms/[id]/music/control.ts`, `src/lib/api/error.ts`, `docs/spec-v1.md` (PRE-15 at line 1798).
