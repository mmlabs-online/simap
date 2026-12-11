Status: READY

# Plan — SIM-157: Jukebox playback state, playlist API and the music room signal

This plan covers **slice 1 of 2** (see `## Split proposal`): playback state, the music read, the Admin controls, the
`music` signal kind and every stop. Slice 1 meets all five acceptance criteria of the ticket. The playlist edit API
(add / remove / reorder, audited) is slice 2. It needs a follow-up ticket.

## Scope summary
- `docs/spec-v1.md` PRE-13 *Playback state*:
  - "Each music source, a room's jukebox (PRE-14) … has one playback state in server memory: the current track,
    `started_at` (the server time at which offset 0 played) and, when paused, the paused offset. No table, no migration
    and no audit row for play, pause, skip, pick or a track change … never in exports, search, the Dashboard or logs.
    Single instance (§8): a server restart stops every jukebox".
  - "Track ends need no background job: the server moves a source past ended tracks by their stored durations whenever
    it reads or writes that source (how is a plan choice; the result equals a timer's)."
  - "Every change (play, pause, skip, pick, …, a playlist edit that changes the current track) sends a data-free
    `music` room signal (D93; a new kind beside `presence`, `chat`, `positions` and `emotes`) and each viewer re-reads
    the room's music state once: source kind, track id, title, artist, duration, `started_at` or the paused offset, the
    server's current time".
- PRE-13 *Hide, never delete*: "A hidden track leaves every jukebox playlist … in the same change, a source playing it
  moves on to its next track".
- PRE-14:
  - *Controls*: "An Admin plays, pauses, skips to the next entry, picks an entry to play now … A Manager or User is
    refused with 422 `not_allowed`; a room with no placed jukebox 409 `no_jukebox`; play with an empty playlist 409
    `playlist_empty`; another org's room 404 (SYS-01). Auth refusals only from the auth wrapper, before any change
    (R7)."
  - *Order*: "The playlist plays in order and loops: after the last entry the first plays again. Removing the playing
    entry moves on to the next. Play after a stop (restart, jukebox removed and re-placed) starts the entry that was
    current, else the first, at its start."
  - *Idempotent*: "play while playing and pause while paused return 200 and change nothing; skip and pick name the
    track the Admin saw as current and are a 200 no-op when it no longer is."
  - *Where*: "opens a music panel for every member: now playing and the playlist in order". The read therefore
    carries the playlist.
  - *Stops*: "A layout save that removes the jukebox (LAY-01), disabling the room (ROO-03), deleting it (ROO-01) or a
    server restart stops playback (state cleared). It plays again only when an Admin presses play."
- ROO-03 (spec l.278-280): "after the commit, the room's music stops (D173, OQ-158): its jukebox playback state is
  cleared (the stored playlist is kept, PRE-14) … a `music` signal is sent. Re-enabling does not restart playback."
  Spec l.136: "a disabled room has no occupied seat and plays no music".
- OQ-158 default: "disabling a room (ROO-03) stops its jukebox (playlist kept) …; deleting a room deletes its playlist".
- OQ-159 default: "the clock always runs (no server work, state is computed when read), so a jukebox keeps 'playing'
  … with no listener".
- OQ-163 default: "every music read and write is scoped by the token's `org` (another org's room or track is 404);
  playback state is keyed by (org, room); auth codes only from the auth wrapper; every domain refusal is 409/422".
- OQ-164 default: "playlist edits … are audited; play, pause, skip, pick … are not".
- R6, R7, D93, D173, D174 (music ahead of the points tickets).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | An Admin plays, pauses, skips and picks. A Manager or User gets 422 `not_allowed`. A room with no jukebox gets 409 `no_jukebox`. An empty playlist gets 409 `playlist_empty`. Another org's room is 404. | `music-routes.test.ts`: the "User and Manager → 422 not_allowed, service not called" and "non-uuid → 404" cases for all four controls. `playback.db.test.ts`: "another org's room → 404", "no jukebox fixture → 409 no_jukebox", "play with empty playlist → 409 playlist_empty", and "Admin play/pause/skip/pick happy path". |
| 2 | Play while playing, pause while paused, and a skip or pick naming a track that is no longer current return 200 and change nothing. | `src/lib/music/playback.test.ts` › `decide` no-op cases (`changed: false`). `playback.db.test.ts` › "idempotent controls: 200, same state, zero signals". |
| 3 | The playlist plays in order and loops. A read after a track's duration shows the next track, with no timer. | `playback.test.ts` › `advance` cases: next track, wrap to the first, a single-track loop, a long idle using modulo, a backward clock. `playback.db.test.ts` › "fake clock: read after duration shows next, after the last shows the first". Grep shows no `setInterval` or `setTimeout` in `src/server/music/playback*.ts`. |
| 4 | Every change sends one `music` room signal with no data. The read returns the server's current time. | `playback.unit.test.ts` (mocked `signalRoomLocal`): exactly one `("org", room, "music")` call per change and zero calls per no-op. `signal.test.ts` › "music payload is exactly {org, room, kind}". `playback.db.test.ts` › "read returns serverTimeMs = injected now". |
| 5 | Disabling or deleting the room, or saving a layout without the jukebox, clears the state. The playlist is kept, except on delete. | `disable.db.test.ts` › "disable stops the jukebox, keeps the playlist". `rooms.db.test.ts` › "delete drops the state; entries cascade". `layout.db.test.ts` › "save without jukebox stops playback; moving the jukebox keeps it playing". |
| 6 (spec PRE-13, implied) | A hidden playing track moves on to the next entry. | `library.db.test.ts` › "hiding the playing track moves the jukebox to the next entry and signals". |

Manual check (`pnpm dev`, local DB):
1. Place a jukebox in a room with the layout editor.
2. Insert 2–3 `jukebox_playlist_entries` rows with psql. Slice 2 adds the editing API.
3. As an Admin, POST play, pause, skip and pick, and GET `/music`.
4. As a User, the same POSTs give 422 and GET works.

## Ming verification after merge
None. Hearing the music in sync is SIM-158.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/music/playback.ts` (new) | Pure playback model: types, `advance`, `reconcile`, `decide`, `toMusicState`. | Pure logic first. Lazy advance and idempotency rules live here, with unit tests. | no |
| `src/lib/music/playback.test.ts` (new) | Unit tests of the module above. | R5 | no |
| `src/lib/music/types.ts` | Add `JukeboxTrackDto` and `MusicStateDto`. | Shared read and response shape for slice 2, SIM-158 and SIM-159. | no |
| `src/lib/validate/music.ts` (+ `music.test.ts`) | Add `validateSkipBody` and `validatePickBody`. | Validation at the boundary, in `src/lib/validate/` (R1). | no |
| `src/server/music/playback-store.ts` (new) | `createPlaybackStore`, the per-key `createRoomQueue`, and the `getPlayback()` singleton on `globalThis.__simapPlayback`. No DB. | In-memory state, as in `src/server/realtime/emotes.ts`. | no |
| `src/server/music/playback-store.test.ts` (new) | Store and queue tests. | R5 | no |
| `src/server/music/playback.ts` (new) | `loadJukeboxRoom`, `readMusic`, `controlJukebox`, `stopJukebox`, `dropJukebox`, `syncJukeboxes`. | The ticket's named file. It is the single entry point for the hooks. | no |
| `src/server/music/playback.unit.test.ts` (new) | Signal-count tests with a mocked DB and mocked `signalRoomLocal`. | AC 2 and AC 4 | no |
| `src/server/music/playback.db.test.ts` (new) | Read and controls against a real DB. | AC 1–4 | no |
| `src/app/api/rooms/[id]/music/route.ts` (new) | GET read. | API | no |
| `src/app/api/rooms/[id]/music/control.ts` (new, not a route) | `controlRoute(parse)` helper shared by the four POST routes. | Removes four copies of the auth, uuid and body order. | no |
| `src/app/api/rooms/[id]/music/{play,pause,skip,pick}/route.ts` (new, 4 files) | POST controls. | API | no |
| `src/app/api/rooms/[id]/music/music-routes.test.ts` (new) | Route tests for every refusal code. | Ticket test plan | no |
| `src/lib/realtime/signal.ts` (+ `signal.test.ts`) | Add `"music"` to `ROOM_SIGNAL_KINDS`. | PRE-13 new signal kind | no |
| `src/lib/validate/room-signal.test.ts` | Add a case that parses a music payload. | Coverage of the new kind | no |
| `src/ui/checkin/useRoomEvents.ts` (+ `.test.ts`) | Explicit `emotes` branch and an optional `onMusic?` handler (a no-op until SIM-158). | Without this, `else h.onEmotes()` would route music signals to emote re-reads. This is the only UI file in the ticket; it is recorded here for R4. | no |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | Add `no_jukebox` and `playlist_empty` with English copy. | The `satisfies Record<ApiErrorCode,…>` check requires both. | no |
| `src/server/rooms/disable.ts` (+ `disable.db.test.ts`) | `disableRoom` awaits `stopJukebox` after the transaction resolves ok. | ROO-03 l.278 | no |
| `src/server/rooms/rooms.ts` (+ `rooms.db.test.ts`) | `deleteRoom` awaits `dropJukebox` after `inTx` returns ok. | PRE-14 Stops, ROO-01 | no |
| `src/server/layout/save.ts` (+ `layout.db.test.ts`) | After `inTx` ok, if no fixture has sprite `JUKEBOX_KEY`, await `stopJukebox`. | PRE-14 Stops (LAY-01) | no |
| `src/server/music/library.ts` (+ `library.db.test.ts`) | `setTrackHidden` keeps the affected room ids and, after the commit, calls `syncJukeboxes` (best effort). | PRE-13 "a source playing it moves on" | no |

No file matches a High path. The plan does not touch `src/server/http/**`, `**/config.*`, `src/server/**/auth*`,
`.env.example` or any `.sql` file. `withAuth`, `apiError` and `orgQuery` are used unchanged. **Gate: none.** The
security auditor still runs, because `src/server/` changes.

## Data model / migration
None. The `jukebox_playlist_entries` table, the `music_tracks.duration_ms > 0` check and the `jukebox` map item already
exist (`db/migrations/20261208170000_music.sql:57-77`). Playback state is memory only (PRE-13).

## API contract
All routes are under `src/app/api/rooms/[id]/music/`. Every response is `Cache-Control: no-store`. Every 2xx body is
`MusicStateDto`.

```ts
type JukeboxTrackDto = { id: string; title: string; artist: string | null; durationMs: number };
type MusicStateDto = {
  roomId: string;
  source: "jukebox";
  hasJukebox: boolean;              // a `jukebox` fixture is placed in the room
  status: "stopped" | "playing" | "paused";
  track: JukeboxTrackDto | null;    // null when stopped
  startedAtMs: number | null;       // epoch ms, playing only; normalised to the current track's start
  pausedOffsetMs: number | null;    // paused only
  serverTimeMs: number;             // epoch ms, the same clock as startedAtMs
  playlist: JukeboxTrackDto[];      // in position order, shown tracks only
};
```

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/rooms/[id]/music` | — | 200 `MusicStateDto`. A room without a jukebox, or a disabled room, is `status:"stopped"`, never 409. | 404 `not_found` (non-uuid, other org, or a disabled room for a User), 503 `unavailable` | any member who sees the room (`withAuth {tier:"user"}`, `visibleRoomSql`) |
| POST | `/api/rooms/[id]/music/play` | no body (ignored) | 200 `MusicStateDto` | 422 `not_allowed`, 404, 422 `room_disabled`, 409 `no_jukebox`, 409 `playlist_empty`, 503 | Admin, including the D86 grant |
| POST | `/api/rooms/[id]/music/pause` | no body (ignored) | 200 | 422 `not_allowed`, 404, 422 `room_disabled`, 409 `no_jukebox`, 503 | Admin |
| POST | `/api/rooms/[id]/music/skip` | `{ "trackId": uuid }`: the track the Admin saw as current | 200 | 422 `not_allowed`, 404, 400 `invalid_request`, 422 `room_disabled`, 409 `no_jukebox`, 503 | Admin |
| POST | `/api/rooms/[id]/music/pick` | `{ "currentTrackId": uuid \| null, "trackId": uuid }`: the track the Admin saw as current (null when stopped) and the entry to play | 200 | 422 `not_allowed`, 404 (room, or `trackId` not in the playlist), 400, 422 `room_disabled`, 409 `no_jukebox`, 503 | Admin |

Check order on every control route (R7). It matches `disable/route.ts:13` and `hidden/route.ts:16`:
1. `withAuth({tier:"user"})`. The wrapper is the only source of 401 and 403. `"user"` and not `"manager"` lets a User
   reach the domain 422 instead of the wrapper's 403.
2. `atLeast(ctx.tier,"admin")`, else 422 `not_allowed`. This comes before any DB or memory access.
3. Non-uuid `id`: 404.
4. Body: `readJson` and the validator, else 400. Skip and pick only.
5. No pool: 503.
6. Domain checks, in this order: room not in the org (404), `room_disabled` (422), `no_jukebox` (409), then `decide`.
   `decide` returns `playlist_empty` (409, play only) and pick `not_found` (404, after the idempotency check).

Playlist edit endpoints are slice 2 (see `## Split proposal`).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/music/playback.test.ts` › advance: inside the track returns the same state | AC 3 |
| … › advance: past the end goes to the next track, `startedAtMs = now - remainder` | AC 3 |
| … › advance: past the last entry wraps to the first (loop) | AC 3 |
| … › advance: a single-track playlist loops onto itself | AC 3 |
| … › advance: a 30-day idle finishes with modulo (bounded iterations, correct track) | AC 3, OQ-159 |
| … › advance: a clock behind `startedAtMs` clamps elapsed to 0 (no negative offset) | robustness |
| … › reconcile: no jukebox, disabled room, or empty playlist turns playing or paused into `stopped{resumeTrackId}` with `signal:true`; stopped stays as it is with `signal:false` | AC 5, backstop |
| … › reconcile: current track missing from the fresh list moves to the next surviving snapshot entry (wrap, else first), at 0, `signal:true`; paused stays paused at offset 0 | PRE-13 hide, PRE-14 Order |
| … › reconcile: advance only (track ended) gives `signal:false` | AC 4 (no signal storm) |
| … › decide play: stopped with resume track present starts it at 0; resume track absent starts the first; empty list gives `playlist_empty`; paused resumes at `now - pausedOffset`; playing is a no-op | AC 1, AC 2, PRE-14 Order |
| … › decide pause: playing becomes paused with an offset in [0, duration); paused or stopped is a no-op | AC 2 |
| … › decide skip: the matching current track goes to the next entry at 0 and keeps the status; a stale `trackId` or a stopped state is a no-op | AC 2 |
| … › decide pick: stale `currentTrackId` is a no-op even when the target is unknown; target not in the list gives `not_found`; target equal to current is a no-op; otherwise target plays at 0 (also from paused or stopped) | AC 2 |
| … › toMusicState: shapes for stopped, playing and paused; `serverTimeMs` = now; playlist in order | AC 4 |
| `src/lib/validate/music.test.ts` › skip and pick bodies: canonical uuid only, exact keys, `currentTrackId` may be null; anything else gives 400 | boundary validation |
| `src/server/music/playback-store.test.ts` › store keys `org:room` (two orgs, same room id, kept apart); queue runs one key serially and different keys concurrently; the map entry is freed after the tail settles; a rejected task does not block the next | R6, concurrency |
| `src/server/music/playback.unit.test.ts` › one `signalRoomLocal(org, room, "music")` per changing control; zero for each no-op; zero for a read that only advances; one for a read whose backstop stops or moves the track; `stopJukebox` signals only when playing or paused and keeps `resumeTrackId`; `dropJukebox` removes the key; every `db.query` call has the org id as `$1` | AC 2, AC 4, R6 |
| `src/server/music/playback.db.test.ts` › another org's room 404; a User and a disabled room 404 on read; an Admin read of a disabled room is stopped | AC 1, R6 |
| … › no jukebox fixture: controls give 409 `no_jukebox`, read is `hasJukebox:false`, stopped | AC 1 |
| … › play with no entries gives 409 `playlist_empty`; play on a disabled room gives 422 `room_disabled` | AC 1 |
| … › Admin play, pause, skip, pick happy path with a fake clock; idempotent repeats leave the store unchanged | AC 1, AC 2 |
| … › fake clock: a read after a track's duration shows the next track; after the last it shows the first; `serverTimeMs` = injected now | AC 3, AC 4 |
| … › play after a stop resumes the entry that was current; after `dropJukebox` it starts the first | PRE-14 Order |
| `src/app/api/rooms/[id]/music/music-routes.test.ts` › each POST: User and Manager give 422 `not_allowed` with no service call; Admin and the D86 super-admin reach the service; non-uuid gives 404; skip and pick with a bad body give 400 with no service call; no pool gives 503; service refusals pass through (409 `no_jukebox`, 409 `playlist_empty`, 422 `room_disabled`, 404); 200 is no-store; scope is the token org | AC 1, R7 |
| … › GET: User gets 200 from the service; non-uuid gives 404; 503 | read |
| `src/lib/realtime/signal.test.ts` › music payload is exactly `{org, room, kind}` | AC 4 |
| `src/lib/validate/room-signal.test.ts` › parses a music payload | kind wiring |
| `src/ui/checkin/useRoomEvents.test.ts` › `kindOf` accepts music; `dispatchSignal("music")` calls only `onMusic` and calls none when it is absent; emotes still calls only `onEmotes` | misrouting trap |
| `src/server/rooms/disable.db.test.ts` › disable while playing leaves the store `stopped` with `resumeTrackId` and keeps the playlist rows; a second disable stays stopped | AC 5 |
| `src/server/rooms/rooms.db.test.ts` › delete of a playing room removes the store key; entries are gone (cascade) | AC 5 |
| `src/server/layout/layout.db.test.ts` › save without the jukebox stops playback and keeps the entries; save with the jukebox moved keeps playing; a refused save (e.g. `layout_stale`) changes nothing | AC 5 |
| `src/server/music/library.db.test.ts` › hiding the playing track moves the jukebox to the next entry, starting now; hiding a non-playing track keeps the current one | PRE-13 hide |

DB tests reset `globalThis.__simapPlayback = undefined` in `afterEach`. Fixtures: `select map_items_seed($1)`, then
insert `layout_fixtures (…, sprite_key) values (…, 'jukebox')`, as in `layout.db.test.ts:37,56`. Insert `music_tracks`
rows as in `library.db.test.ts:45`.

## Approach
1. **Pure model, `src/lib/music/playback.ts`:**
   - `PlaylistItem = { trackId, durationMs }`.
   - `Playback` has three shapes:
     - `{status:"playing", trackId, startedAtMs, list}`
     - `{status:"paused", trackId, pausedOffsetMs, list}`
     - `{status:"stopped", resumeTrackId: string|null}`
   - `list` is the playlist **snapshot** from the last read or write. Lazy advance uses it, so time that passed before
     an edit is counted against the order that applied then. This matches a timer, and the current track is always in
     the snapshot.
   - `advance(p, now)`:
     - Clamp elapsed to ≥ 0. Return `p` while inside the track.
     - Otherwise set `rem = (elapsed - dur[idx]) % sum(durations)`, then walk from `idx+1`, wrapping. The loop runs at
       most `list.length` times.
     - Return `startedAtMs = now - rem`.
   - `reconcile(p, fresh, {disabled, hasJukebox}, now) → {next, signal}`:
     - An empty `fresh`, a missing jukebox or a disabled room turns an active `p` into `stopped{resumeTrackId}` with
       `signal:true`.
     - Otherwise advance with the snapshot.
     - If the resulting track is in `fresh`, keep it and set `list = fresh`, with `signal:false`.
     - If not, take the next snapshot entry after it that is still in `fresh` (wrap), else `fresh[0]`. Playing starts
       it at `now`; paused sets offset 0. `signal:true`.
   - `decide(p, fresh, control, now) → {ok:true, next, changed} | {ok:false, code}` implements the rules in the tests
     table.
   - `toMusicState(roomId, p, tracks, hasJukebox, now)` builds the DTO.
2. **Store, `src/server/music/playback-store.ts`** (shape of `realtime/emotes.ts`):
   - A `Map<`${org}:${room}`, Playback>` with `get`, `set` and `delete` (returns the old value).
   - `createRoomQueue()`: a per-key promise chain `run(key, fn)`. It is removed from the map when the tail settles.
   - `getPlayback()` returns `{store, queue, now: Date.now}` on `globalThis.__simapPlayback`. There is no timer.
3. **Domain, `src/server/music/playback.ts`** (`import "server-only"`; imports only `realtime`, `http/org-scope`,
   `rooms/visibility`, `lib/*`, never `library.ts` or `rooms/rooms.ts`):
   - `loadJukeboxRoom(db, scope, tier|null, roomId)` runs two `orgQuery` calls:
     1. `select r.disabled_at is not null as disabled, exists(select 1 from layout_fixtures f where f.org_id = r.org_id and f.room_id = r.id and f.sprite_key = $3) as has_jukebox from rooms r where r.org_id = $1 and r.id = $2 and <visibleRoomSql>`
     2. The playlist: `jukebox_playlist_entries e join music_tracks t … where e.org_id = $1 and e.room_id = $2 and not t.hidden order by e.position`. At most 100 rows.
   - `readMusic(db, scope, tier, roomId, deps = getPlayback())`:
     - Inside `deps.queue.run(key)`: load, return 404 if null, reconcile, write back to the store (delete when
       `next` is undefined).
     - If `signal`, call `signalRoomLocal(org, room, "music")`.
     - Return the DTO.
   - `controlJukebox(db, scope, roomId, control, deps)`:
     - Same queue. Load with tier `"admin"` (Admin only, so all rooms are visible).
     - 404, then `room_disabled`, then `no_jukebox`. Then reconcile, then `decide`.
     - On `changed || reconcile.signal`: set, then signal exactly once.
     - The DB load runs inside the queue, so a stop hook that queues after it cannot be overtaken (see Assumptions).
   - `stopJukebox(org, room, deps)`:
     - Inside the queue: if the state is playing or paused, store `stopped{resumeTrackId: trackId}` and signal.
     - A stopped state or no state is a no-op with no signal.
   - `dropJukebox(org, room, deps)`: inside the queue, delete the key and signal if it was active.
   - `syncJukeboxes(db, scope, roomIds, deps)`: for each room, run the read path without building the DTO
     (reconcile and signal). Wrap it in try/catch with `console.error(JSON.stringify({event:"jukebox_sync_failed"}))`.
     No ids, no state (PRE-13 "never in logs"). The read backstop covers a failure.
4. **Routes:**
   - `control.ts` exports `controlRoute(parse: (body: unknown) => Control | null, needsBody: boolean)`. It returns a
     `withAuth` POST handler that applies the check order in `## API contract`.
   - Each control `route.ts` is about 5 lines plus `export const dynamic = "force-dynamic"`.
   - GET follows `emotes/route.ts`.
5. **Signal kind:**
   - Add `"music"` to `ROOM_SIGNAL_KINDS`.
   - In `useRoomEvents.ts`, change `dispatchSignal` to `else if (kind === "emotes") h.onEmotes(); else h.onMusic?.();`
     and add `onMusic?: () => void` to `Handlers`. `CheckinPage.tsx` stays unchanged, because the handler is optional.
6. **Hooks.** All hooks run after the commit; never clear inside a transaction (a rollback would lose state).
   - `disableRoom`: make it `async`, `const r = await finish(inTx(...)); if (r.ok) await stopJukebox(scope.orgId, id); return r;`.
     The call is unconditional: an idempotent repeat finds a stopped state and sends no signal.
   - `deleteRoom`: `const r = await inTx(...); if (r.ok) await dropJukebox(scope.orgId, id); return r;`.
   - `saveRoomLayout`: `const r = await inTx(...); if (r.ok && !value.fixtures.some(f => f.sprite === JUKEBOX_KEY)) await stopJukebox(scope.orgId, roomId); return r;`.
     A move or re-place keeps the key, so playback continues.
   - `setTrackHidden`: hoist `rooms` out of the transaction callback. After `withTx` resolves, if `rooms.length`, call
     `await syncJukeboxes(db, scope, rooms)`. Then return the DTO. The dependency direction library → playback is
     server → server and one-way.
7. **Errors and copy:**
   - Append `no_jukebox` and `playlist_empty` to `API_ERROR_CODES`.
   - Copy: "This room has no jukebox." and "The playlist is empty. Add a track first."
8. **Rules:**
   - R1: lib stays pure. Server files start with `import "server-only"`. The api layer only uses server and lib.
     `pnpm check:layers` verifies this.
   - R6: every query runs through `orgQuery` with `org_id = $1`. Store keys start with the org.
   - R7: as in the check order above. Every refusal comes before any memory change. No 401 or 403 outside the wrapper.
   - R2: no migration. R3: no env. R5: tests above.
   - PRE-13: no audit row for controls (OQ-164); nothing logged about state.
9. Run the checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. Also run
   `pnpm test:db` locally if a DB is available; CI runs it.

## Specialist input used
**api-platform-engineer, adopted:**
- The disable-style Admin check before the DB, with one change: `withAuth {tier:"user"}` instead of `"manager"`.
  `"manager"` would give a User a wrapper 403, but the spec requires 422 `not_allowed`.
- `trackId` in the skip body.
- The playlist inside the GET body.
- Epoch-ms times with `serverTimeMs` from the same clock.
- `startedAtMs` normalised after the advance (its Q3: yes).
- A read without a jukebox returns a stopped payload, not 409 (its Q5).
- No signal on no-ops.
- Modulo advance.
- Store `trackId`, not an index.
- A single `stopJukebox`.
- Signal after the commit.
- Error codes added to `error.ts` and the copy.

**api-platform-engineer, resolved from the spec:**
- Its Q1, the pick body: PRE-14 says pick "name[s] the track the Admin saw as current". Pick therefore carries both
  `currentTrackId` and `trackId`.
- Its Q4: a stopped marker keeps `resumeTrackId`, per PRE-14 Order "starts the entry that was current".
- Its Q7: the jukebox is `layout_fixtures.sprite_key = 'jukebox'`. `saveRoomLayout` is the only writer
  (`save.ts:209-229`).

**api-platform-engineer, deferred to slice 2:** the playlist routes, `playlist_full`, `playlist_changed`, its Q2
(duplicate add) and its Q8 (reorder payload). Proposed answers are in the Split proposal.

**software-architect, adopted:**
- The lib/server split.
- The `globalThis` singleton.
- `signalRoomLocal`, not `notifyRoom`.
- Hooks in the server functions, after the commit.
- The read backstop that stops or moves the track.
- The explicit `dispatchSignal` with an optional `onMusic`, plus its test.
- `syncJukeboxes` after `setTrackHidden`.
- No migration; Gate none.

**software-architect, changed:**
- A playlist **snapshot** in the state, instead of `positionHint`. It makes the advance exact across hides and edits,
  and "next surviving entry" works without index arithmetic.
- The per-room queue is adopted and also wraps the DB load, so a stop hook cannot be overtaken by an in-flight control.

**software-architect, open questions:**
- Its Q1: 422 `room_disabled` for controls (see Assumptions).
- Its Q2: same answer as api Q4.
- Its Q3 and Q4: slice 2.
- Its Q5: the read carries `hasJukebox` and `status`. The SIM-156 overlay wiring is left to SIM-158 or SIM-159.

## Assumptions
1. **Controls on a disabled room → 422 `room_disabled`.** The spec does not list music under ROO-03 *While disabled*,
   but it says a disabled room "plays no music" (l.136) and uses `room_disabled` for every other write (l.295-297). The
   read stays 200 `stopped` for Manager and Admin and is 404 for a User.
2. **Stopped keeps a resume hint.** Removing the jukebox and disabling the room store `stopped{resumeTrackId}`, so
   playback is cleared but "play … starts the entry that was current" (PRE-14 Order) still holds. Deleting the room and
   a restart drop everything; after a restart, play starts the first entry.
3. **Skip keeps the status.** A paused skip lands paused at 0 on the next entry. Pick always plays ("play now").
   Pick of the current track is a no-op. Pick of a track not in the playlist is 404 `not_found` (OQ-163 "another
   org's … track is 404"). It is checked after the stale-`currentTrackId` no-op, so a re-sent pick is 200.
4. **Pause or skip while stopped** is a 200 no-op. `playlist_empty` is play-only, as the spec words it.
5. **Times are epoch ms** (`startedAtMs`, `pausedOffsetMs`, `serverTimeMs`). This is simpler for skew correction than
   ISO strings. Other DTO instants (e.g. `uploadedAt`) are ISO; this shape is new and documented in `types.ts`.
6. **Signals on the read backstop.** A read that finds a structural change (track gone, room disabled, jukebox
   missing) signals once. A plain track-end advance never signals, because each client computes it.
7. **Concurrency.**
   - Each room's controls, reads, stops and syncs run serially through the in-process queue.
   - Node is single-threaded and the state is single-instance (§8, as PRE-09 and PRE-11). A second replica would split
     state. This is accepted in the spec.
   - Restart loss is accepted (PRE-13).
8. **Trusted durations.** `duration_ms` comes from the server-side parse (SIM-154). A forged value skews timing but
   cannot spin the advance, because of the modulo.
9. **Hotspots.**
   - `src/server/rooms/disable.ts`, `src/server/rooms/rooms.ts`, `src/server/layout/save.ts`,
     `src/server/music/library.ts`, `src/lib/api/error.ts`, `src/ui/copy/api.ts` and `src/ui/checkin/useRoomEvents.ts`
     are shared with other room and music work.
   - SIM-158, SIM-159 and SIM-160 (BACKLOG) and slice 2 will edit `playback.ts`, `useRoomEvents.ts` and `error.ts`.
   - The board shows SIM-150, SIM-152 and SIM-155 as DONE (the board is stale; they are merged). Expect a rebase of
     the append-only `error.ts` and copy lists.
10. **Slice 2 does not exist yet as a ticket.** Until it lands, playlists are filled by SQL in dev, and the ticket's
    scope bullet "Playlist API … audited" stays open. The orchestrator should create the follow-up ticket (see Split
    proposal).

## Blocking questions
None.

## Split proposal
The full ticket is well over one implement/review cycle. Rough production lines: playback model 160, store 60, domain
200, routes 100, hooks 30, playlist API 270. Tests add roughly as much again. Split it in two:

- **Slice 1 (this plan, SIM-157): playback core.**
  - In-memory state, lazy advance, read endpoint, play/pause/skip/pick, the `music` signal kind.
  - Stops on disable, delete, layout save and restart; hide moves on.
  - It meets all five acceptance criteria. Prod about 600 lines; it is cohesive and test-heavy.
- **Slice 2 (follow-up, proposed SIM-157.1): jukebox playlist edit API.** Proposed contract, for its own planner:
  - Endpoints:
    - `POST /music/playlist {trackId}`: add.
    - `DELETE /music/playlist/[trackId]`: remove. An absent entry is a 200 no-op.
    - `PUT /music/playlist/order {trackIds}`: reorder. The list must be an exact permutation, else 409
      `playlist_changed`. The same order is a 200 no-op.
  - Permissions: Admin only, as for controls (422 `not_allowed`, 404, 409 `no_jukebox`).
  - Add rules: a duplicate add is a 200 no-op (re-send safe). The 101st entry is 409 `playlist_full`. A hidden track
    is 422 `track_hidden` (`lockTrackForPlaylistAdd`).
  - Each transaction runs: track lock (add only), then a per-org `simap.jukebox:<org>` advisory lock, then the room
    row `for share`, then the entries, then a dense renumber. `setTrackHidden` takes the same advisory lock after the
    track row and before its delete, so positions stay dense and the 0..99 check holds.
  - Audit `jukebox.playlist_add`, `jukebox.playlist_remove` and `jukebox.playlist_reorder` (entity `room`).
  - After the commit, call `syncJukeboxes`. Send one `music` signal on every committed edit, so the panel shows the
    new playlist (a superset of PRE-13's "a playlist edit that changes the current track").
