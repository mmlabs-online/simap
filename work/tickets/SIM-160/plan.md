Status: READY

# Plan — SIM-160: Music lounge: room setting and FIFO queue API

Gate: none. No file in this plan matches a High path in `.claude/loop.config.md` / `.github/risk-tiers.yml`: no
`db/migrations/**` or `**/*.sql` (the `rooms.music_lounge` column already exists:
`db/migrations/20261208170000_music.sql:80`, SIM-153), no `src/server/http/**`, no `**/auth*`, no `**/config.*`.
Risk tier: medium (default). The security reviewer still runs (area `security`, changes under `src/server/`).

**This plan covers slice 1 of 2** (see `## Split proposal`): the in-memory FIFO queue, its add/remove API, the
lounge read, the jukebox going silent in a lounge, and the disable / delete / hide / deactivation / day-end clears.
The Admin room-edit toggle (AC1 and the "unmarking" half of AC5) is slice 2.

## Scope summary
`docs/spec-v1.md` PRE-15 (lines 1798-1826):
- "**One source per room** (OQ-162): in a lounge the room's jukebox, if placed, is silent and its controls are
  hidden (its playlist is kept); the lounge plays room-wide at one volume for every listener, with no distance falloff."
- "**Add.** Any member of every tier with an active check-in in the lounge room adds a track from the org library to
  the shared queue (OQ-155: library tracks only; no member uploads, no links). Refusals: no active check-in 409
  `not_checked_in`; checked in to another room 422 `not_checked_in_here` (as PRE-09); no member row (the D86
  super-admin) 422 `not_allowed`; not a lounge 409 `not_a_lounge`. Limits (OQ-156, Ming): at most 10 pending items per
  member (409 `queue_limit`), 50 in the queue (409 `queue_full`); a track already pending is 409 `already_queued`, which
  also makes a re-sent add harmless."
- "**Order: strict FIFO** by server arrival. No voting, reordering, pause or member skip. The head item plays; when it
  ends it leaves the queue and the next starts at once. An empty queue is silent."
- "**Remove** (OQ-157, Ming): only an Admin (including the D86 grant) removes queue items, any item, including the one
  playing (which skips to the next). The adder, a Manager or a User: 422 `not_allowed`. Removing an item that is
  already gone returns 200."
- "**Queue storage** (OQ-160, Ming): in server memory with the playback state, org-scoped (R6); a restart empties it.
  No audit row, never in exports, search, the Dashboard or logs (no member id plus track pair in logs)."
- "**Nobody listening, day end, leavers** (OQ-158, OQ-159): the clock runs whether or not anyone listens, so tracks end
  on time; a member's pending items stay after they check out; a deactivated member's pending items leave the queue;
  the queue empties at the UTC+7 day end (a queue of an earlier work date counts as empty when read, no job)."
- "**Setting.** ... A disabled room keeps the mark but plays nothing and has no queue (ROO-03)." (the disabled part only)

PRE-13 (lines 1725-1744): "A hidden track leaves every jukebox playlist (PRE-14) and lounge queue (PRE-15) of the org
in the same change, a source playing it moves on to its next track, and it cannot be added to a playlist or queue (422
`track_hidden`)." / "Track ends need no background job: the server moves a source past ended tracks by their stored
durations whenever it reads or writes that source (... the result equals a timer's)." / "Every change (..., a queue add
or removal, ...) sends a data-free `music` room signal ... the room's music state ...: source kind, track id, title,
artist, duration, `started_at` ..., the server's current time and, for a lounge, the queue."

ROO-03 (spec line 278): "after the commit, the room's music stops (D173, OQ-158): ... for a music lounge, the in-memory
queue is emptied (PRE-15); a `music` signal is sent".

D174 (decisions, spec line 2822): "10 pending lounge items per member, only Admins remove queue items, lounge queue in
memory (restart loss accepted)". OQ-163 (line 2804): every music read and write scoped by the token's `org`; auth
refusals only from the wrapper (R7). CLAUDE.md R6, R7.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Admin marks/unmarks a room as a lounge in the edit dialog; Manager 422 `not_allowed`; audited | **Slice 2** (not in this PR). In slice 1 tests set `rooms.music_lounge` directly in the DB fixture. |
| 2 | A member checked in to the lounge adds a library track; refusals 409 `not_checked_in`, 422 `not_checked_in_here`, 409 `not_a_lounge`, 409 `queue_limit` (11th pending), 409 `queue_full`, 409 `already_queued`, 422 `track_hidden` (+ 422 `not_allowed` for the D86 super-admin, 404 for another org's room or track) | `lounge.db.test.ts` › "add: refusal order …" (one case per code, in the documented order) and "add: happy path appends, signals once, 200 body has the queue"; `lounge.test.ts` › planAdd limits; `queue-routes.test.ts` › POST status/no-store/pass-through cases. |
| 3 | Strict arrival order; reading after the head's duration shows the next with no timer; empty queue silent | `lounge.test.ts` › settle cases (exact chaining across several ended items, empty → undefined); `lounge.unit.test.ts` › "read after the head ends shows the next, no signal"; grep shows no `setTimeout`/`setInterval` in the new files. |
| 4 | Only an Admin removes (removing the playing one skips); adder / Manager get 422 `not_allowed`; removing a gone item is 200 | `queue-routes.test.ts` › "DELETE: User and Manager get 422 not_allowed with no service call"; `lounge.unit.test.ts` › "remove head starts the next at now and signals", "remove unknown item: 200, unchanged, no signal"; `lounge.test.ts` › removeItem cases. |
| 5 | Disabling the room, a deactivated adder and the UTC+7 day end empty or trim the queue (unmarking: slice 2) | `lounge.db.test.ts` › "disable empties the queue and signals", "a deactivated adder's items leave on the next read (head → next starts now)", "hide removes the track from every lounge of the org"; `lounge.test.ts` › "settle on a later work date is empty", "the head is cut at the UTC+7 midnight". |
| 6 | Jukebox silent in a lounge (scope bullet 4) | `lounge.db.test.ts` › "in a lounge: GET is source lounge, hasJukebox false; play → 409 no_jukebox; playlist add → 409 no_jukebox; playlist rows kept". |
| 7 | Music read for a lounge includes the queue; `music` signal on every change | `lounge.unit.test.ts` › signal assertions on add, remove, clear, trim, rollover; and "plain track end does not signal". |
| 8 | Checks green | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db` in CI. |

## Ming verification after merge
- In `pnpm dev` with a local DB: mark a room via the slice-2 dialog (or locally `update rooms set music_lounge = true`
  on the dev database only), check in as a User, `POST /api/rooms/<id>/music/queue` twice, read
  `GET /api/rooms/<id>/music` and see the queue in order; remove the head as Admin and see the next start. No audio is
  heard until SIM-161 (SIM-158 keeps the player silent for `source !== "jukebox"`).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/music/lounge.ts` (new) | Pure FIFO model: `LoungeItem`, `LoungeState`, `settle`, `planAdd`, `removeItem`, `trim` | Pure logic first (rule 6); AC2, AC3, AC4, AC5 | No |
| `src/lib/music/lounge.test.ts` (new) | Unit tests of the pure model | R5 | No |
| `src/lib/music/types.ts` (lines 7-18, 50-67) | Add `loungeQueueMax: 50`, `loungePerMember: 10` to `MUSIC_LIMITS`; add `LoungeItemDto`; widen `MusicStateDto.source` to `"jukebox" \| "lounge"` and add `queue: LoungeItemDto[]` | Read DTO for a lounge (PRE-13 "for a lounge, the queue") | No |
| `src/lib/music/playback.ts` (lines 155-174) | `toMusicState` returns `queue: []` | DTO shape | No |
| `src/lib/music/playback.test.ts` (around line 204) | Expected DTO gets `queue: []` | Keeps the existing test green | No |
| `src/lib/api/error.ts` (lines 120-126) | Add `not_a_lounge`, `queue_limit`, `queue_full`, `already_queued` | New refusal codes (PRE-15) | No |
| `src/ui/copy/api.ts` (map near line 96) | English messages for the four codes (`satisfies Record<ApiErrorCode, string>` forces it) | D36, typecheck | No |
| `src/server/music/playback-store.ts` | Move `keyOf` here (re-exported from `playback.ts`) | Lets `lounge.ts` avoid importing `playback.ts` (no import cycle) | No |
| `src/server/music/lounge-store.ts` (new) | `createLoungeStore()` (`get`, `set` that deletes on `undefined`, `delete`, `roomsOfOrg(org)`), `getLounge()` on its own `globalThis.__simapLounge ??=` | Queue storage in memory (OQ-160); separate global so a hot-reloaded `__simapPlayback` keeps working | No |
| `src/server/music/lounge-store.test.ts` (new) | Store unit tests | R5 | No |
| `src/server/music/lounge.ts` (new) | `addToLounge`, `removeFromLounge`, `readLoungeLocked`, `clearLounge`, `syncLounges`, `loungeDto`; item-facts query | Server side of AC2-AC5 | No |
| `src/server/music/lounge.unit.test.ts` (new) | Fake-db unit tests (style of `playback.unit.test.ts`) | R5 | No |
| `src/server/music/lounge.db.test.ts` (new) | `pnpm test:db` integration tests | R5; lock ordering and real presence | No |
| `src/server/music/playback.ts` (lines 34-75, 99-114, 166-176) | `loadJukeboxRoom` selects `r.music_lounge as lounge` and adds `and not r.music_lounge` to `has_jukebox`; `Loaded` gets `lounge`; `readMusic` branches to `readLoungeLocked`; `dropJukebox` also drops the lounge entry; new `stopRoomMusic(org, room)` = `stopJukebox` + `clearLounge` | Jukebox silent in a lounge (OQ-162); delete drops the queue (ROO-01); one read route | No |
| `src/server/music/playlist.ts` (line 48) | Add `and not r.music_lounge` to its `has_jukebox` predicate | Playlist edits in a lounge → 409 `no_jukebox` (Assumption 5) | No |
| `src/server/music/library.ts` (lines 226-228, 271-272) | After a hide commits, `await syncLounges(db, scope, id)`; extend the lock-order comment with "lounge add: track, member, room; no advisory lock" | PRE-13 hidden track leaves every lounge queue | No |
| `src/server/rooms/disable.ts` (lines 11, 212-213) | Call `stopRoomMusic` instead of `stopJukebox` | ROO-03 line 278: the lounge queue empties on disable | No |
| `src/app/api/rooms/[id]/music/queue/route.ts` (new) | `POST` add | AC2 | No |
| `src/app/api/rooms/[id]/music/queue/[itemId]/route.ts` (new) | `DELETE` remove | AC4 | No |
| `src/app/api/rooms/[id]/music/queue/queue-routes.test.ts` (new) | Route handler tests | R5, R7 ordering | No |

No other file. If `pnpm typecheck` shows another `MusicStateDto` literal to update, the implementer may add `queue: []`
there and records it in impl-log.

## Data model / migration
None. `rooms.music_lounge boolean not null default false` exists (`db/migrations/20261208170000_music.sql:80`) and
`scripts/schema-check.mjs` already checks it. The queue is server memory only (OQ-160, D174): no table.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/[id]/music/queue` | `{ "trackId": uuid }` (`validatePlaylistAddBody`, exactly one key) | 200 `MusicStateDto` (lounge variant), `Cache-Control: no-store` | 401/403 wrapper; 404 `not_found` (bad uuid, room not visible / other org, track not in org); 400 `invalid_request`; 503 `unavailable`; then in order 409 `not_a_lounge`, 422 `not_allowed` (D86 super-admin or no active member row), 409 `not_checked_in`, 422 `not_checked_in_here`, 404 `not_found` (track), 422 `track_hidden`, 409 `already_queued`, 409 `queue_limit`, 409 `queue_full` | `withAuth` `tier: "user"` (every tier) |
| DELETE | `/api/rooms/[id]/music/queue/[itemId]` | — | 200 `MusicStateDto` of the room (also when the item is gone or the room is no longer a lounge), no-store | 401/403 wrapper; first line: non-Admin 422 `not_allowed`; then 404 (non-uuid room or item id, room not visible); 503 | `withAuth` `tier: "user"`, in-handler `atLeast(ctx.tier, "admin")` (D86 grant included) |
| GET | `/api/rooms/[id]/music` (unchanged route) | — | For a lounge: `source: "lounge"`, `hasJukebox: false`, `status: "playing"` (head) or `"stopped"` (empty / disabled), `track` = head, `startedAtMs` = head start, `pausedOffsetMs: null`, `playlist: []`, `queue` head first. For other rooms: today's body plus `queue: []`. | unchanged | unchanged (`tier: "user"`) |

`LoungeItemDto = { id: string; track: JukeboxTrackDto; addedBy: { memberId: string; name: string } }`. `queue[0]` is
the playing item and equals `track` (stated in a doc comment for SIM-161). Item ids are server-made random UUIDs
(`crypto.randomUUID()`), so a re-sent DELETE never removes a track someone re-added.

Jukebox controls (`play`/`pause`/`skip`/`pick`) and playlist edits on a lounge room: existing 409 `no_jukebox`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/music/lounge.test.ts` › settle: before the head ends returns the same state | AC3 |
| … › settle: chains several ended items exactly (next start = prev start + prev duration, no drift) | AC3, PRE-13 "equals a timer's" |
| … › settle: all ended → `undefined` (silent) | AC3 |
| … › settle: a state of an earlier work date (UTC+7) → `undefined`; a head still playing at the UTC+7 midnight is cut (read at 00:00:01 UTC+7 is empty); 23:59 UTC+7 vs 00:00 UTC+7 boundary uses `workDateUtc7` | AC5, Domain focus UTC vs UTC+7 |
| … › planAdd: empty → head starts at `now`, `workDate = workDateUtc7(now)`; non-empty → appended, head start unchanged | AC2, AC3 |
| … › planAdd: `already_queued` when the track is the head or pending; checked before `queue_limit` and `queue_full` | AC2 |
| … › planAdd: 11th item of one member (head counted) → `queue_limit`; another member still adds | AC2 |
| … › planAdd: 51st item → `queue_full`; a member at 10 in a full queue gets `queue_limit` | AC2 |
| … › removeItem: head → next starts at `now`; middle → head start unchanged; last → `undefined`; unknown id → `changed: false` | AC4 |
| … › trim: by predicate (member, track); head trimmed → next starts at `now`; nothing removed → `changed: false` | AC5 |
| `src/server/music/lounge-store.test.ts` › set/get/delete; setting `undefined` deletes the key; `roomsOfOrg` returns only that org's rooms | R6, memory bound |
| `src/server/music/lounge.unit.test.ts` › read of a lounge: DTO shape (source lounge, queue head first, names resolved), no signal on a plain track end | AC3, AC7 |
| … › read drops an item whose track is hidden or whose adder is not active, signals once | AC5 (backstop) |
| … › read on a later work date: queue empty, key deleted, one signal | AC5 |
| … › read of a disabled lounge: stopped, empty, stored entry cleared | PRE-15 Setting |
| … › read of a non-lounge room with a stale lounge entry deletes it; body has `queue: []` | slice-2 safety |
| … › removeFromLounge: head → skip with signal; unknown item → 200 unchanged, no signal; non-lounge room → 200 current state | AC4 |
| … › clearLounge signals only when the queue was non-empty; dropJukebox also drops the lounge key | AC5, ROO-01 |
| … › syncLounges touches only the scope org's keys and removes the hidden track from each; never throws | PRE-13, R6 |
| `src/server/music/lounge.db.test.ts` › add: refusal order — another org's room 404; not a lounge 409 `not_a_lounge`; super-admin 422 `not_allowed`; no active member row 422 `not_allowed`; not checked in 409 `not_checked_in`; checked in elsewhere 422 `not_checked_in_here`; unknown / other-org track 404; hidden 422 `track_hidden`; duplicate 409 `already_queued`; 11th 409 `queue_limit`; 51st 409 `queue_full`; no memory write and no signal on any refusal | AC2, R7 |
| … › add: a User, a Manager and an Admin checked in each add; FIFO order kept; checked-out member's items stay | AC2, AC3, PRE-15 leavers |
| … › add then hide: the hide's post-commit sweep removes the item (add holds the track `for share`, hide waits) | PRE-13, lock order |
| … › disable empties the queue and signals; a deactivated adder's items leave on the next read | AC5 |
| … › in a lounge: GET source lounge, hasJukebox false; play → 409 `no_jukebox`; playlist add → 409 `no_jukebox`; playlist rows kept | Scope bullet 4 |
| `src/app/api/rooms/[id]/music/queue/queue-routes.test.ts` › POST: no auth 401; non-uuid 404; bad body 400; no pool 503; each service refusal passes through; 200 no-store; scope from the token org; `ctx.access` passed | AC2, R7 |
| … › DELETE: User and Manager get 422 `not_allowed` with no service call and no DB access; Admin and the D86 super-admin reach the service; non-uuid room or item 404; 200 no-store | AC4, R7 |

## Approach
1. **Pure model** `src/lib/music/lounge.ts` (lib → lib only; imports `workDateUtc7` from `@/lib/presence/work-date`
   and `MUSIC_LIMITS`):
   - `LoungeItem = { id; trackId; memberId; durationMs }`, `LoungeState = { workDate; headStartedAtMs; items }` (items
     never empty; an empty queue is `undefined`).
   - `settle(s, now)`: `undefined` if `s.workDate !== workDateUtc7(new Date(now))` (day-end cut, Assumption 4); else pop
     heads while `now >= headStartedAtMs + head.durationMs`, each next head starting at `prev start + prev duration`.
   - `planAdd(s, item, now)` on a settled state: `already_queued` → `queue_limit` → `queue_full`, else append (empty →
     new state starting at `now`).
   - `removeItem(s, id, now)` and `trim(s, keep, now)`: a removed head makes the next start at `now`.
   - No timers anywhere.
2. **Store** `src/server/music/lounge-store.ts`: `Map<"org:room", LoungeState>`; `set(undefined)` deletes; `roomsOfOrg`
   scans keys with prefix `${org}:`. Own global `__simapLounge`. Serialisation reuses `getPlayback().queue` with the same
   `keyOf(org, room)` key, so jukebox reads/controls, lounge add/remove/read and clears for one room never interleave.
3. **Server** `src/server/music/lounge.ts` (imports `playback-store`, `lounge-store`, `org-scope`, `presence/sql`,
   `rooms/visibility`, `realtime`; never `playback.ts` or `library.ts`):
   - `normalizeLocked`: `settle`, then one `orgQuery` for the remaining items' facts
     (`music_tracks` shown, `members` active with `display_name`, ≤ 50 ids each), then `trim` items whose track is
     hidden/missing or whose adder is not active; store; `music` signal when rollover or trim changed anything
     (never for a plain track end).
   - `addToLounge(db, scope, sub, access, tier, roomId, trackId, deps, lounge)`: whole thing inside
     `deps.queue.run(keyOf(org, room))`. One `withTx`: lock in order **track row `for share`** (own select of
     `hidden, title, artist, duration_ms`), **member row `for share`** (`status = 'active'` by `sub`; skipped for
     `access === "super_admin"`), **room `for share of r`** with `visibleRoomSql("r", tier)` and `music_lounge`;
     then read the active presence (`PRESENCE_FROM` + `activeWhere`, work date `workDateUtc7(now)`, as
     `emotes.ts:63-74`). Evaluate refusals in the API-contract order. No advisory `simap.jukebox` lock (lounge add
     never touches `jukebox_playlist_entries`). After commit, still inside the task: `normalizeLocked`, `planAdd`,
     store, one signal, return the DTO. Every refusal returns before any memory write.
   - `removeFromLounge(db, scope, roomId, itemId)`: inside `queue.run`: room visible (admin) else 404; not a lounge or
     disabled → 200 current state; `normalizeLocked`, `removeItem`, signal if changed.
   - `readLoungeLocked(...)`: called by `readMusic` inside its task; disabled → clear entry (signal if it had items),
     return stopped/empty; else `normalizeLocked` and `loungeDto`.
   - `clearLounge(org, room)` (own `queue.run`), `syncLounges(db, scope, trackId)` (for each `roomsOfOrg`, `queue.run`
     trim by track; try/catch, logs only `{event: "lounge_sync_failed"}`).
   - No audit rows, no logging of ids (PRE-15 Queue storage).
4. **Jukebox side** `playback.ts`: `loadJukeboxRoom` returns `lounge`; `has_jukebox` is false in a lounge, so
   `reconcile` stops a playing jukebox with one signal and controls give 409 `no_jukebox`. `readMusic`: after
   `applyReconcile`, `l.lounge ? readLoungeLocked(...) : jukebox DTO` (and deletes a stale lounge entry when not a
   lounge). `dropJukebox` also deletes the lounge key (signal if it had items). New `stopRoomMusic`. `playlist.ts:48`
   same `and not r.music_lounge`.
5. **Hooks**: `disable.ts:213` → `stopRoomMusic`; delete already calls `dropJukebox` (`rooms.ts:318`, unchanged);
   `library.ts:272` → also `syncLounges` after a hide commits. Deactivation and day end are lazy (Assumptions 6, 4).
6. **Routes**: `queue/route.ts` POST: uuid → body → pool → `addToLounge(pool, ctx.scope, ctx.sub, ctx.access,
   ctx.tier, id, trackId)`. `queue/[itemId]/route.ts` DELETE: `if (!atLeast(ctx.tier, "admin")) return apiError(422,
   "not_allowed")` first, then uuids, pool, `removeFromLounge`. Both `dynamic = "force-dynamic"`, no-store.
7. **Errors and copy**: four codes in `error.ts` and `copy/api.ts`.

Rules: R1 (routes → server, lib; lib pure; every new server file starts with `import "server-only"`; `pnpm
check:layers`). R6 (all SQL via `orgQuery`; store keys start with the org id; `syncLounges` scans only the scope org;
names resolved per org). R7 (the only 401/403 come from `withAuth`; DELETE's 422 before any DB or memory access; add
refusals before any memory write; 422 is never re-sent by `apiFetch`, and a re-sent add is `already_queued`). R2 not
triggered (no schema change). R3 not touched. R4: slice 2 and SIM-161 stay out. R5: tests above.
Lock order (no cycle): no code path awaits `queue.run` while holding a DB lock (hide, disable, delete all call it
after commit); the add holds the room mutex while waiting for DB locks, which only delays that room's music reads.

## Specialist input used
- api-platform-engineer: adopted remove-by-item-id, check order with the Admin 422 first on DELETE, tx inside
  `queue.run` with track → member → room `for share` and no advisory lock, hide race reasoning, read-time hidden
  filter, `syncLounges` org-prefix sweep, `already_queued` before `queue_limit` before `queue_full`, no audit for queue
  edits, widening `source` additively. Rejected: explicit `room_disabled` on add (not in PRE-15; a disabled room has no
  check-ins, so it refuses as `not_checked_in`); `not_allowed` before `not_a_lounge` (room facts first, see
  Assumption 3); `lockTrackForPlaylistAdd` reuse (lounge needs title/duration, and importing `library.ts` from
  `lounge.ts` would create an import cycle with the hide hook); option (a) for the room setting (see slice 2).
- software-architect: adopted pure `src/lib/music/lounge.ts` with exact chaining, separate global for the lounge
  store, shared per-room mutex key, `stopRoomMusic`, lazy trim of hidden tracks and inactive adders on every read and
  write with a signal (positions precedent, covers every deactivation path), lounge treated as "no jukebox", 409
  `no_jukebox` for controls, the midnight cut, the SIM-158 coordination. Option 1 for the room setting goes to slice
  2. Rejected: making `MusicStateDto` a discriminated union (a flat additive shape keeps `toMusicState` callers and
  SIM-158 unchanged); `startsAtMs` per queue item (not in the spec).

## Assumptions
Marked **[confirm]** = Ming should explicitly confirm in the batch approval round.
1. **[confirm] Room setting route (slice 2):** the existing `PATCH /api/rooms/[id]` carries `musicLounge`; its wrapper
   goes from `tier: "admin"` to `tier: "manager"` with `if (!atLeast(ctx.tier, "admin")) return apiError(422,
   "not_allowed")` as the first line, exactly like `rooms/[id]/disable/route.ts`. Consequence: a Manager's PATCH of
   *any* room field changes from 403 `forbidden` to 422 `not_allowed`; a User stays 403. This meets PRE-15 / AC1
   literally and keeps the dialog save atomic. Alternative: keep 403 and amend the AC.
2. **[confirm] What counts as pending:** every unfinished item, the playing head included, for the 10-per-member
   limit, the 50 total and `already_queued`. A deactivated adder's *playing* item also leaves (the next starts at once).
3. Add refusal order: room 404 → `not_a_lounge` → `not_allowed` (super-admin / no active member row) → `not_checked_in`
   → `not_checked_in_here` → track 404 → `track_hidden` → `already_queued` → `queue_limit` → `queue_full`. An unknown
   or other-org track is 404 `not_found` (SYS-01; PRE-15 does not list it).
4. **[confirm] Midnight cut:** the queue, including a head still playing, ends at the UTC+7 day end (read as empty,
   no job). A client may play past midnight until its next re-read (at most one track, ≤ 10 min); SIM-161 should
   re-read at `min(track end, next UTC+7 midnight)`.
5. **[confirm] Jukebox in a lounge:** controls and playlist edits are refused with the existing 409 `no_jukebox`
   (`hasJukebox: false` in the read); the stored playlist rows are kept and come back when the room is unmarked. (The
   consults suggested keeping playlist edits allowed; refusing keeps one read shape per room and no hidden UI path.)
6. Deactivated adders are trimmed lazily on the next read / add / remove of that lounge (with a `music` signal), not by
   a hook in `members/manage.ts`; this covers `deactivateMember`, `requestMemberRemoval` and Identity-driven paths.
   Viewers who do not re-read keep the stale item until their track-end re-read.
7. Remove on a room that is not (or no longer) a lounge, or on a disabled lounge, returns 200 with the room's current
   state (the item is gone). A non-uuid item id is 404 `not_found`.
8. Add response is 200 with the room's lounge state (same convention as the playlist POST).
9. Lounge items keep ids and durations only; titles, artists and adder names are read from the DB on each read (no
   names in memory; renames show at once).
10. Restart empties every queue with no code (D174).
11. **Hotspots:** `src/lib/music/types.ts` (`MusicStateDto`) is read by SIM-158 (planned in parallel; it stays
    silent for `source !== "jukebox"`, so the widened `source` is what it expects); `src/lib/api/error.ts` and
    `src/ui/copy/api.ts` may also be edited by SIM-163 / SIM-158; `src/server/music/library.ts` may be edited by
    SIM-163 (rename/hide). Expect a rebase on whichever merges second; the changes are additive.

## Blocking questions
None (batch mode: open points resolved as Assumptions 1, 2, 4, 5, marked [confirm]).

## Split proposal
Estimated size of the full ticket: ~650 non-test lines plus ~800 test lines, above one implement/review cycle (L,
ticket says M). Proposed:
- **Slice 1 = SIM-160 (this plan):** queue model, store, add/remove API, lounge read, jukebox silent in a lounge,
  disable / delete / hide / deactivation / day-end clears. ACs 2, 3, 4, 5 (except unmarking). Still on the large side
  (~450 non-test lines), mostly the server module.
- **Slice 2 = new ticket "Music lounge: Admin toggle in the room edit dialog"** (Depends on SIM-160, size S, no
  High path): `src/lib/validate/room.ts` (separate PATCH keys, `musicLounge` boolean; create stays without it),
  `src/lib/rooms/types.ts` + `src/server/rooms/rooms.ts` (`RoomDto.musicLounge`, `ROOM_SELECT`, `lockRoom` reads the
  flag, explicit `music_lounge = $n` only when changed, a patch with only an unchanged flag writes nothing and returns
  200, audit `room.music_lounge` `{from, to}` only on change, after commit: mark → `stopJukebox`, unmark →
  `clearLounge`, one `music` signal), `src/app/api/rooms/[id]/route.ts` (Assumption 1), `src/ui/rooms/room-form.ts` +
  `RoomFormDialog.tsx` (`DialogCheckbox` in edit mode) + `src/ui/copy/rooms.ts`, tests in `src/app/api/rooms/route.test.ts`
  (Manager PATCH 403 → 422), `rooms.db.test.ts`, `room-form.test.ts`, and the `RoomDto` fixtures that gain
  `musicLounge`. Covers AC1 and the unmark half of AC5.
