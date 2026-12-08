Status: READY

# Plan — SIM-164: Jukebox playlist edit API: add, remove, reorder (audited)

## Scope summary
- `docs/spec-v1.md` PRE-14 *Playlist (stored)* (l.1772-1775): "Each room has one jukebox playlist: an ordered list of
  library tracks, at most 100 entries, a track at most once. It belongs to the room, not to the placed fixture … It is
  deleted with the room (ROO-01). Playlist edits are audited (SYS-03) and org-scoped (R6)."
- PRE-14 *Controls: Admin only* (l.1776-1779): "An Admin … adds (from the library), removes and reorders entries. A
  Manager or User is refused with 422 `not_allowed`; a room with no placed jukebox 409 `no_jukebox`; … another org's
  room 404 (SYS-01). Auth refusals only from the auth wrapper, before any change (R7)."
- PRE-14 *Order* (l.1780-1781): "Removing the playing entry moves on to the next."
- PRE-14 *Idempotent* (l.1783): "(R7: `apiFetch` re-sends once on 401/403)". Re-sent edits must therefore be safe.
- PRE-13 *Hide, never delete* (l.1725-1728): a hidden track "cannot be added to a playlist or queue (422
  `track_hidden`)". "it does not return to the playlists it left."
- PRE-13 *Playback state* (l.1739-1740): "Every change (… a playlist edit that changes the current track) sends a
  data-free `music` room signal (D93)".
- Data model l.158: "JukeboxPlaylistEntry … unique (org, room, track) and (org, room, position) … Edits are audited."
- OQ-163 default (l.2804-2807): "every music read and write is scoped by the token's `org` (another org's room or track
  is 404) … every domain refusal is 409/422".
- OQ-164 default (l.2809-2810): "library uploads, renames and removals, playlist edits and the lounge mark are
  audited; play, pause, skip, pick … are not".
- D173 (music, phase B jukebox first) and D174 (music ahead of the points tickets). D174 does not change playlists.
- SIM-157 `plan.md` `## Split proposal`, slice 2: the draft contract. The ticket's Scope section repeats it.
- R6, R7 (CLAUDE.md).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | An Admin adds, removes and reorders. A Manager or User gets 422 `not_allowed`. Another org's room is 404. No jukebox is 409 `no_jukebox`. | `playlist-routes.test.ts`: "User and Manager → 422 not_allowed, service not called" for all three routes, and "Admin and D86 super-admin reach the service". `playlist.db.test.ts`: "Admin add/remove/reorder happy path", "another org's room → 404", "no jukebox fixture → 409 no_jukebox". |
| 2 | A duplicate add, removing an absent entry and the same order return 200 and change nothing. The 101st entry is 409 `playlist_full`. A hidden track is 422 `track_hidden`. A stale reorder is 409 `playlist_changed`. | `src/lib/music/playlist.test.ts` › `planEdit` no-op, full and changed cases. `playlist.db.test.ts` › "no-ops: 200, rows unchanged, no audit row, zero signals", "100 entries → add 409 playlist_full", "hidden track → 422 track_hidden", "stale reorder → 409 playlist_changed". |
| 3 | Positions stay dense 0..n-1 under concurrent edits and hides (DB test). | `playlist.db.test.ts` › the concurrency cases (add vs hide on the same track, remove vs reorder, two adds at 99, edits vs hides across rooms). After each, `positions = [0..n-1]`. |
| 4 | Each committed edit writes one audit row and sends one `music` signal. Removing the playing entry moves playback to the next entry. | `playlist.db.test.ts` › "each committed edit: exactly one audit row (action, entity room, meta) and exactly one signal (org, room, music)". "remove the playing entry → state plays the next entry, started now, exactly one signal". |

Manual check (`pnpm dev`, local DB):
1. Place a jukebox in a room with the layout editor and upload 2-3 tracks.
2. As an Admin, POST `/api/rooms/<id>/music/playlist {trackId}` for each, PUT `…/playlist/order` with the reversed
   list, and DELETE `…/playlist/<trackId>`. GET `/api/rooms/<id>/music` shows the list each time.
3. As a User, the same calls give 422 `not_allowed`.

## Ming verification after merge
None. The editor UI is SIM-159.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/music/playlist.ts` (new) | Pure `PlaylistEdit` type and `planEdit(currentIds, edit)`, which returns a no-op, a refusal code, or the write to make. | Pure logic first. The no-op, full and permutation rules live here, with unit tests. | no |
| `src/lib/music/playlist.test.ts` (new) | Unit tests of `planEdit`. | R5 | no |
| `src/lib/validate/music.ts` (+ `music.test.ts`) | Add `validatePlaylistAddBody` and `validatePlaylistOrderBody`. | Validation at the boundary (R1, `src/lib/validate/`). | no |
| `src/server/music/playlist-sql.ts` (new) | `lockJukeboxPlaylists(c, scope)` (the `simap.jukebox:<org>` advisory xact lock) and `renumberPlaylists(c, scope, roomIds)` (the dense one-UPDATE renumber, moved out of `library.ts`). | One shared lock string and one renumber for both callers. A separate file avoids a `library.ts` ↔ `playlist.ts` import cycle. The ticket's file list did not name it; recorded here for R4. | no |
| `src/server/music/playlist.ts` (new) | `editPlaylist(db, scope, actorSub, roomId, edit, deps)`: the transaction, audit and post-commit sync and signal. Returns `MusicStateDto`. | The ticket's named file. | no |
| `src/server/music/playback.ts` | Export `applyReconcile` and `keyOf` unchanged, for reuse by `playlist.ts`. SIM-157 behaviour does not change. | One reconcile-and-store step, not a copy. | no |
| `src/server/music/playlist.db.test.ts` (new) | DB tests for AC 1-4. | AC 1-4 | no |
| `src/server/music/library.ts` (+ `library.db.test.ts`) | `setTrackHidden` takes `lockJukeboxPlaylists` when hiding, after the unchanged-state early return and before its UPDATE. It uses `renumberPlaylists` in place of the inline SQL. | The ticket's lock order. Today the hide takes no advisory lock (consult finding 1). | no |
| `src/app/api/rooms/[id]/music/playlist/edit.ts` (new, not a route) | `playlistRoute(...)` helper: the shared check order for the three routes. | One copy of the auth, id, body and pool order. `controlRoute` does not fit (consult). | no |
| `src/app/api/rooms/[id]/music/playlist/route.ts` (new) | POST add. | API | no |
| `src/app/api/rooms/[id]/music/playlist/[trackId]/route.ts` (new) | DELETE remove. | API | no |
| `src/app/api/rooms/[id]/music/playlist/order/route.ts` (new) | PUT reorder. | API | no |
| `src/app/api/rooms/[id]/music/playlist/playlist-routes.test.ts` (new) | Route tests for every refusal and for the check order. | Ticket test plan, R7 | no |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | Append `playlist_full` and `playlist_changed`, each with English copy. | `satisfies Record<ApiErrorCode, string>` requires both. | no |

No file matches a High path. The plan does not touch `src/server/http/**` (`withAuth`, `apiError` and `orgQuery` are
used unchanged), `**/config.*`, `src/server/**/auth*`, `.env.example` or any `.sql` file. **Gate: none.** The security
auditor still runs, because `src/server/` changes.

## Data model / migration
None. `jukebox_playlist_entries` already exists (`db/migrations/20261208170000_music.sql:61-77`). It has:
- the pkey `(org_id, room_id, track_id)`;
- the position key `deferrable initially immediate`, checked at the end of each statement;
- the check `position between 0 and 99`;
- the room FK with cascade, and the track FK with restrict.

`MUSIC_LIMITS.playlistMax` (100) is already pinned to the check by `sql-sync.test.ts`.

## API contract
All routes are under `src/app/api/rooms/[id]/music/playlist`. Every 2xx body is the SIM-157 `MusicStateDto`
(`src/lib/music/types.ts`), whose `playlist` is in position order, so SIM-159 needs no second GET. Every response
carries `Cache-Control: no-store`.

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/[id]/music/playlist` | `{ "trackId": uuid }` exactly | 200 `MusicStateDto` (the entry is appended last; a duplicate is a no-op) | 422 `not_allowed`, 404 `not_found` (bad or other-org room; unknown or other-org track), 400 `invalid_request`, 503 `unavailable`, 409 `no_jukebox`, 422 `track_hidden`, 409 `playlist_full` | Admin, including the D86 grant |
| DELETE | `/api/rooms/[id]/music/playlist/[trackId]` | no body (ignored) | 200 `MusicStateDto` (an absent entry is a no-op) | 422 `not_allowed`, 404 (bad or other-org room; malformed `trackId`), 503, 409 `no_jukebox` | Admin |
| PUT | `/api/rooms/[id]/music/playlist/order` | `{ "trackIds": uuid[] }` exactly: 0-100 distinct canonical uuids, the full new order | 200 `MusicStateDto` (the same order is a no-op) | 422 `not_allowed`, 404, 400 (malformed, more than 100, or duplicates), 503, 409 `no_jukebox`, 409 `playlist_changed` (well-formed, but not a permutation of the current entries) | Admin |

**Check order** (R7). It matches `control.ts`:
1. `withAuth({tier:"user"})` gives the only 401 and 403.
2. `atLeast(ctx.tier,"admin")`, else 422 `not_allowed`. This runs before params, body, pool or DB.
3. Non-canonical room `id`: 404. On DELETE, a non-canonical `trackId`: 404.
4. Body: `readJson`, then the validator. Failure is 400. POST and PUT only.
5. No pool: 503.
6. Domain, in this order: room not in the org (404), `no_jukebox` (409), then on add only the track (404 unknown, 422
   `track_hidden`), then `planEdit` (no-op, `playlist_full`, `playlist_changed`).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/music/playlist.test.ts` › add: a new id on n<100 gives `{write:"add", position:n}`; an id already present is a no-op, also at 100; a new id at 100 gives `playlist_full` | AC 2 |
| … › remove: a present id gives `{write:"remove"}`; an absent id is a no-op (also on an empty list) | AC 2 |
| … › reorder: the same order is a no-op (incl. `[]` on an empty list); a true permutation gives `{write:"reorder"}`; a missing id, an extra id or a shorter or longer list gives `playlist_changed` | AC 2 |
| `src/lib/validate/music.test.ts` › add body: exactly `{trackId}`, canonical uuid; extra keys, an uppercase or non-uuid value, or a non-object give 400 | boundary |
| … › order body: exactly `{trackIds}`; 0 and 100 ids are accepted; 101 ids, a duplicate, a non-uuid entry, a non-array or extra keys give 400 | boundary |
| `src/app/api/rooms/[id]/music/playlist/playlist-routes.test.ts` › each route: User and Manager give 422 `not_allowed` with no service call, even with a bad room id and no pool (422 comes before 404 and 503); Admin and D86 super-admin reach `editPlaylist` with the token's scope and `ctx.sub`; a non-uuid room id gives 404; DELETE with a malformed `trackId` gives 404; POST and PUT with a bad JSON or bad body give 400 with no service call; no pool gives 503; service refusals pass through (404, 409 `no_jukebox`, 422 `track_hidden`, 409 `playlist_full`, 409 `playlist_changed`); 200 is `no-store` | AC 1, R7 |
| `src/server/music/playlist.db.test.ts` › Admin add appends at position n; remove closes the gap; reorder applies the given order; each returns a `MusicStateDto` whose `playlist` matches the rows | AC 1 |
| … › another org's room is 404; another org's track on add is 404; a room without a jukebox gives 409 `no_jukebox` on all three, even when the add's track is hidden (room checks first) | AC 1, R6 |
| … › a disabled room with a jukebox: add, remove and reorder succeed (see Assumption 1); the state stays stopped | Assumption 1 |
| … › no-ops: a duplicate add, removing an absent (but well-formed or unknown) id, and the same order return 200 with no row change, no audit row and zero signals | AC 2 |
| … › 100 entries: add of a new track gives 409 `playlist_full`; add of an existing one gives 200 no-op | AC 2 |
| … › a hidden track gives 422 `track_hidden`; a hide then a show does not restore its entries | AC 2, PRE-13 |
| … › stale reorder (a missing id, an extra id, an id from a concurrent add) gives 409 `playlist_changed` | AC 2 |
| … › each committed edit writes exactly one audit row: `jukebox.playlist_add` / `_remove` / `_reorder`, entity `room`, `entity_id` = room, and meta as in Approach 5 | AC 4 |
| … › each committed edit sends exactly one `signalRoomLocal(org, room, "music")`, both while stopped and while playing | AC 4 |
| … › removing the playing entry: the store plays the next entry (in the old order) from `now`, with exactly one signal. Removing the last playing entry wraps to the first. Removing the only entry stops with `resumeTrackId` kept. Reorder while playing keeps the current track and `startedAtMs`. | AC 4, PRE-14 Order |
| … › concurrent add and hide on the same track: either the add wins and the hide then deletes the entry, or the add gets 422. Both finish with no deadlock, and positions are dense. | AC 3 |
| … › concurrent remove and reorder on the same room: one succeeds, the other gets 200 or 409 `playlist_changed`; positions are dense | AC 3 |
| … › two concurrent adds of different tracks at 99 entries: exactly one 200 and one 409 `playlist_full`; 100 rows, positions 0..99 | AC 3 |
| … › a burst of mixed adds, removes, reorders and hides across two rooms of one org (`Promise.all`): no error, and every room's positions are 0..n-1 | AC 3 |
| `src/server/music/library.db.test.ts` › the existing hide tests still pass; a hide that waits on a held `simap.jukebox:<org>` lock (opened by a test transaction) completes after release | lock wiring |

DB fixtures follow `playback.db.test.ts:30` (`fixture({jukebox, disabled})`) and the `vi.mock("@/server/realtime")`
signal spy at l.9. Each test resets `globalThis.__simapPlayback = undefined` in `afterEach`, as SIM-157 does.

## Approach
1. **Pure model, `src/lib/music/playlist.ts`:**
   - `PlaylistEdit = {kind:"add", trackId} | {kind:"remove", trackId} | {kind:"reorder", trackIds}`.
   - `planEdit(current: string[], e)` returns one of:
     - `{kind:"noop"}`;
     - `{kind:"refuse", code:"playlist_full"|"playlist_changed"}`;
     - `{kind:"add", position}`, `{kind:"remove"}` or `{kind:"reorder", trackIds}`.
   - Rules:
     - Add: an id already present is a no-op, checked before the cap. Then `current.length >= MUSIC_LIMITS.playlistMax`
       gives `playlist_full`. Otherwise the position is `current.length`.
     - Remove: an absent id is a no-op.
     - Reorder: the lists must have the same length and the same set, else `playlist_changed`. An identical sequence
       is a no-op.
2. **Validators** in `src/lib/validate/music.ts`, next to `validatePickBody` and reusing `isPlainObject`, `bad` and
   `isCanonicalUuid`:
   - `validatePlaylistAddBody`.
   - `validatePlaylistOrderBody`: array length ≤ `MUSIC_LIMITS.playlistMax`, every entry a canonical uuid,
     `new Set(ids).size === ids.length`.
   - The boundary: malformed input is 400 `invalid_request`. A well-formed but stale list is 409 `playlist_changed`.
3. **Shared SQL, `src/server/music/playlist-sql.ts`** (`import "server-only"`):
   - `lockJukeboxPlaylists(c, scope)` runs
     `select pg_advisory_xact_lock(hashtextextended('simap.jukebox:' || o.org_id::text, 0)) from (select $1::uuid as org_id) o where o.org_id = $1::uuid`
     through `orgQuery`. This is the same form as `LOCK` in `library.ts:90`, but a separate key: the upload lock
     `simap.music:` must not queue behind playlist edits.
   - `renumberPlaylists(c, scope, roomIds)` holds the exact UPDATE now at `library.ts:258-266`, moved here.
4. **`setTrackHidden`** (`library.ts:228-282`):
   - Keep `lockRow` and the not-found and unchanged early returns.
   - Then, only when `hidden` is true, `await lockJukeboxPlaylists(c, scope)` before the `update music_tracks`.
   - Replace the inline renumber with `renumberPlaylists`.
   - Update the lock-order doc comment (l.225-226) to: track row → `simap.jukebox` advisory → entries.
   - Showing needs no advisory lock (it touches no entries).
5. **Domain, `src/server/music/playlist.ts`** (`import "server-only"`; imports `library.ts` for
   `lockTrackForPlaylistAdd`, `playback.ts`, `playback-store.ts`, `playlist-sql.ts`, `audit/write`, `db/tx`,
   `http/org-scope`, `realtime`, `@/lib/*`). `editPlaylist(db, scope, actorSub, roomId, edit, deps = getPlayback())`:
   - In `withTx`:
     1. **Add only:** `const t = await lockTrackForPlaylistAdd(c, scope, trackId)`. Keep the result and do not return
        yet. The track row is now share-locked, so the lock order holds while the room checks still come first to the
        caller.
     2. `lockJukeboxPlaylists(c, scope)`.
     3. Room:
        `select r.disabled_at is not null as disabled, exists(select 1 from layout_fixtures f where f.org_id = r.org_id and f.room_id = r.id and f.sprite_key = $3) as has_jukebox from rooms r where r.org_id = $1 and r.id = $2 and ${visibleRoomSql("r","admin")} for share of r`.
        No row gives 404. `!has_jukebox` gives 409 `no_jukebox`.
     4. Add only: if `!t.ok`, return `t` (404 or 422 `track_hidden`).
     5. `select track_id from jukebox_playlist_entries where org_id = $1 and room_id = $2 order by position`.
        Hidden tracks never have entries, so this list equals the shown playlist (consult).
     6. `planEdit`. On a refusal, return it. On a no-op, commit nothing and continue to the post-commit step with
        `edited:false`.
     7. Write:
        - **Add:** `insert … select o.org_id, $2, $3, $4 from (select $1::uuid as org_id) o where o.org_id = $1::uuid`.
          The duplicate was ruled out under the locks, so there is no `ON CONFLICT`.
        - **Remove:** `delete … where org_id = $1 and room_id = $2 and track_id = $3 returning position`, then
          `renumberPlaylists(c, scope, [roomId])`.
        - **Reorder:** one statement:
          `update jukebox_playlist_entries e set position = u.ord - 1 from unnest($3::uuid[]) with ordinality as u(track_id, ord) where e.org_id = $1 and e.room_id = $2 and e.track_id = u.track_id and e.position <> u.ord - 1`.
          The deferrable key is checked at the end of the statement.
     8. `writeAudit(c, scope, {actorSub, action, entity:"room", entityId: roomId, meta})`. The meta is:
        - add: `{trackId, position, size}`;
        - remove: `{trackId, position, size}`;
        - reorder: `{size}`.

        `size` is the playlist length after the edit. There are no titles in meta.
     9. Read the snapshot inside the transaction: the shown playlist with title, artist and duration, plus `disabled`
        and `hasJukebox`, in the shape of `loadJukeboxRoom`.
   - **After commit** (never inside the transaction), `afterEdit(db, scope, roomId, snapshot, edited, deps)`. It never
     throws.
     - Inside `deps.queue.run(org:room)`:
       1. Load fresh with `loadJukeboxRoom(db, scope, "admin", roomId)`. If that throws, use the snapshot and log
          `{event:"jukebox_sync_failed"}` (no ids, PRE-13).
       2. Reconcile the stored state (`?? STOPPED`) against the list. Store it as `applyReconcile` does.
       3. Signal **once** if `edited || rec.signal`.
       4. Return `toMusicState(...)`.
     - This is consult option (b), and replaces `syncJukeboxes` for this path. Removing the playing entry yields one
       signal, not two. Reconcile picks the next entry from the stored pre-edit `list`, so "removing the playing entry
       moves on to the next" holds with no change to `reconcile`.
     - An outer try/catch around the queue run logs `jukebox_sync_failed` and returns a DTO built from the snapshot and
       the current store state. A committed edit is never turned into a 500.
   - Export the shared reconcile-and-store step from `playback.ts` (rename `applyReconcile` → export it unchanged, plus
     `keyOf`) rather than duplicating it. This is the only `playback.ts` change. Add `playback.ts` to the touched files
     (no behaviour change for SIM-157 paths).
6. **Routes:**
   - `playlist/edit.ts` exports `playlistRoute<P>(o: {needsBody, parse(body, params) → PlaylistEdit | null, trackParam?: boolean})`.
     It returns a `withAuth<P>` handler with the check order in `## API contract`. It calls
     `editPlaylist(pool, ctx.scope, ctx.sub, id, edit)` and maps refusals with `apiError(r.status, r.code)`.
   - Each `route.ts` has `export const dynamic = "force-dynamic"` and a few lines.
   - Next resolves the static `playlist/order` before `playlist/[trackId]`. A DELETE on `order` therefore gets a 405,
     which is harmless.
7. **Errors and copy.** Append `playlist_full` and `playlist_changed` to `API_ERROR_CODES` after `playlist_empty`. Copy:
   - `playlist_full`: "The playlist is full (100 tracks). Remove a track first."
   - `playlist_changed`: "The playlist changed. Reload and try again." This mirrors `invalid_order`.
8. **Rules:**
   - R1: the lib files are pure, and the new server files start with `import "server-only"`. The routes import only
     `@/server/*` and `@/lib/*`. `pnpm check:layers` checks this.
   - R6: every query goes through `orgQuery` with `org_id = $1`. The advisory key includes the org. Store keys are
     `org:room`.
   - R7: the 422 Admin refusal comes before any access. No 401 or 403 is returned outside the wrapper. Every domain
     refusal is returned before any write in the transaction. A post-commit failure stays 200.
   - R2: no migration. R3: no env. R5: the tests above.
   - SYS-03 and OQ-164: one audit row per committed edit and none per no-op.
9. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test` and `pnpm build`. Also run
   `pnpm test:db` locally if a DB is available; CI runs it.

Rough size: production about 380 lines (lib 60, validators 30, SQL helpers 30, domain 170, routes 80, library 10).
That fits one cycle.

## Specialist input used
**api-platform-engineer, adopted:**
- The `control.ts` check order, with a sibling wrapper instead of reusing `controlRoute`.
- The validators next to `validatePickBody`.
- 404 for a malformed DELETE `trackId`.
- The insert-if-absent check by the pkey, done under the locks.
- Count under the locks for `playlist_full`. The check constraint is only a backstop.
- The full-set permutation check.
- `writeAudit` with `entity:"room"` inside the transaction, and no audit row on a no-op.
- The required advisory lock in `setTrackHidden` (finding 1), kept after the early returns.
- A separate `simap.jukebox:` key in the same SQL form, from one shared place (finding 2).
- The room re-read `for share` inside the transaction, with `visibleRoomSql("r","admin")` (finding 3).
- Option (b) for signals (finding 5): one post-commit step in the room queue, signalling once if `edited || rec.signal`.
- Post-commit only, and never a 500 after a commit (finding 6).
- Append the new entry at the end.
- One-statement renumber and reorder.
- The 400 vs 409 boundary.
- Every DB test it lists.

**api-platform-engineer, changed:**
- Remove uses the shared `renumberPlaylists`, not a `position - 1` shift. It is one helper and self-healing, and the
  cost is the same at 100 rows.

**api-platform-engineer, rejected:**
- Mapping `23505` and `23514` to `playlist_changed` and `playlist_full`. Under the advisory lock these cannot occur. A
  500 would then reveal a real bug instead of hiding it.

**api-platform-engineer, open questions resolved:**
- Q1 disabled room: allow edits. See Assumption 1.
- Q2 body: `MusicStateDto` for all three routes, the SIM-157 shape, so SIM-159 renders from the response.
- Q3: a malformed DELETE `trackId` is 404. A well-formed id not in the playlist, known or unknown, is a 200 no-op. The
  spec says "absent entry: 200 no-op".
- Q4 audit meta: `trackId` is allowed. `writeAudit` says "codes, field names and counts", and ids are already common in
  meta (`chat.ts:399` `messageId`, `handoffs.ts:602` `handoffId`, `presence/end.ts:54` `memberId`). `position` is kept
  for add and remove, because it lets a person undo a remove by hand.
- Q5: an unknown or other-org track on add is 404 `not_found`. OQ-163: "another org's room or track is 404". It comes
  after the room checks.
- Q6: room 404 → `no_jukebox` → track 404 / `track_hidden`. The ticket lists them in that order. The track row is still
  locked first, and its result is held until the room checks pass, so lock order and user-visible order both hold.
- Q7: the spec (l.1772-1787) and OQ-164 state no reorder payload. OQ-164 is a PM default, and only the audit part
  applies. The draft payload `{trackIds}` stands.

## Assumptions
1. **Playlist edits are allowed on a disabled room.** ROO-03 *While disabled* (l.295-300) lists what is refused with
   `room_disabled`. That list is assign, request, approve, device placement, check-in and chat post. It says "The Admin
   can still edit … its layout". The playlist is stored room configuration, "kept" while disabled (l.278-279), and
   SIM-159 will want to edit it. Edits do not start playback: reconcile keeps a disabled room stopped.
   - This differs from controls, which give 422 `room_disabled` (SIM-157 Assumption 1).
   - It is low risk and easy to flip later. Ming can revisit it.
2. **The `no_jukebox` rule applies to edits**, as the spec's Controls bullet says, even though the playlist outlives
   the fixture. After the jukebox is removed, the playlist is kept but read-only until the jukebox is re-placed.
3. **Signal on every committed edit.** This is a superset of PRE-13's "a playlist edit that changes the current track":
   the panel must show the new list. No-ops send none, except the read backstop's existing structural signal, which is
   the same as a GET.
4. **Lock order and deadlocks.**
   - Add: track `for share` → advisory → room `for share` → entries.
   - Remove and reorder: advisory → room → entries.
   - Hide: track `for update` → advisory → entries.
   - Layout save, disable and delete take the room `for update` and no advisory lock.
   - No cycle among these. A pre-existing narrow case, hide vs room delete touching the same room's entries, is
     unchanged by this ticket and is not fixed here. Postgres detects it, and it would surface as a 500 on one side.
     Possible follow-up.
5. **The hide serialises with every playlist edit in the org** through the org-wide advisory lock. The lock is short,
   and the scale is small. This is accepted (consult).
6. **Single instance.** Playback state is per process (§8, as SIM-157). A failed post-commit step leaves the state stale
   until the next read reconciles it.
7. **Hotspots.**
   - `src/lib/api/error.ts` and `src/ui/copy/api.ts` are append-only lists shared with every ticket.
   - `src/server/music/library.ts` and `src/server/music/playback.ts` will also be edited by SIM-160 (lounge queue,
     BACKLOG). SIM-160 must take the same lock order and may reuse `playlist-sql.ts`.
   - No open ticket is IN_PROGRESS or REVIEW. SIM-150 and SIM-152 show DONE on the board but are merged.
   - Expect at most a trivial rebase.
8. **`playback.ts` export.** Exporting `applyReconcile` and `keyOf` is the only `playback.ts` change. It is listed here
   for R4, because the ticket's file list omitted it.

## Blocking questions
None.

## Split proposal
None. About 380 production lines, one cycle.
