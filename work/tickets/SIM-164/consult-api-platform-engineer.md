# Consult — api-platform-engineer — SIM-164

## Findings

The SIM-157 draft contract mostly holds against the current code. Six items need fixing or deciding before planning.

**Matches the code**
- Route shape matches `control.ts` in `src/app/api/rooms/[id]/music/`. The order there is: `withAuth({tier:"user"})`, then `!atLeast(admin)` giving 422 `not_allowed` before any DB or params access, then 404 for a non-canonical room id, then `readJson` (400 `invalid_request`), then the validator (400), then `getPool` (503 `unavailable`), then the domain. Reuse that order.
  - Do not reuse `controlRoute` as is. It returns the `MusicStateDto`, parses a single `Control`, and always runs `controlJukebox`.
  - Write a small sibling wrapper, or generalise `controlRoute`.
  - Add validators in `src/lib/validate/music.ts` next to `validatePickBody`: `{trackId}` as a canonical uuid, and `{trackIds}` as an array of at most 100 distinct canonical uuids.
  - The DELETE route takes `[trackId]` from params, so check `isCanonicalUuid` there. A malformed id should be 404 or 400. I suggest 404 `not_found`, matching `lockRow` and `lockTrackForPlaylistAdd`.
- The deferrable key matches the draft. The unique key `jukebox_playlist_entries_org_room_position_key` is `deferrable initially immediate`, so it is checked per statement.
  - A single `UPDATE ... set position = ...` can permute positions, as `setTrackHidden` already does for its renumber.
  - A multi-statement edit would need `set constraints jukebox_playlist_entries_org_room_position_key deferred`. Avoid that; use one UPDATE.
  - The key cannot be an `ON CONFLICT` arbiter. The add must therefore be insert-if-absent by checking the primary key. Use `on conflict (org_id, room_id, track_id) do nothing` and `returning`, or a select first. Both work, because the pkey is separate from the position key.
- The `limit 100` snapshot is safe. The check `position between 0 and 99` plus the unique key caps a room at 100 rows, and hidden tracks are deleted, so the `not t.hidden` filter in `loadJukeboxRoom` never drops a row.
  - Add: count entries under the locks. If the count is 100, return 409 `playlist_full` and insert at position count. The check constraint is a backstop only.
  - Reorder: the permutation check must use the full set of current entries. Compare as a set and require equal length (at most 100).
- Audit: `writeAudit(c, scope, {actorSub, action, entity: "room", entityId: roomId, meta})`, called inside the transaction. `room.layout_save` and `room.disable` already use `entity: "room"`.
  - `meta` is counts and codes only. Suggested: `{ position, size }` for add, `{ size }` for remove, `{ size }` for reorder.
  - No track titles in `meta`. I'd allow `trackId`, but it is an id, so it needs a decision.
  - No audit row on a no-op, as `setTrackHidden` and `renameTrack` do.
  - Check whether `docs/spec-v1.md` or the audit UI have an action list. A grep for `music.hide` showed hits only in code and tests, plus the spec.

**Problems and gaps in the draft**
1. **`setTrackHidden` has no advisory lock today.** It does the track row `for update`, the update, the delete, then the renumber. The draft says it takes the same lock "after the track row and before its delete", so this is a required change to `library.ts`.
   - The order stays track row, then advisory lock, then entries. Add edits take track `for share`, then advisory, then room `for share`, then entries. Remove and reorder take advisory, then room, then entries. `setTrackHidden` never takes a room lock.
   - I see no cycle in that order. A hide holding the track lock and waiting for the advisory lock holds no entry rows. An add holds the track share lock and waits behind the hide's track lock.
   - Keep the hide's early returns (not found, unchanged state) before the advisory lock.
2. **The advisory key name.** `uploadTrack` already uses `hashtextextended('simap.music:' || org, 0)` (the `LOCK` constant in `library.ts`). The draft proposes a new `simap.jukebox:<org>`.
   - Keep them separate. The upload lock is held across a library-bytes check and must not queue behind playlist edits.
   - Use the same SQL form, with the uuid cast. Export one shared constant from a single place (library.ts or playlist.ts) so both callers use the same string.
   - `hide` taking the org-wide jukebox lock serialises every playlist edit in the org against a hide. That is acceptable at this scale, and the lock is short.
3. **Room lock and checks must be inside the transaction.** `layout/save.ts` takes `rooms ... for update` and `rooms/disable.ts` does the same. `for share` on the room therefore blocks them during an edit, which is intended.
   - Re-read `has_jukebox` (a `layout_fixtures` row with `sprite_key = JUKEBOX_KEY`), `disabled_at` and room visibility after the room lock, in the transaction. Do not reuse `loadJukeboxRoom` outside it. It reads on the pool, so it could be stale.
   - Room visibility for an Admin is `visibleRoomSql("r","admin")`, as the control path uses.
   - Another org's room gives 404 first. Then `no_jukebox`.
4. **Disabled rooms are not covered by the draft.** `controlJukebox` returns 422 `room_disabled` before `no_jukebox`. The spec says a disabled room "plays no music" and keeps its playlist. Decide whether edits are allowed on a disabled room.
   - I'd allow them, because the playlist is stored data and the editor UI (SIM-159) will want that.
   - The alternative is to reuse 422 `room_disabled` with the same check order as controls.
   - Either way, state it in the plan and test it. The ticket's refusal list does not mention it.
5. **Signal count versus `syncJukeboxes`.** The ticket says to sync after commit and send exactly one `music` signal per committed edit.
   - `syncJukeboxes` runs `applyReconcile` per room, which calls `signalRoomLocal` itself when the current track changes. That happens when the playing entry is removed, or when the list empties.
   - If the route also signals, removing the playing entry emits two signals.
   - It also does nothing when the store has no state or is stopped, so the route's own signal is still needed for the panel to show the new list.
   - Pick one design:
     - **(a)** `syncJukeboxes` returns or accepts whether it signalled, and the edit signals only if it did not.
     - **(b)** A new `applyPlaylistEdit(db, scope, roomId, deps)` runs inside `deps.queue.run`, reconciles, and signals once if `rec.signal || edited`.
     - I recommend (b), since it runs inside the room queue so the reconcile and the one signal are atomic with respect to controls.
   - Test it: removing the playing entry gives exactly one signal, and the state moves to the next entry.
6. **Where to call the sync and signal.** Call them after `withTx` returns, never inside it. Only call them if the edit committed and was not a no-op.
   - `syncJukeboxes` already swallows its own errors and logs only `jukebox_sync_failed`. Keep that, and also guard the signal. A failed post-commit step must not turn a committed write into a 500. R7 is about 401/403 after a side effect; here the response should stay 200.
   - Removing the playing entry relies on `reconcile` using the old list kept in the stored `Playback.list`, to pick the next entry after the removed one. This works today because the list in the store is the pre-edit one. No change is needed, but test it.
   - Reorder while playing: `reconcile` keeps the current track and replaces `list`, so there is no signal and no restart. The edit's own signal covers the panel.

**Error codes**
- Add `playlist_full` (409) and `playlist_changed` (409) to `API_ERROR_CODES` in `src/lib/api/error.ts`, and copy to `src/ui/copy/api.ts` (near `no_jukebox` and `track_hidden`, lines 96 and 133).
- `not_found`, `not_allowed`, `no_jukebox`, `track_hidden` and `invalid_request` already exist.
- Check whether a test enforces that every code has copy.

## Recommendations (tied to acceptance criteria)

- **Transaction order (AC 3):**
  1. `withTx`.
  2. For add only: `lockTrackForPlaylistAdd`, which gives 404 or 422 `track_hidden`.
  3. Advisory lock (`simap.jukebox:`).
  4. Room row `for share`, with visibility. If it is missing, 404.
  5. `has_jukebox`. If absent, 409 `no_jukebox`. This runs before the track check in the user-visible order, so decide where `track_hidden` falls. It is cheap to do a non-locking room and jukebox check first, then lock.
  6. Select entries `order by position`.
  7. Apply the edit.
  8. Dense renumber with one UPDATE, `position = row_number() - 1`, as in `setTrackHidden` (extract a shared helper).
  9. Audit.
- **Unchanged, no write (AC 2):**
  - Duplicate add, absent remove and same-order reorder return 200 with no write, no audit and no signal.
  - The ticket says "send one `music` signal per committed edit". A no-op is not an edit.
  - The response body should be the new playlist, or the music state. I suggest returning `{ trackIds }` or the `MusicStateDto`, so SIM-159 can render without a second GET.
  - Pick one body shape for all three routes.
- **Append the new entry at position = count.** Do not insert in the middle. A renumber is then needed only for remove and reorder.
- **Remove:** `delete ... returning position`, then renumber the rows after it with one UPDATE (`position = position - 1 where position > p`). A single UPDATE with the deferrable key is checked at statement end, so a shifting UPDATE is safe.
- **Reorder:** one UPDATE from `unnest($ids::uuid[]) with ordinality`. It needs the exact permutation check first, and is O(100).
- **Validators:** reject a `trackIds` longer than 100 or with duplicates as 400 `invalid_request`. A well-formed but stale list is 409 `playlist_changed`. Spell this boundary out in the plan.
- **DB tests (AC 3):**
  - Concurrent add and hide on the same track.
  - Concurrent remove and reorder.
  - Concurrent adds at 99 entries, where exactly one wins and the other gets `playlist_full`.
  - After each, positions are 0..n-1.
  - The 100 cap, and a hide then a show not restoring entries.
  - A layout save in flight against an edit.
- **Route tests** for every refusal and check order. In particular: a User with a bad id gets 422, not 404, and 422 comes before the pool check.
- **Layers:** the new `src/server/music/playlist.ts` starts with `import "server-only"`. The routes import only from `@/server` and `@/lib`. `pnpm check:layers` enforces this.
- **Keep the scope.** `src/ui/copy/api.ts` and `error.ts` are in the ticket's file list. The editor UI is out of scope.

## Risks

- **Deadlock:** the lock order is correct only if `setTrackHidden` is changed together with the new module and a DB test covers it. Without that test the change is unverified.
- **Double signal or a missed one**, as in item 5.
- **Stale reads outside the transaction.** Use only data read after the room lock.
- **Constraint violations.** A unique or check violation from a race that slips past the locks becomes a 500. Under the advisory lock it should not occur. Consider mapping `23505` and `23514` to `playlist_changed` and `playlist_full` as a backstop.
- **Hide takes an org-wide lock** and so briefly blocks every room's edits in the org. Acceptable.
- **In-memory playback state is per process.** A post-commit sync failure leaves state stale until the next read, which reconciles. The read backstop in `readMusic` covers it.
- **A late 401/403 after a write is avoided** because every auth refusal comes from the wrapper or the Admin check, before any DB access.

## Open questions

1. **Disabled room:** allow edits, or 422 `room_disabled` as controls do? (Finding 4.)
2. **Response body** of the three edits: the new `MusicStateDto`, or the plain playlist? Return the same shape from all three.
3. **Malformed or unknown trackId on DELETE:** 404 `not_found` or a 200 no-op? Spec: "absent entry: 200 no-op". A track id that exists in the org but is not in the playlist is clearly a no-op. An unknown or non-uuid id could be either. I suggest 200 no-op for a well-formed uuid, 404 for a malformed one.
4. **Audit `meta`:** is `trackId` allowed in it? Is `position` useful?
5. **Add of an unknown or other-org track:** 404 `not_found` from `lockTrackForPlaylistAdd`. Confirm that is the intended code and that it comes before `no_jukebox`.
6. **Check order between `track_hidden` and `no_jukebox`** when both apply. The ticket lists `no_jukebox` first and the lock order puts the track first.
7. **Does the spec at lines 1772 to 1785 or OQ-164** state the reorder payload? I found only the Playlist (stored), Controls and Order bullets, and no conflict with the draft. If OQ-164 is open in the spec, record Ming's answer.

Files read: `work/tickets/SIM-164/ticket.md`, `work/tickets/SIM-157/plan.md` (lines 344 to 366), `src/server/music/library.ts`, `src/server/music/playback.ts`, `src/server/music/playback-store.ts`, `src/lib/music/playback.ts` (`reconcile`), `src/app/api/rooms/[id]/music/control.ts`, `src/app/api/rooms/[id]/music/pick/route.ts`, `db/migrations/20261208170000_music.sql` (lines 57 to 77), `src/lib/api/error.ts`, `docs/spec-v1.md` (lines 1770 to 1785).
