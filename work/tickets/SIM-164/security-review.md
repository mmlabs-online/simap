# Security review — SIM-164

## Attempt 1

Security review: SIM-164, attempt 1 (branch ticket/SIM-164).

**Verdict: no blockers.** I found no 🔴 and no 🟡 issues. Every focus item holds. I read the code only: I had no shell, so I did not run any of the checks (format, typecheck, check:layers, test, build, test:db). The orchestrator must run them before a PASS (R5).

### Findings

None are 🔴 or 🟡. Each focus item, with its evidence:

- 🟢 **R7 (Admin-only, 422 before any access):**
  - `src/app/api/rooms/[id]/music/playlist/edit.ts:21` returns `apiError(422,"not_allowed")` before it reads params, the body, the pool or the DB.
  - The only 401 and 403 come from `withAuth({tier:"user"})` at `edit.ts:39`.
  - `editPlaylist` only returns 404, 409 or 422 (`src/server/music/playlist.ts:18-23`). Every domain refusal (`playlist.ts:52-54`, `:64`) happens before the first write at `:72`.
  - Re-sent edits are safe: duplicate add, absent remove and same order are no-ops (`src/lib/music/playlist.ts:22,28,36`).
- 🟢 **R6 org scoping:**
  - Every query goes through `orgQuery`, which forces `org_id = $1` and binds `scope.orgId` (`src/server/http/org-scope.ts:21-24`).
  - Room: `playlist.ts:45-51` filters on `r.org_id = $1`. Another org's room gives no row and a 404 (`:52`).
  - Track: `library.ts:287-293` filters on `org_id = $1`, so another org's track is 404. The room check comes before the track result (`playlist.ts:52-54`), so the order of refusals reveals nothing about other orgs.
  - The database enforces it too: both foreign keys include `org_id` (`db/migrations/20261208170000_music.sql:71-74`).
  - The advisory lock key is built from the bound `$1`, which is the org from the verified token (`src/server/music/playlist-sql.ts:13-15`). The client cannot set it.
- 🟢 **Hidden track refused:**
  - The track row is locked `for share` before the advisory lock (`library.ts:290`, `playlist.ts:42-43`), and a hidden track gets 422 `track_hidden` (`library.ts:294`).
  - A concurrent hide takes `for update` on the same row (`library.ts:239`), so it waits until the add commits. It then deletes the entry under the advisory lock (`library.ts:242-259`). Hide then show does not bring entries back.
- 🟢 **100-entry cap:**
  - `planEdit` counts under the per-org advisory lock (`src/lib/music/playlist.ts:23`), so two adds at 99 entries cannot both pass.
  - The `position between 0 and 99` check and the deferrable `(org_id, room_id, position)` unique key are a backstop.
  - The reorder body is capped at 100 at the boundary (`src/lib/validate/music.ts:126`).
- 🟢 **SQL injection in the reorder (`unnest`/array) path:**
  - `playlist.ts:96-103` passes the ids as a bound parameter (`$3::uuid[]`). No caller value is interpolated into the SQL.
  - The only interpolation is `visibleRoomSql("r","admin")`, which returns a constant (`src/server/rooms/visibility.ts:12`).
  - The validator also requires canonical, distinct uuids (`src/lib/validate/music.ts:127`). The DELETE `trackId` (`edit.ts:24`) and the room id (`edit.ts:23`) are checked the same way.
- 🟢 **Lock order and deadlocks:**
  - The orders are: add takes track share, then advisory, then room share, then entries; remove and reorder take advisory, then room, then entries; hide takes track update, then advisory, then entries.
  - The track lock always comes before the advisory lock. Remove and reorder never lock a track row.
  - The insert's foreign-key checks take `KEY SHARE` locks on the track and room rows. This transaction already holds stronger locks on both, so no new wait comes from them.
  - Layout save, disable and delete take no advisory lock, so I found no cycle.
  - One old case remains, hide vs room delete on the same room's entries. The plan's Assumption 4 already records it, and this ticket does not make it worse.
- 🟢 **Audit meta:** add and remove log `{trackId, position, size}`, reorder logs `{size}` (`playlist.ts:80,90-94,105`). There are no titles, artists or PII. Ids in meta match existing practice and the `writeAudit` contract (`src/server/audit/write.ts:6`). No-ops write no audit row.
- 🟢 **After the commit:** `afterEdit` runs only after `withTx` commits (`playlist.ts:119-120`).
  - A failed reload falls back to the snapshot (`:141-145`).
  - Any error from the queue, reconcile or signal is caught and answered from the snapshot plus the stored state (`:150-153`).
  - Log lines carry only the event name, no ids.
  - `forceSignal` only adds a signal (`src/server/music/playback.ts:89,95`), and default callers behave as before.
  - A committed write does not become a 500.

### Notes (💭, optional)

- 💭 `playlist.ts:115-116`: the "snapshot is null → 404" branch runs after the write. If it were ever taken, the edit would still commit but the caller would get a 404. In practice it cannot happen: the room is `for share`-locked in the same transaction, and Admin visibility is `"true"`. Optional fix: throw there so the transaction rolls back, or add a comment that the branch is unreachable.
- 💭 `playlist.ts:95-106`: the catch-all `else` runs the reorder SQL and writes a `jukebox.playlist_reorder` audit row even if the plan and edit kinds did not match (that would use `[]`). This cannot happen today because `planEdit` keeps the kinds aligned. Optional hardening: `else if (plan.kind === "reorder")`, plus an `assertNever`.
- 💭 `playlist.ts:144,151`: the `jukebox_sync_failed` log drops the error entirely. A log-safe error class or `code` (with no ids) would help operations without breaking PRE-13.

### Follow-ups (out of scope)

- The old hide vs room-delete deadlock (plan Assumption 4). Postgres detects it, but one side gets a 500. A possible fix is for room delete to take `simap.jukebox:<org>` before its cascade.
- The per-org advisory lock serialises all playlist edits and hides in an org. Only Admins can trigger it, so the risk is low. Consider it again if SIM-160 (the lounge queue) puts user-triggered paths behind the same key.

### Files reviewed
- src/app/api/rooms/[id]/music/playlist/edit.ts
- src/app/api/rooms/[id]/music/playlist/route.ts
- src/app/api/rooms/[id]/music/playlist/[trackId]/route.ts
- src/app/api/rooms/[id]/music/playlist/order/route.ts
- src/server/music/playlist.ts
- src/server/music/playlist-sql.ts
- src/server/music/library.ts (lines 220-296)
- src/server/music/playback.ts (lines 35-97)
- src/lib/music/playlist.ts
- src/lib/validate/music.ts
- src/lib/api/error.ts and src/ui/copy/api.ts (the new codes only)
- db/migrations/20261208170000_music.sql (lines 58-77, constraints only)
