# SIM-157 consult: software-architect

## Findings

**Prior art for in-memory state (PRE-09 / PRE-11)**
- `src/server/realtime/positions.ts` and `src/server/realtime/emotes.ts` use the same pattern:
  - a `createXStore({ now })` factory with a pure, injectable clock;
  - one `Map` per process keyed `` `${org}:${room}` `` (the org id comes first, R6);
  - a lazy singleton on `globalThis.__simapX` through `getX()`, which survives dev HMR, and a restart empties it.
  - Positions also has a `clearRoom(org, room)` method, but no production code calls it. Positions are invalidated lazily on read (work date, presence row, layout grid key). Explicit clears only happen in `clearAndSignal` (`src/server/positions/positions.ts:83-87`), which signals only when an entry was actually removed.
- The domain functions take `deps = getX()` as their last parameter so tests can inject a store (`setOwnPosition`, `sendEmote`, `listRoomEmotes`). `sendEmote` (`src/server/emotes/emotes.ts:39-79`) is the closest template: visibility check, then a synchronous store write, then `signalRoomLocal`.

**Room signal hub (D93)**
- The kinds list is in `src/lib/realtime/signal.ts:4`: `ROOM_SIGNAL_KINDS = ["presence","chat","positions","emotes"]`. Add `"music"` there. `buildRoomSignal` and `parseRoomSignal` (`src/lib/validate/room-signal.ts`) and the stream accept it automatically.
- There are two ways to send a signal:
  - `notifyRoom(c, scope, roomId, kind)` (`src/server/realtime/notify.ts`): a `pg_notify` inside the caller's transaction, delivered on commit. It is used for DB-backed data (presence, chat).
  - `signalRoomLocal(org, room, kind)` (`src/server/realtime/index.ts:56`): goes through `hub.deliverLocal`, is in-process only, and does nothing when no hub exists. It is used for memory-backed state (positions, emotes). The hub merges repeated signals of one kind per subscriber within its flush window (`hub.ts:61-68`).
- **Trap:** `dispatchSignal` in `src/ui/checkin/useRoomEvents.ts:30-35` ends with a bare `else h.onEmotes()`. Once `"music"` is a valid kind, every music signal would trigger an emotes re-read. Its test (`useRoomEvents.test.ts:6`) loops over the kinds. This UI file has to change in this ticket even though the client is SIM-158.

**Hooks that must clear state**

| Stop | Function | Where to hook |
|---|---|---|
| Room disable (ROO-03) | `disableRoom` in `src/server/rooms/disable.ts:80-211` | After the transaction commits, which the spec requires (spec l.278-280). `disableRoom` currently returns `loadRoom` for both a real disable and an idempotent repeat (`:97`), so the hook cannot tell them apart. Either return a flag from the transaction, or clear unconditionally and signal only if state existed. |
| Room delete (ROO-01) | `deleteRoom` in `src/server/rooms/rooms.ts:242-316` (route `src/app/api/rooms/[id]/route.ts`) | After `inTx` resolves ok. The playlist rows go through FK `on delete cascade` (migration `20261208170000_music.sql:71-72`), so only memory needs dropping. A signal is optional because the room no longer exists. |
| Layout save without a jukebox (LAY-01) | `saveRoomLayout` in `src/server/layout/save.ts:53-269` | After `inTx` returns ok, if `!value.fixtures.some(f => f.sprite === JUKEBOX_KEY)` (`src/lib/sprites/jukebox.ts`). This function is the only writer of `layout_fixtures` (`save.ts:209`). A move or re-place within one save keeps the jukebox, so playback continues. `jukebox_limit` already exists (`src/lib/validate/layout.ts:171`). |
| Track hidden (PRE-13 l.1727) | `setTrackHidden` in `src/server/music/library.ts:227-276` | Not listed in the ticket, but needed: hiding deletes playlist entries in the hidden track's rooms (`:247-264`), and "a source playing it moves on to its next track". SIM-154 rejected a no-op `onTrackHidden` hook and left this to SIM-157 ("compute on read"; plan.md:249). |
| Restart | none | The `globalThis` singleton handles it. Nothing to hook. |

**High paths**
- None of the touch points match `.claude/loop.config.md` High paths: `src/server/music/**`, `src/app/api/rooms/[id]/music/**`, `src/lib/realtime/signal.ts`, `src/server/rooms/{disable,rooms}.ts`, `src/server/layout/save.ts`, `src/server/music/library.ts`, `src/ui/checkin/useRoomEvents.ts`, `src/lib/api/error.ts`.
- No migration is needed: the `jukebox_playlist_entries` table exists, `music_tracks.duration_ms > 0` is checked, and playback adds no table.
- The plan stays outside High as long as it adds no env or `**/config.*` and does not edit `src/server/http/**` (use `withAuth` as it is). `Gate: none` fits.
- The security auditor still runs because `src/server/` changes.

## Recommendations

1. **Split pure logic from the store** (R5 and the test plan's "pure functions in src/lib").
   - **Pure functions in `src/lib/music/playback.ts`** (Vitest): `advance(state, playlist, now)` and `decidePlay`, `decidePause`, `decideSkip(expectedTrackId)`, `decidePick(expectedCurrent, target)`. They return `{ next, changed }`, where `changed` decides whether to signal.
   - **Store in `src/server/music/playback.ts`** (the ticket's path): `createPlaybackStore({ now })` plus a `getPlayback()` singleton on `globalThis.__simapPlayback`, in the positions/emotes shape.
   - **State per `org:room`:** `{ trackId, positionHint, startedAt }` while playing, `{ trackId, positionHint, pausedOffsetMs }` while paused.
   - **Methods:** `get`, `set`, and `clear(org, room): boolean` (true when something was removed).
2. **Lazy advance without a timer (PRE-13 l.1737).**
   - Every read and control loads the playlist once: one org-scoped query joining `jukebox_playlist_entries` to `music_tracks` for `duration_ms` and the not-hidden check, ordered by position, at most 100 rows.
   - The same query also returns the room's `disabled_at` and `exists(layout_fixtures where sprite_key='jukebox')`, plus the `visibleRoomSql` filter for the 404.
   - **Advance by cycle arithmetic, not a step loop:** first finish the current track, then take `(now - t) mod sum(durations)` over the looped list. This bounds the work no matter how long nobody read the state (OQ-159: the clock always runs). It also bounds the damage from forged MP4 durations (SIM-154 security review).
   - **Write back** the advanced state on every read, so `startedAt` stays near `now`.
3. **Clear eagerly at the hooks, and check lazily as a backstop.**
   - If the read finds the room disabled, no jukebox placed, or an empty playlist, drop the state and report stopped.
   - If it finds the current track gone (removed or hidden), move to the entry now at `positionHint` (mod length), starting at its beginning.
   - The backstop keeps the state correct even if a hook is missed or a concurrent edit slips past. The eager hooks exist to send the signal right away.
4. **Hook shape.**
   - Export `stopJukebox(org, room): void` from `src/server/music/playback.ts`. It does `if (store.clear(...)) signalRoomLocal(org, room, "music")`.
   - Call it after the commit in `disableRoom`, `deleteRoom` and `saveRoomLayout` (jukebox absent).
   - For the hidden-track case, export `onPlaylistChanged(org, rooms[])` and call it from `setTrackHidden` after commit.
   - Call it from the server functions, not the route handlers, so the existing DB tests can cover it.
   - Dependency direction rooms/layout/library → `music/playback` is server→server and allowed (R1). `playback.ts` must not import `rooms/*` beyond `visibility.ts`, to avoid a cycle.
   - Never clear inside the transaction: a rollback would lose state.
5. **Signal choice.** Use `signalRoomLocal(org, room, "music")` after the change (ticket AC "one music signal"), not `notifyRoom`. The state lives in a single process, as for positions and emotes. Unit-test with a mocked `signalRoomLocal`, as in `emotes.unit.test.ts:85`, and assert exactly one call per change and zero calls for idempotent no-ops (AC 2).
6. **Serialize per room.**
   - Controls run "load playlist (await) → decide → set" with the decide/set part synchronous, as in the `setOwnPosition` comment.
   - Playlist edits are DB transactions, then a post-commit recompute and signal. A tiny per-`org:room` promise-chain mutex in `playback.ts` around control and post-edit recompute removes the read-modify-write race at little cost. Without it, the lazy backstop in (3) still converges.
7. **Route order (R7).**
   - Keep the `withAuth` wrapper with `{ tier: "user" }` or `"manager"` as the existing routes do.
   - Then return `if (!atLeast(ctx.tier, "admin")) return apiError(422, "not_allowed")` before any DB access, as in `src/app/api/rooms/[id]/disable/route.ts:13`.
   - Then the uuid check and 404, then 409 `no_jukebox`, then 409 `playlist_empty`.
   - The read endpoint is open to every tier that can see the room and returns `serverTime: now`.
8. **Signal kind change.** Add `"music"` to `ROOM_SIGNAL_KINDS`. Make `dispatchSignal` explicit for every kind, with an optional `onMusic?` that does nothing until SIM-158, and update its test and `signal.test.ts`. This is the one UI file this ticket touches; record it in the plan so R4 is not tripped.
9. **Playlist edits use the SIM-154 contract.** Call `lockTrackForPlaylistAdd` first (music_tracks row lock before the playlist rows) and renumber densely with the deferrable position key. Audit `music.playlist_*` rows. Do not audit play, pause, skip or pick (OQ-164).

## Risks
- **Misrouted signal:** if `useRoomEvents.dispatchSignal` is left unchanged, music signals fire emote re-reads silently (finding above).
- **Late clear on disable:** clearing inside `disableRoom` before commit, or skipping the hidden-track path, lets a disabled room or a hidden track keep "playing" until the next read. The lazy backstop in (3) bounds this.
- **Single instance (§8):** state and `signalRoomLocal` are per process. A second replica would split state. This is already accepted for PRE-09 and PRE-11; restate it in the plan.
- **Trusted durations:** wrong `durationMs` from forged MP4 `mvhd` skews the timing (SIM-154 security review). Cycle-mod arithmetic stops the advance from looping on bad values, but the timing stays wrong.
- **Dependency not met:** SIM-162 is still BACKLOG on the board, but playback does not need the audio GET; only SIM-158 does. The ticket lists SIM-162 as a dependency, so the orchestrator should either relax that dependency or wait. (Orchestrator note: SIM-162 merged as #366 before this run; the board on main is stale.)
- **Hotspot files:** `disable.ts`, `rooms.ts`, `save.ts` and `library.ts` are shared; expect rebases with other room tickets.

## Open questions
1. **Disabled room, play pressed:** the spec does not name a code. Precedent (spec l.296) suggests 422 `room_disabled`. Can playlist edits still happen on a disabled room? Default: yes, since the playlist is kept.
2. **"Play after a stop starts the entry that was current" (PRE-14 Order) vs "state cleared" (Stops):** keeping a resume hint (`lastTrackId`) after a jukebox-removal or disable stop contradicts a full clear. A restart can only start from the first entry. Default: keep a `stopped { resumeTrackId }` marker on removal or disable, and drop everything on delete and restart.
3. **Playlist codes for more than 100 entries and duplicates** are not named. Proposal: 409 `playlist_full`. For a duplicate add, return 200 with no change (idempotent, safe with `apiFetch`'s re-send) rather than a 409.
4. **Which playlist edits signal:** does every playlist edit send `music`, or only one that changes the current track (spec l.1739)? The SIM-159 panel shows the playlist to every member, so signalling every edit is simpler. Related: does the music read return the playlist, or is there a separate GET?
5. **The jukebox `playing` flag for SIM-156's overlay:** does SIM-157 feed it from the read, or is it left to SIM-158/159 (UI, out of scope)?
