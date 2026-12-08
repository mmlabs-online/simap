# GAME-030 consult — api-platform-engineer (2026-12-07)

**Findings**
- GAME-025 gives what validation needs. `walkTarget(grid, dest, {ownSeatId, takenSitSpots})` in `src/lib/sprites/walk-path.ts` returns kinds `free | sit | own_seat` and reasons `out_of_bounds | blocked | seat | taken`. Map the first three reasons to 422 `position_invalid`. `taken` is GAME-033's 409 `spot_taken`, so pass no `takenSitSpots` now. `walkGrid(layout, specs, shapes)` builds the grid.
- `readLayoutRows` (`src/server/layout/layout.ts`) returns `layout`, `version` (from `layout_version`, line 254) and specs through `catalogSpecs`. It also builds seat views and devices, which is heavy for a write capped at 5/s. It needs `sub` and `tier`.
- The hub (`src/server/realtime/hub.ts`) keys by `org:room`, tracks callers per `org:room:caller`, and holds no data. `subscribe` returns only an unsubscribe. It has no "last stream for caller closed" callback, so the 60 s rule needs a small additive hook. `hub.ts` and `stream.ts` are outside `src/server/http/**`, so this stays within the risk limit.
- Presence: `listRoomPresence` and `activeWhere`/`PRESENCE_FROM` in `src/server/presence/sql.ts` give the active check-in, room and work date. The route pattern is `withAuth<{id}>` with `tier: "user"`, `isCanonicalUuid`, `findVisibleRoom`/`roomInOrg` for 404, and `getPool()` returning 503 (see `presence/route.ts`).
- The spec (lines 1570-1599) matches the ticket. It already says GAME-031 sends a `positions` room signal with no member data. `ROOM_SIGNAL_KINDS` in `src/lib/realtime/signal.ts` is currently `presence` and `chat` only.

**Recommendations**
1. **Store.** `createPositionStore({now})` returns a plain-object factory. Keep the instance on `globalThis` like `__simapRealtime`, and avoid `getRealtime()` because that returns null without `DATABASE_URL`. Key `org:room` to `Map<memberId, {x, y, sitSpot?, workDate, layoutVersion, updatedAt}>`. The interface is `set`, `get`, `list(org, room)`, `clear(org, room, member)`, `clearRoom`, `sweep(pred)`. Keep it generic. GAME-033 will add `occupant(org, room, spotKey)` and a compare-and-set sit write on this same synchronous store. A single-threaded Map makes first-write-wins atomic, so don't `await` between the check and the set.
2. **Routes.** The ticket says `position(s)`, which is ambiguous. I suggest `POST /api/rooms/[id]/position` for the own write and `GET /api/rooms/[id]/positions` for the read. The body is `{x, y, sit?: boolean}` or `{reset: true}`. Reuse the PRE-09 vocabulary: the sit spot is just the destination tile when it is a sit spot (`walkTarget` kind `sit`), so a separate `sitSpot` field is probably unnecessary.
3. **GET response.** Return `{roomId, workDate, layoutVersion, positions: [{memberId, x, y, sitSpot|null, updatedAt}]}`, `Cache-Control: no-store`. Read the room's active presence in one query and lazily filter: drop entries whose work date is not today, whose member is not active in this room, or whose layout version differs from current. Include only members the viewer's org owns. GAME-031 can add the signal and GAME-033 can add an occupancy field without a breaking change. Treat unknown keys as ignorable.
4. **POST order.** Do all checks before the write, and apply the rate limit after auth and before any DB work.
   1. 404 for another org's room (R6).
   2. Rate limit per `org:member`. Use a sliding window of timestamps with constants `MOVES_PER_SECOND = 5` and `MOVES_PER_10S = 60`. Count only accepted attempts, and record on pass so a 429 changes nothing. Prune empty entries so memory stays bounded. Return 429 `too_many_moves` with `Retry-After`.
   3. Active check-in lookup: none gives 409 `not_checked_in`, another room gives 422 `not_checked_in_here`.
   4. Load the layout plus version cheaply. Prefer a lean helper that reuses `catalogSpecs` rather than `readLayoutRows`, and cache the grid per `org:room:version` in the store.
   5. `walkTarget` with `ownSeatId`. For `own_seat`, store the same as reset or clear.
   6. Set the entry.
   Never return 401/403 after the wrapper (R7).
5. **Clearing hooks.** Check-in, check-out and move-seat live in `src/server/presence/presence.ts` (`checkIn`, `checkOut`, `moveSeat`, plus `applyProviderCheckIn`). Calling the store from there is allowed. Clear after commit, not inside the transaction, so a rollback doesn't leave positions cleared. The lazy filter on read and write is the safety net, so a missed hook is never a leak. For layout save (`save.ts`), the version check on read handles invalidation. Spec says to clear only invalid positions, so on save revalidate each entry against the new grid and keep the valid ones, or just clear the room if that is simpler. Raise this as a question.
6. **60 s stream rule.** Add an optional `onCallerGone` or a `streamCount(org, room, caller)` method to the hub. When the member's last stream closes, the store arms a 60 s timer (injectable timers, a fake clock in tests). A new subscribe cancels it. Also arm the timer on write when no stream is open, so a member who writes without ever opening a stream still expires.
7. **Privacy.** No `console` calls with member and position pairs. Add a test that spies on console.

**Risks**
- Do not touch `src/server/http/**` or `.env.example`.
- Single-process and multi-tab: last write wins (OQ-126).
- An unbounded Map if sweeps are skipped. Add a periodic or lazy sweep on list and write.
- The 60 s timers must be `unref`'d or they may keep tests and the process alive.
- A member checked in via the provider path (`applyProviderCheckIn`, `syncProviderCheckIns`) must also clear on check-in.
- A deactivated member (D82) should be filtered on read by `m.status = 'active'`.

**Open questions**
- Final route names, and the `sitSpot` field versus a destination-only `sit` flag.
- Layout save: clear the whole room, or revalidate each position?
- Should GET include the caller's own position when the member is not checked in? I'd return the room list regardless, since any org member can view the room (PRE-06).
- Do `own_seat` and reset share the clear semantics? I'd say yes.
