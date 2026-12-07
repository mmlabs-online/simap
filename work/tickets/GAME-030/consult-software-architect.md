# GAME-030 consult — software-architect (2026-12-07)

## Findings
1. **The hub is already cross-instance, positions would not be.** `src/server/realtime/hub.ts` gets its signals from Postgres LISTEN/NOTIFY (`deliver(payload)`), so signals reach every instance. An in-memory `PositionStore` does not. With two instances, reads would disagree, and stream liveness tracked on instance A would wrongly clear a position held on B. The spec (§8, line 1583) assumes a single instance, so this is acceptable for now, but it has to be written down as a known limit.
2. **Singleton pattern.** `getRealtime()` (`src/server/realtime/index.ts`) keeps its state on `globalThis` so that route bundles and dev HMR share one copy. The position store must do the same, or each route module could end up with its own store.
3. **Lazy clearing is possible without touching existing write paths.**
   - Active presence is `work_date = today and checked_out_at is null and s.occupant_id = p.member_id` (`src/server/presence/sql.ts`).
   - If each stored entry keeps a fingerprint `{presenceId, seatId, checkedInAt, workDate}` and a read keeps only entries whose fingerprint matches the room's current active row, then these all clear for free: check-out, check-in or reopen, move seat, D82 end, deactivation and the day change. Nothing in `presence.ts`, `end.ts` or the provider pull needs editing.
4. **`rooms.layout_version` exists** (migration `20261122120000`), so no migration is needed.
5. **Validation lib.** `walkTarget(grid, dest, {ownSeatId, takenSitSpots})` in `src/lib/sprites/walk-path.ts` already returns `out_of_bounds | blocked | seat | taken`. All of these map to 422 `position_invalid`.
6. **Stream liveness key mismatch.** The hub counts streams per caller as `org:room:sub` (token sub), while positions are per member id.
7. **Rate-limit precedent.** Chat's rate limit uses a pure decider (`decideChatRate`, history from the DB). The position limit needs the same pure decider, but with its state kept in memory.
8. **Ticket vs spec conflict (spec wins, please flag).** The ticket says a layout version change clears positions. Spec line 1591 says a layout save clears only the positions the new layout makes invalid.

## Recommendations
- **R1 (interface).** Put the store behind a small interface in `src/server/realtime/positions.ts`: `set`, `clear`, `list(org, room)`, `takenSitSpots(org, room)`, plus an `onChange(org, room)` hook.
  - Make the methods return Promises, so a shared backend (an UNLOGGED table, or NOTIFY-replicated) can replace it later without changing callers.
  - Keep it a `globalThis` singleton with injected `now` and timers, like `createHub`.
  - GAME-031 then only wires `onChange` to the `positions` signal. GAME-033 uses `takenSitSpots` plus a check-and-set.
- **R2 (R6 org scoping).**
  - Key entries by `org:room` → `Map<memberId, entry>`, with the org taken only from `ctx.scope.orgId`.
  - Resolve the room with `findVisibleRoom` (another org's room → 404).
  - Resolve the member id from `sub` within the org.
  - On GET, intersect the entries with the room's active presence, reusing the `listRoomPresence` query, so a read can never return another org's member or a stale one.
  - Never accept a member id in the request body.
- **R3 (validate and set atomically).** Do every `await` first: auth, presence row, layout, specs. Then run `walkTarget` and the store write in one synchronous block with no `await` in between, so two concurrent writes cannot both claim a sit spot. Pass the store's `takenSitSpots`, excluding the caller's own spot. That covers the "another member's seat" criterion, and GAME-033 then only adds its own refusal code.
- **R4 (layout).** Keep `layoutVersion` on each entry. When a read sees a newer version, re-check the entry against the new grid and drop it only if it is now invalid (this matches the spec).
  - Cache `walkGrid` per `org:room:layout_version` in a small bounded map, so 5 writes/s do not each rebuild the grid.
  - Cache misses must still be org-keyed.
- **R5 (rate limit).** Put a pure sliding-window decider in `src/lib` (5 per 1 s and 60 per 10 s, as constants), with its state in memory keyed `org:sub`.
  - Run it before any DB work, which also protects the DB.
  - A 429 must leave the store unchanged.
  - Prune old timestamps on every call.
- **R6 (60 s rule, lazy).** Add `lastClosedAt(org, room, sub)` and `isOpen(...)` to the hub, recorded in `remove()` when the caller's count drops to 0. An entry is alive if a stream is open, or if `now - max(lastClosedAt, updatedAt) < 60 s`. The grace window covers a POST that arrives before the SSE opens. The entry stores the `sub` for this lookup, and the `sub` is never returned.
- **R7 (memory bound).** Sweep a room's dead entries on every read and write of that room. Add one `unref()`'d interval sweep, or sweep on the hub's midnight timer, so rooms nobody reads again do not leak.
- **R8 (reload reset).** The server cannot detect a reload. The POST body needs `{reset: true}` and the client sends it on page load. Decide here whether the UI that sends it is in this ticket or GAME-032.
- **R9 (error codes and logging).** Add the four codes to `src/lib/api/error.ts`. Return no 401/403 after `withAuth` (R7). Do not log the body; the `withAuth` logs carry no payload, so keep it that way.

## Risks
- **Two instances or a rolling deploy.** Positions split or reset during a deploy overlap. This is acceptable because positions are ephemeral, but it must be documented in the plan and the decisions.
- **Changing `hub.ts`.** It is not a High path, but its existing tests need extending, and `closeAll()` (listener lost) must not mass-clear positions instantly. Treat it as "closed at now" so the 60 s grace still applies.
- **Fingerprint gap.** If a reopen keeps the same `checked_in_at`, a re-check-in would not clear the position. Verify this in `writeCheckIn` and cover it in a DB test.
- **Rate limiter memory.** A rate limiter keyed by an unbounded `sub` value is safe only because it runs after auth.

## Open questions
1. Should 429 count every authenticated attempt, or only valid writes? I recommend every attempt.
2. Is `reset` part of POST, or a separate `DELETE`? And which ticket adds the client reset on load?
3. Should GET return `updatedAt`? It is not needed for rendering, so leaving it out leaks less.
4. Should a `positions` room signal kind be added now, unused, or left to GAME-031? I recommend leaving it to GAME-031.
