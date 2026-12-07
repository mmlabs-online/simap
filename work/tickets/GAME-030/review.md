## Attempt 1 — 2026-12-07
Verdict: REWORK

Scope reviewed: `git diff origin/main...HEAD -- . ':!work'` (18 files) and the GAME-030 ticket folder. Layout-save clearing follows the spec (l.1591, plan Q1 default, D155), not the ticket text.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0
- `pnpm typecheck && pnpm check:layers`: exit 0; "check-layers: 1643 files, no violations"
- `pnpm test`: exit 0; "Test Files 649 passed | 1 skipped (650)", "Tests 6729 passed | 7 skipped (6736)" (matches impl-log)
- `pnpm build`: exit 0
- `DATABASE_URL=… pnpm test:db` (local throwaway Postgres): exit 0; "Test Files 47 passed (47)", "Tests 715 passed (715)" (matches impl-log)

### Acceptance criteria
- [x] AC1 own position only; 409 `not_checked_in` / 422 `not_checked_in_here`; super_admin 409; never 401/403 after the wrapper. Evidence: `positions.db.test.ts` › "not checked in -> 409; checked in elsewhere -> 422; super_admin -> 409"; `position/route.test.ts` › "maps service refusals to 409/422, never 401/403", "malformed JSON and bad bodies are 400" (memberId key refused, `position.test.ts` › "refuses a non-boolean sit and unknown keys"); member resolved from token `sub` (`src/server/positions/positions.ts:85-92`).
- [x] AC2 other org's room 404 on GET and POST; disabled room 404 for a User; GET only this org's active members of this room. Evidence: `positions.db.test.ts` › "other org's room is 404 for GET and POST; a disabled room is 404 for a User", "GET lists only this org's active members of this room"; store › "the same room id in two orgs is separate".
- [ ] AC3 invalid destination (blocked, out of bounds, another member's seat spot) → 422 `position_invalid`. Holds in the tested cases (`positions.unit.test.ts` › "refuses out of bounds, blocked and a seat spot…"; `positions.db.test.ts` › "…another seat's spot is refused"), but FAILS after any seat / seat-set / map-item change that does not bump `layout_version`, see Issue 1.
- [x] AC4 clearing: check-out, reopen, move seat, D82 seat loss, new work date, layout save (invalid only), reset, 60 s stream rule. Evidence: `positions.db.test.ts` › "check-out, reopen, move seat, seat loss and a new work date clear the position", "a layout save drops the entries it makes invalid and keeps the valid ones", "reset and a write to the own seat clear the position"; store tests "is gone 60 s after the last stream closed (59.999 s kept)", "an open stream keeps the entry past 60 s", "with no stream ever opened it is gone 60 s after the write".
- [x] AC5 429 `too_many_moves` + Retry-After, nothing changes, no DB work. Evidence: `position-rate.test.ts` (5 cases); `position/route.test.ts` › "the 6th write within 1 s is 429 too_many_moves with Retry-After; the service is not called"; limiter › "records passed attempts only; a 429 is not recorded"; limiter runs before `getPool()` (`position/route.ts`).
- [x] AC6 no audit, no migration, no logs. Evidence: diff has no `db/migrations/**`, no `writeAudit`, no `console.` in new non-test files (grep); `positions.unit.test.ts` › "never calls console.*".
- [x] AC7 hub change additive. Evidence: existing `hub.test.ts` cases pass unchanged; new "hub callerStreams (PRE-09 liveness)" cases (4); `closeAll` marks closed at now (`src/server/realtime/hub.ts:198`).
- [x] AC8 checks green (above).

### Issues
#### Issue 1 — 🔴 blocker — correctness (stale walk grid, AC3)
- **Where**: `src/server/positions/positions.ts:32-64` (`roomVersion` / `gridFor`), `src/server/realtime/positions.ts:145` (`createGridCache.get` keyed only by `org:room` + `layout_version`).
- **Expected**: the server validates a destination against the room's current effective layout, i.e. the same grid the client builds from `GET /api/rooms/[id]/layout` (spec PRE-09 l.1576-1580: "valid on the room's saved layout"; another member's seat spot is refused).
- **Actual**: the grid is cached for the life of the process and invalidated only when `rooms.layout_version` changes, which only `src/server/layout/save.ts:236` does. The grid is also built from things that change without a version bump:
  - seat create (`src/server/seats/seats.ts:396`, no layout_version bump): `resolveLayout` auto-places the new seat in the first free pitch slot (`src/lib/sprites/resolve-layout.ts:150-173`), or `defaultLayout(seats)` reflows for an unsaved room. The cached grid treats the new seat's desk/chair/standing tiles as free, so another member's seat spot is accepted (AC3 broken), and the new seat's occupant walking to their own seat spot is stored as a position instead of cleared.
  - seat delete (`src/server/seats/seats.ts:424`): its tiles stay "seat" in the cached grid, so the client (fresh layout) offers them and the server answers 422 `position_invalid` until a layout save or a restart.
  - seat-set edits (`src/server/seat-sets/edit.ts:188`, mode/desk/chair keys → footprint) and map-item edits (`src/server/map-items/edit.ts:144`, `w`/`h`) change footprints the same way.
  No test covers any of these paths.
- **Fix instruction**: make the cache key cover every input of the grid, not just `layout_version`. In `roomVersion` (same single query, still before any heavy read) also select a cheap stamp, for example `(select count(*) || ':' || coalesce(max(s.updated_at)::text, '') || ':' || coalesce(md5(string_agg(s.id::text || ':' || coalesce(s.seat_set_id::text, ''), ',' order by s.id)), '') from seats s where s.org_id = r.org_id and s.room_id = r.id)` plus `(select coalesce(max(updated_at)::text, '') from seat_sets where org_id = r.org_id)` and `(select coalesce(max(updated_at)::text, '') from map_items where org_id = r.org_id)` (all `org_id`-scoped, R6). Store and compare `version + stamp` in `createGridCache` (`get/set` take the key string instead of the number). In `listRoomPositions`, re-validate entries when that key changed (store the grid key on the entry, or re-check when the key differs from the entry's), so a new seat on top of a parked character drops it like a layout save. Keep `layoutVersion` in the responses unchanged. Add tests: unit (fake query) "a changed seat stamp at the same layout version rebuilds the grid"; DB "after createSeat in the room, a write to the new seat's spot is 422 `position_invalid`" and "after deleteSeat, a write to its former tile is accepted".

### Rules (CLAUDE.md)
No violations found. R1: routes import `@/server/*` and `@/lib/*` only; new `src/server/**` files start with `import "server-only"`; lib files pure; `check:layers` clean. R6: every key and query starts from `ctx.scope.orgId` (`orgQuery`, `org_id = $1` on each join). R7: handlers return only 400/404/409/422/429/503; 429 decided before any DB work. R2/R3: no migration, no env. R4: every changed file is in the plan's file list. R5: green, new logic tested (except Issue 1).

### Blockers from review agents
None: `security-review.md` attempt 1 is **Security: PASS** with no 🔴.
Also fix in this rework (security 🟡, `security-review.md` attempt 1): `src/server/positions/positions.ts:195-216`. `listRoomPositions` re-sets stale-version entries after awaiting `gridFor`, which can undo a write the member made during that await. Re-read the store entry and skip unless it is the same object, before `set` and before `clear`.

### Nits (do not block)
- `src/server/positions/positions.ts:122-127`: the `own_seat` branch runs before the `sit` mismatch check, so `{x,y,sit:true}` on the own seat spot clears instead of 422. Harmless; reorder if convenient.
- The limiter counts attempts later refused 409/422 (plan Q2 default); a client that keeps posting while not checked in is limited too, which is the intent.

### Follow-ups (out of scope)
- Record the single-instance decision (plan Q3) in `work/decisions.md` (orchestrator).
- GAME-031 planner: `hub.callerStreams` and the 60 s liveness are delivered here.

## Attempt 2 — 2026-12-07
Verdict: PASS

Scope reviewed: attempt-2 commit 48f1c829 (5 code/test files) against the full `git diff origin/main...HEAD -- . ':!work'` (18 files, unchanged file list). Every file is still in the plan's list; no out-of-plan files.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0; "check-layers: 1643 files, no violations"
- `pnpm test`: exit 0; "Test Files 649 passed | 1 skipped (650)", "Tests 6731 passed | 7 skipped (6738)" (matches impl-log)
- `pnpm build`: exit 0
- `DATABASE_URL=… pnpm test:db` (local throwaway Postgres): exit 0; "Test Files 47 passed (47)", "Tests 716 passed (716)" (matches impl-log)

### Acceptance criteria
- [x] AC1, AC2, AC4, AC5, AC6, AC7: unchanged since attempt 1 (evidence there); their tests still pass.
- [x] AC3 invalid destination → 422 `position_invalid`, now also after seat / seat-set / map-item changes without a layout save. Evidence: `roomVersion` (`src/server/positions/positions.ts:38`) returns `layout_version` plus an org-scoped stamp (seat count, max `updated_at`, md5 of id + seat_set_id for the room's seats; max `updated_at` of `seat_sets` and `map_items`); `gridFor` (l.61) and `createGridCache` key on it. I checked the stamp against every input of `readLayoutRows` (`src/server/layout/layout.ts:63-140`): seat insert/delete/room change → count/md5; seat_set_id → md5; seat tile/sprite → layout save (version) and `updated_at`; seat-set edit (`seat-sets/edit.ts:188`) and map-item edit/image (`map-items/edit.ts:144`, `image.ts:98,160`) set `updated_at = now()`; seat-set and map-item deletes are `on delete restrict` while referenced; room grid/floors and `layout_fixtures` change only through layout save. A grid built after the stamp read is newer, never older, so caching it under that key is safe (next read misses and rebuilds). Tests: `positions.unit.test.ts:288` "a changed seat stamp at the same layout version rebuilds the grid and drops an invalid entry"; `positions.db.test.ts:298` "a seat created or deleted without a layout save changes what a write accepts" (addSeats → new seat's spot 422; deleteSeat → freed tile accepted).
- [x] AC8 checks green (above).
- Security 🟡 (attempt 1): fixed. `listRoomPositions` re-reads the store before `set`/`clear` and keeps a newer entry as is (`positions.ts:222-225`).

### Issues
#### Issue 1 — 🟡 should-fix — test does not prove the race guard
- **Where**: `src/server/positions/positions.unit.test.ts:314` ("a write made while the list rebuilds the grid is not undone").
- **Expected**: the test fails if the `cur !== e` guard at `positions.ts:222-225` is removed.
- **Actual**: the in-await write uses the same coordinates as the old entry (`other = freeTile`) and `gridKey: "1|b"`, which is exactly what the unguarded `bumped` entry would carry too. Both assertions (`positions` length 1, `gridKey === "1|b"`) pass with or without the guard. The guard is correct by reading, so this does not block.
- **Fix instruction**: in that test, move the member to a different free tile during the await (or `clear` the entry) and assert the store and the response hold the new tile (or no entry). Optionally add the clear-side case: the old entry becomes invalid under the new grid, the member moves to a valid tile during the await, the new entry survives.

### Rules (CLAUDE.md)
No violations found. R6: every new subquery is `org_id = r.org_id` with `r.org_id = $1` (`positions.ts:47-52`). R1/R7/R2/R3 unchanged from attempt 1. R5: green; new logic tested (with the 🟡 above).

### Blockers from review agents
None. The attempt-1 security 🟡 is fixed (see AC3 section).

### Nits (do not block)
- `positions.ts:203-207`: the presence loop clears from the `entries` snapshot taken before the presence query await, the same race class as the security 🟡 (a check-out, check-in and write inside one query round trip could be cleared). Cosmetic and self-healing; the same `store.get(...) === e` guard would close it.
- The stamp includes `seats.updated_at`, which every occupant change also bumps (`seats.ts:334`, `:578`), so the next GET with live entries rebuilds the grid. Cost only; fine at simap's scale.
- Attempt-1 nit (own_seat before sit check) still open, optional.

### Follow-ups (out of scope)
- Record the single-instance decision (plan Q3) in `work/decisions.md` (orchestrator).
- GAME-031 planner: `hub.callerStreams` and the 60 s liveness are delivered here.
