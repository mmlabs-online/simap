# SIM-160 consult: software-architect (read-only)

## Findings
1. **No migration is needed, so the ticket stays off the High paths.** `rooms.music_lounge boolean not null default false` already exists: `db/migrations/20261208170000_music.sql:80`, added by SIM-153 as the PRE-15 expand step, and `scripts/schema-check.mjs` already checks it. No code under `src/` reads it yet. As long as the plan stays out of `db/migrations/**`, `src/server/http/**` and `**/auth*`, the High gate does not fire. The security reviewer still runs, because the change touches `src/server/` and the ticket has the security area.
2. **The room edit route conflicts with AC1.** `PATCH /api/rooms/[id]` (`src/app/api/rooms/[id]/route.ts:27`) uses `withAuth(..., { tier: "admin" })`, so a Manager gets **403 `forbidden`** from the wrapper. AC1 and PRE-15 want **422 `not_allowed`**. The repo already has a pattern for this in `rooms/[id]/disable/route.ts` and `music/control.ts`: the wrapper allows the lower tier, and the first line of the handler is `if (!atLeast(ctx.tier, "admin")) return apiError(422, "not_allowed")`.
3. **`updateRoom` can't take the flag as it is.** In `src/server/rooms/rooms.ts:141-190`, `COLUMNS` interpolates key names straight into SQL. A camelCase `musicLounge` key has no matching column, and a patch carrying only the flag must still produce valid SQL. It also writes a `room.update` audit row even when nothing changed. `ROOM_SELECT`/`RoomDto` don't expose the flag, and `validateRoomPatch` rejects the key as unknown (`KEYS` at `src/lib/validate/room.ts:14`).
4. **The jukebox store sits next to the queue.** `src/server/music/playback-store.ts` keeps a `Map<"org:room", Playback>`, a `RoomQueue` that runs tasks one at a time per key, and an injected `now`, all on `globalThis.__simapPlayback` via `??=`. Playback is pure in `src/lib/music/playback.ts`: `reconcile` / `advance` / `decide`, with no timer. `MusicStateDto` is hard-coded to `source: "jukebox"` (`src/lib/music/types.ts:54-67`).
5. **The stop hooks are wired today for the jukebox only:**
   - disable: `src/server/rooms/disable.ts:213` → `stopJukebox`
   - delete: `src/server/rooms/rooms.ts:318` → `dropJukebox`
   - layout save: `src/server/layout/save.ts:273` → `stopJukebox` (not relevant to a lounge)
   - track hide: `src/server/music/library.ts:272` → `syncJukeboxes(affected)`. `affected` comes from the DB playlist rows, so it will never contain lounge rooms.

   Nothing runs on member deactivation, which has at least two paths: `deactivateMember` and `requestMemberRemoval` in `src/server/members/manage.ts`.
6. **The check-in gate already exists.** `sendEmote` (`src/server/emotes/emotes.ts:53-74`) uses `PRESENCE_FROM` + `activeWhere` + `workDateUtc7(now)` → 409 `not_checked_in` / 422 `not_checked_in_here`. One difference: emotes return **409 `not_checked_in`** for the D86 super-admin, while PRE-15 wants **422 `not_allowed`** when there is no member row. Don't copy that line.
7. **Positions already clean up lazily.** `listRoomPositions` (`src/server/positions/positions.ts:229-260`) drops entries on read when the member is no longer actively checked in (deactivation, day change and so on), with no hooks. That is the precedent for trimming the queue on read.

## Recommendations
**R-A. Where the flag lives (AC1).**
- **Option 1 (recommended; matches the ticket's "room edit route and dialog"):** add `musicLounge?: boolean` to `validateRoomPatch` and `RoomDto`. Lower the PATCH wrapper to `tier: "manager"`, and make the 422 Admin check the first line of the handler, before reading the id or body (R7). DELETE stays `admin`.
  - In `updateRoom`, map `musicLounge` → `music_lounge` explicitly (not through `COLUMNS` interpolation). Lock the row, read the old value, and write a separate audit entry only when the value changes, e.g. `room.music_lounge` with `{from, to}`, or add it to `room.update` meta. OQ-164 requires the audit.
  - After commit: on mark, call `stopJukebox(org, room)`; on unmark, clear the lounge (R-D). Signal `music` either way.
  - Cost: Manager PATCH responses change from 403 to 422 for every field, and the existing route tests must change. This is consistent with ROO-03, and a 422 is never re-sent by `apiFetch`.
- **Option 2:** a separate `PUT /api/rooms/[id]/music/lounge {lounge}`, shaped like `controlRoute`. The blast radius is smaller, but the dialog has to make two non-atomic calls.

**R-B. Queue store, next to the jukebox store with the same serialisation.**
- Add a `LoungeStore`: `Map<"org:room", LoungeState>` with `LoungeState = { workDate: string; items: Item[]; headStartedAtMs: number }` and `Item = { id: uuid; trackId; memberId; durationMs; addedAtMs }`.
- Store ids and durations only. Resolve title, artist and adder name from the DB on read, so renames are picked up and no names sit in memory.
- **Use the same `deps.queue.run(keyOf(org, room))` as the jukebox.** Lounge add/remove/read, jukebox control and the mark toggle then serialise on one per-room key. That is what makes "one source per room" and "toggle while an add is in flight" safe. The toggle's clear must be queued after the DB commit, so an add that read the old flag gets cleared afterwards.
- Hot-reload gotcha: `globalThis.__simapPlayback ??= {...}` won't add a new field to an object that already exists. Use a separate global (`__simapLounge`) or initialise the field on its own.
- Delete the map key when the queue becomes empty.

**R-C. Pure FIFO logic in `src/lib/music/lounge.ts`** (unit-testable; covers AC3).
- `advanceQueue(state, now)` pops the head while `now >= headStartedAt + head.durationMs`. Each next head starts at `prevStart + prevDuration`, **not at `now`**. Otherwise listeners drift and the "result equals a timer's" rule in PRE-13 breaks.
- When the queue is empty, the next add starts at `now`.
- Removing the playing head (Admin skip) or dropping it (hidden track or deactivated adder) starts the next item at `now`.
- `checkAdd(state, memberId, trackId)` returns `queue_full` (50), `queue_limit` (10 per member), or `already_queued`.
- Day end: if `state.workDate !== workDateUtc7(now)` the queue reads as empty. Also cap `advance` at the next UTC+7 midnight.
- Put the limits in `MUSIC_LIMITS`: `loungeQueueMax: 50`, `loungePerMember: 10`.

**R-D. One stop/drop API per room instead of a second set of hooks.** Rename or extend into `stopRoomMusic(org, room)`, which stops the jukebox **and** empties the lounge queue, and `dropRoomMusic`. Then `disable.ts:213` and `rooms.ts:318` each change one line.
- Unmark → empty the queue. Mark → stop the jukebox. Re-enable does nothing.
- Restart needs no code (memory only, D174).

**R-E. Belt-and-braces hooks for hidden tracks and deactivated adders.**
- *Eager:* after a hide commits in `library.ts`, add `syncLounges(org)`. It scans the org's in-memory keys (prefix `org:`; R6 holds because it never touches another org), removes the hidden track, moves the head on if needed, and signals.
- *Lazy backstop on every read and write:* one query, `select t.id, t.title, t.artist, m.id, m.display_name … where t.org_id=$1 and t.id = any($2) and not t.hidden` plus `members.status='active'` for the adder ids (≤ 50 ids). Drop any item that fails it. This covers every deactivation path (`deactivateMember`, `requestMemberRemoval`, any Identity-driven one) with no hook in `manage.ts`, following the positions precedent. If the lazy trim changes the queue, send a `music` signal.

**R-F. Add route** (`POST /api/rooms/[id]/music/queue`): wrapper `tier: "user"`. Suggested order of checks:
1. uuid
2. body `{trackId}`
3. pool
4. then, inside the per-room task:
   - room visible, else 404
   - `music_lounge`, else 409 `not_a_lounge`
   - active member row, else 422 `not_allowed` (D86 super-admin)
   - active check-in, else 409 `not_checked_in`; in another room, 422 `not_checked_in_here`
   - track in the org, else 404 `not_found`; hidden, 422 `track_hidden`
   - limits

A disabled room is refused naturally, because nobody can be checked in there. Return the new read body.

**R-G. Remove route** (`DELETE /api/rooms/[id]/music/queue/[itemId]`): the first line is the Admin check, else 422 `not_allowed` (AC4). **Key it by server item id, not track id.** Otherwise a re-sent DELETE could remove the same track after someone re-adds it. An unknown or gone item, or a room that is no longer a lounge, returns 200 with the current state.

**R-H. Read DTO.** Turn `MusicStateDto` into a union on `source: "jukebox" | "lounge"`, keeping the shared playback fields (`status`, `track`, `startedAtMs`, `pausedOffsetMs`, `serverTimeMs`) at top level so one client player serves both. The lounge variant adds `queue: {id, track, addedBy:{memberId,name}, startsAtMs}[]` (head first) and has no pause.
- In `loadJukeboxRoom`, select `r.music_lounge` and add `lounge` to `RoomFacts`. `reconcile` should then treat a lounge like "no jukebox", so the jukebox reads as stopped and its playlist is kept.
- `controlJukebox` in a lounge: refuse with the existing 409 `no_jukebox` rather than inventing a code (see open question 2). Playlist edits stay allowed.

**R-I. Tests.**
- Pure: advance chaining, the day-end cut, limits, skip on head removal.
- Store: serialisation with the jukebox key.
- Routes: each AC2 and AC4 code; Manager 422 on PATCH; audit only on change.
- `test:db`: the mark toggle with the audit row, and the lazy trim of a deactivated adder and a hidden track.

## Risks
- **SIM-158 ordering.** SIM-158 isn't merged and was written against a jukebox-only DTO. If SIM-160 merges first, a SIM-158 player could play a lounge to every viewer, with falloff from a jukebox that doesn't exist. Ask SIM-158 to switch on `source` and stay silent for `"lounge"` until SIM-161 adds the checked-in-only, room-wide rule. This is UX only, not a security issue: any member can already fetch the track file (PRE-13), so "who hears" is enforced on the client by design.
- **Day-end overrun.** A client playing across UTC+7 midnight keeps playing until its next re-read, up to 10 minutes. Either cap `advance` at midnight and have SIM-161 re-read at `min(trackEnd, dayEnd)`, or accept the overrun.
- **Signals on lazy trims.** If the plan relies only on lazy trimming for deactivation, viewers see the stale item until their next read. Signalling when a read trims the queue fixes it, at the cost of re-reads triggered by reads; the trim happens at most once, so there is no storm.
- **Memory.** At most 50 small items per lounge room, ids only, and keys are deleted when empty. A queue from yesterday that is never read lingers until the next read or restart, bounded by the number of lounge rooms. This is negligible.
- Changing PATCH to manager tier (Option 1) relies on the first-line Admin check. Ask the security reviewer to confirm nothing runs before it.
- Restart loses the queue: accepted (D174).

## Open questions (for Ming or the planner)
1. **What counts as "pending"?** Does the playing head count towards the 10 per member, the 50 total and `already_queued`? Does a deactivated adder's *playing* item stop? Suggested default: yes to all, one definition (every unfinished item), which keeps the filter simple.
2. **Jukebox controls in a lounge** (`play`/`skip`/`pick`): reuse 409 `no_jukebox`, or add a new code? PRE-15 only says the controls are hidden.
3. **Option 1 or Option 2** for the mark (R-A): changing every Manager PATCH response from 403 to 422 is a small contract change and needs to be acknowledged.
4. **Track not in the org on add:** 404 `not_found` (as per SYS-01) is assumed; the spec doesn't list it.
5. **The playing head at midnight:** cut at midnight, or let it finish? The spec says "empties at the day end", which reads as a cut.

Files: `db/migrations/20261208170000_music.sql`, `src/server/music/playback-store.ts`, `src/server/music/playback.ts`, `src/server/music/library.ts`, `src/lib/music/playback.ts`, `src/lib/music/types.ts`, `src/app/api/rooms/[id]/route.ts`, `src/app/api/rooms/[id]/music/control.ts`, `src/server/rooms/rooms.ts`, `src/server/rooms/disable.ts`, `src/lib/validate/room.ts`, `src/server/emotes/emotes.ts`, `src/server/positions/positions.ts`, `src/server/members/manage.ts`, `.claude/loop.config.md`.
