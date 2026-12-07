Status: READY

# Plan — GAME-033: Sit spot occupancy: one sitter per spot

## Scope summary
Spec `docs/spec-v1.md` PRE-09 *Sit spot occupancy* (l.1594-1599):
- "A sit spot of a sittable item holds at most one member. The first accepted write that sits there wins; a later one gets 409 `spot_taken` and its client walks the character to the nearest free tile next to the spot instead."
- "The spot is freed when the sitter's next position leaves it or when their position is cleared (above). Occupancy is in memory with the positions and never stored."
- "Sitting on a sittable item never assigns, books or reserves it (§9) and never shows in seat state, DSH or SEA."
- l.1538: "A sit spot holds one sitter; the server arbitrates (below)." l.1546-1547: "A taken spot does nothing but show the cue."
- l.156 (data model): "Sit spot occupancy (one sitter per spot) is derived from it [the position]."
- l.1591-1592: "Saving a room's layout (LAY-01) clears every position in that room that the new layout makes invalid (tile now blocked or gone, sit spot removed); those characters return to their seats."
- LAY-07 *Sittable items* l.731-732: "Removing or moving a sittable item clears its sitters (PRE-09)."
- Ticket: D152 (owner accepted defaults of OQ-118..OQ-126).

**Ticket vs spec alignment (spec wins, flagged).** The ticket AC3 says "Removing or moving the item in the editor clears its sitters". Spec l.1591 and GAME-030 (plan question 1) say a layout save clears only positions the new layout makes invalid. Removing the item, or moving it so the sitter's tile is no longer a sit spot, makes the position invalid, so the sitters go (matches AC3). A move that leaves that tile still a sit spot (e.g. a resized or shifted sofa still covering the tile) keeps the sitter: it is still a valid sit spot (spec: "invalid" is the test). See question 1.

**Ticket scope deviation (flagged).** The ticket says "Claims in the position store keyed by org + room + layout version + tile". The spec says occupancy is *derived* from positions. This plan derives occupancy from the store's entries (an entry with `sit: true`, same org, room, layout version and tile). A separate claims map would need its own release on every path (check-out, fingerprint loss, 60 s expiry, layout save, work date) and would drift. Derived occupancy releases on every path automatically. The keying the ticket asks for (org + room + version + tile) is met by the lookup. See question 2.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Two near-simultaneous sits on one spot: exactly one succeeds, the other gets 409 `spot_taken`. | `positions.unit.test.ts` › "two sit writes on one spot run together (Promise.all, fake query that yields): exactly one ok, the other 409 spot_taken, store has one holder"; `positions.db.test.ts` › "two members POST the same sofa spot together → one 200, one 409"; `sit-spots.test.ts` › decider cases |
| 2 | A spot frees when its sitter moves, checks out, or their position is cleared (also: 60 s without stream, new work date, reset, own-seat move). | `positions.unit.test.ts` › "holder moved to a free tile → next member sits", "holder reset → free", "holder position expired by 60 s → free", "holder with stale fingerprint (checked out / moved seat) → claim goes to the caller, holder entry cleared", "work date before today → free"; `positions.db.test.ts` › "holder checks out → second member sits", "holder moves seat → second member sits" |
| 3 | Removing or moving the item in the editor clears its sitters (they return to their seats), in line with the spec (invalid positions only). | `positions.unit.test.ts` › "layout version bump: sitter whose tile is no longer a sit spot is cleared (item removed / moved away)", "sitter on a tile that is now a plain free tile is cleared (not kept as a floor sit)", "sitter on a tile still a sit spot is kept and re-keyed to the new version", "new sit on the old tile after the item moved is not blocked by the cleared sitter"; `positions.db.test.ts` › "layout save removing the sofa: GET no longer lists the sitter" |
| 4 | The refused client ends beside the spot standing, with the cue, and no error toast. | `sit-fallback.test.ts` (pure) cases below; `ownMove.test.ts`/`RoomMap.test.tsx` › "spotTaken(spot) walks to the fallback tile, sets the cue on the spot, calls no toast"; `CheckinPage` code read: `onRefused("spot_taken", …)` never reaches the toast/error path; manual run with two browsers (Manual test plan) |
| 5 | No regression: other refusals, rate limit, check order. | `position/route.test.ts` › "409 spot_taken passes through with its code"; existing GAME-030/032 tests unchanged; `pnpm test` |
| 6 | Occupancy is memory only and never leaks. | `positions.unit.test.ts` › "console.* never called on spot_taken"; no `db/migrations/**`, no `writeAudit` in the diff; GET response shape unchanged (`memberId,x,y,sit`) |
| 7 | Checks green. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; CI `pnpm test:db` |

## Ming verification after merge
Two real browsers (two members checked in to one room) on one sofa spot: both click it at once; one sits, the other ends standing beside it with the cue and no toast. Then: the sitter leaves and the spot is clickable again; an Admin removes the sofa in the editor and the sitter returns to their seat (at their next read, see Assumptions).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/api/error.ts` | Add `spot_taken` to `API_ERROR_CODES` (near `position_invalid`, added by GAME-030) | New 409 code | No |
| `src/ui/copy/api.ts` | English message for `spot_taken` | `apiErrorMessage` covers every code (`src/ui/copy/auth.test.ts`) | No |
| `src/lib/realtime/sit-spots.ts` (new) + `sit-spots.test.ts` | Pure `decideSit(entries, {orgRoomVersion tile, memberId}, isStale)` → `{ok:true, clear: string[]}` \| `{ok:false}`; `sitKey(x,y)`; `entryStillValid(grid, entry)` helper (see Approach) | Pure logic first; race and release cases testable without a DB | No |
| `src/server/realtime/positions.ts` (GAME-030) | Add synchronous `holderOf(org, room, version, x, y)` and `peekSitHolder`, reusing `list`; no new map | Derived occupancy | No |
| `src/server/positions/positions.ts` (GAME-030) | In `setOwnPosition`: pre-await peek, optional stale-holder read, then in the same synchronous block: revalidate version-stale entries, `decideSit`, `store.set`. In `listRoomPositions`: revalidation requires the entry kind to match (sit entry must still be a sit spot) | Ticket scope; fixes a GAME-030 gap (a `sit:true` entry on a tile that stopped being a sit spot would be kept as `free`) | No |
| `src/server/positions/positions.unit.test.ts`, `positions.db.test.ts` (GAME-030) | New cases (Tests table) | R5 | No |
| `src/app/api/rooms/[id]/position/route.ts` + `route.test.ts` (GAME-030) | No logic change expected (refusals already map by status/code); add test that 409 `spot_taken` passes through. Edit only if the status map is a closed list | R7: domain refusal only, never 401/403 | No |
| `src/lib/sprites/sit-fallback.ts` (new) + `sit-fallback.test.ts` | Pure `fallbackTile(grid, spot, from, taken)`: nearest free tile next to the spot | Client fallback, pure logic | No |
| `src/lib/sprites/move-input.ts` | `MoveHandle` gains `spotTaken: (spot: Tile) => void` | Page → map channel for the refusal | No |
| `src/ui/roomlayout/RoomMap.tsx` | Fill `handle.current.spotTaken`: `fallbackTile`, `own.store.intent({kind:"goto", tile})`, `setCue` on the spot tile; if no tile, `intent({kind:"seat"})` | Client behaviour | No |
| `src/ui/roomlayout/MoveCue.tsx`, `src/ui/copy/movement.ts` | Optional `label` prop; `movementCopy.spotTaken` ("Seat taken") | Cue not colour alone, UI copy D36 | No |
| `src/ui/checkin/CheckinPage.tsx` | Replace `takenSitSpots: EMPTY_SET` (l.258) with a memoised set from `usePositions().snapshot` (sit tiles of members other than the viewer); pass `onRefused` that calls `moveHandle.current?.spotTaken(tile)` for `spot_taken`, then `positions.refresh()` | Hand-off from GAME-032 | No |
| `src/ui/checkin/usePositions.ts` (GAME-032) | Only if `onRefused` does not already give `(code, write)` for 409; no toast on `spot_taken` | Hand-off | No |

High path prediction: none. No `src/server/http/**`, no `.env.example`, no `*auth*`/`config.*` file, no `db/migrations/**`. Do not name a new file with `auth` or `config`. Security review trigger fires (`src/server/` changed).

## Data model / migration
None. Occupancy is derived from the in-memory entries (`org`, `room`, `layoutVersion`, `sit`, `x`, `y`, `memberId`, fingerprint, `updatedAt`) that GAME-030 defines.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/[id]/position` | unchanged | unchanged; the sit write on a held spot is refused | adds 409 `spot_taken` (body `{error:{code:"spot_taken"}}`), after `not_checked_in`/`position_invalid`, no side effect; counts toward the move rate limit like other refusals; 401/403 still only from `withAuth` | unchanged |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/realtime/sit-spots.test.ts` › free spot ok; held by another active member → not ok; held by the caller → ok (re-sit, other tab); held by a stale member → ok and `clear` lists it; held under another layout version is not a holder; non-sit entry on the tile (standing) never blocks; two spots independent; entries of another room/org not passed in | AC1, AC2 |
| `src/server/positions/positions.unit.test.ts` › two simultaneous sit writes with a yielding fake `query` → one 200, one 409 `spot_taken`; loser's previous position unchanged; no `await` between `decideSit` and `store.set` (spy, same tick); sit by caller on own current spot → 200; holder moves → freed; holder reset → freed; 60 s expiry → freed; stale-fingerprint holder → caller wins and holder cleared; a holder written after the peek counts as active (updatedAt ≥ read start); no DB read when the spot has no other holder; version bump removes sitters on vanished spots, keeps still-valid ones, clears floor-sit; spot_taken does not signal (`positions`, GAME-031) and does not log | AC1-AC3, AC6 |
| `src/server/positions/positions.db.test.ts` › two members, one sofa spot, `Promise.all` POST → one 200 one 409; holder checks out → other sits; holder moves seat → other sits; other org's same room id/tile unaffected; layout save removes the sofa → sitter dropped, a standing member kept | AC1-AC3 |
| `src/app/api/rooms/[id]/position/route.test.ts` › 409 `spot_taken` passes through | AC5 |
| `src/lib/sprites/sit-fallback.test.ts` › picks the reachable 4-neighbour of the spot closest (by path) to the character; tie → the tile the sit spot faces, then n,e,s,w; skips blocked, seat, other sit-spot and out-of-room tiles; skips an unreachable neighbour; none free → null; the spot itself and taken spots are never returned | AC4 |
| `src/ui/roomlayout/RoomMap.test.tsx` (or `ownMove.test.ts`) › `spotTaken(spot)` → one `goto` to the fallback, cue on the spot tile, no `onDestination` call to the spot; no fallback → `seat` intent; reduced motion → rest is the fallback tile | AC4 |
| `src/ui/checkin/CheckinPage` / `usePositions.test.ts` › `spot_taken` refusal calls `onRefused` once, shows no toast; `takenSitSpots` excludes the viewer's own sit and includes others | AC4 |

## Approach
1. **Code and copy.** Add `spot_taken` (error.ts, copy/api.ts). R7: raised only from the service after `withAuth` and before any store write.
2. **Pure lib** `src/lib/realtime/sit-spots.ts`: `decideSit(entries, probe, isStale)`. `entries` is the room's live entries; a holder is another member's entry with `sit`, same `layoutVersion`, same tile. Stale holders (see 4) are listed for clearing and do not block. Pure `sit-fallback.ts` for the client.
3. **Store.** `holderOf(org, room, version, x, y)` over `list(org, room)` (rooms hold a few dozen entries; no second index). All keys start with the token org (R6).
4. **Service, `setOwnPosition`**, for a write whose derived kind is `sit` (a `free` or `own_seat` write skips all of this):
   - Before the grid await: `peek = store.holderOf(...)` for the destination at the current known version (from the grid cache). If another member holds it, read the room's active fingerprints (the same query `listRoomPositions` uses, one `orgQuery`, `org_id = $1` on each join) and record `readAt = now`. If no holder, no extra query.
   - Then, in one synchronous block, no `await`: revalidate version-stale entries of the room against the grid (own seat from the entry's fingerprint seat id; the entry kind must match: a `sit` entry must still be a sit spot), bump the still-valid, clear the rest; validate the caller's destination (`walkTarget`, GAME-030) ; `decideSit`, where a holder is stale when it is missing from the fresh fingerprint map or its fingerprint differs, unless `updatedAt >= readAt` (written after the read, so valid); on `ok` clear the listed stale holders and `store.set`; else return 409 `spot_taken`. A stale holder with no fresh read (none peeked) cannot occur: no holder means no stale one.
   - Order of refusals: 409 `not_checked_in`, 422 `not_checked_in_here`, 422 `position_invalid`, then 409 `spot_taken`. A refused write changes nothing and sends no `positions` signal (GAME-031).
5. **Release paths** (all derived, no code beyond the above): next write elsewhere overwrites the entry; `reset` and own-seat move clear it; check-out, reopen, move seat, D82, deactivation, work date and the 60 s rule drop it through GAME-030's fingerprint/liveness filters; a layout save drops it at the next read or write after the version change (revalidation, now kind-aware).
6. **Client.** `CheckinPage` derives `takenSitSpots` from `usePositions().snapshot` (tiles `x,y` where `sit` and member is not the viewer), so a spot already seen as taken never starts a walk (existing `walkTarget` `taken` reason → cue, `clickAction`). For the race (the snapshot was stale), the server answers `spot_taken`; GAME-032's `usePositions` calls `onRefused("spot_taken", write)` (no toast, no retry); the page calls `moveHandle.current.spotTaken({x: write.x, y: write.y})`; then `positions.refresh()`. `RoomMap` implements `spotTaken`: `fallbackTile(grid, spot, ownCurrentTile, takenSitSpots)`, then `own.store.intent({kind:"goto", tile})` (which sends one normal free-tile write via GAME-032's `onDestination`), `setCue({tile: spot})` with the "Seat taken" label. If there is no free neighbour: `intent({kind:"seat"})` (back to the own seat, sends `reset`).
7. **Rules.** R1: pure code in `src/lib`, server code under `src/server`, UI imports only lib/ui; `pnpm check:layers`. R2/R3: no schema, no env. R5: tests above. R4: nothing outside the list without an impl-log line.

## Specialist input used
None (fast lane, no consult files).

## Assumptions
- **GAME-030 (not implemented yet)** provides: the synchronous in-memory position store with `list/set/clear` and entries carrying `x, y, sit, layoutVersion, presence fingerprint, updatedAt, workDate`; `setOwnPosition`/`listRoomPositions` in `src/server/positions/positions.ts`; `POST /api/rooms/[id]/position`; the check-in fingerprint filter; lazy layout-version revalidation (keeps still-valid positions per spec l.1591); the grid cache; the move rate limiter. Names may differ at implementation; the implementer adapts and records it in `impl-log.md`. GAME-030's plan left `takenSitSpots` and `spot_taken` to this ticket.
- **GAME-030 gap fixed here:** its revalidation keeps an entry when `walkTarget` is ok and not `own_seat`. A `sit:true` entry whose tile is no longer a sit spot would come back as kind `free` and be kept as a floor sit. This ticket requires kind to match (`sit` entry needs kind `sit`).
- **GAME-031 (positions signal)** sends one `positions` signal per accepted write after the synchronous block; `spot_taken` is a refusal and must not signal.
- **GAME-032** adds `usePositions` returning `snapshot` (the last `RoomPositionsResponse` of the shown room) and accepting `onRefused(code, write)`; its write queue drops 409/422 (no blind retry) and reports `refused`. `takenSitSpots` goes where `EMPTY_SET` is at `CheckinPage.tsx:258` (hand-off in GAME-032 plan l.172). GAME-032 deliberately passes no `takenSitSpots` to the remote reconcile (the server arbitrated). GAME-025 (`walkTarget` reason `taken`, `takenSitSpots` in `move.ts`/`ownMove.ts`) and GAME-026 (`chair.public`) are merged on `main`.
- **Layout save visibility.** There is no layout signal kind (`ROOM_SIGNAL_KINDS` = presence, chat, positions), so a sitter whose item is removed is dropped at the next position read/write after the save (the next `positions`/presence signal, room open, or the 30 s re-read); no eager sweep is added. The sitter's own client redraws from its next GET. Question 3.
- **Peek then act.** The one-time holder peek happens before awaits; the final decision is re-made in the synchronous block, so a holder that appears after the peek still wins (it was written after `readAt`, treated active). Single process (GAME-030 assumption; spec §8): with two instances arbitration is per instance.
- **Hotspots (sequential batch, rebase expected):** `src/lib/api/error.ts`, `src/ui/copy/api.ts`, `src/server/positions/positions.ts` + tests, `src/server/realtime/positions.ts`, the position route (GAME-030, GAME-031 earlier); `CheckinPage.tsx`, `usePositions.ts`, `ownMove.ts` area, `RoomMap.tsx` (GAME-029, GAME-032 earlier; proposed GAME-034 later).
- Size: about 250 production lines + 350 test lines, one slice.

## Questions for Ming (non-blocking; the plan proceeds on the defaults)
1. **Item moved but tile still a sit spot.** If the editor shifts or resizes a sofa so a sitter's tile is still a sit spot, the sitter stays (spec l.1591 "invalid" test, as GAME-030 planned). The ticket wording "moving the item clears its sitters" would clear them. *Default: follow the spec (clear only when the tile stops being a sit spot).*
2. **Derived occupancy instead of a claims map.** *Default: derive from position entries (spec l.156); no separate claims structure.*
3. **When removed-item sitters disappear for others.** *Default: lazily at the next read/write (no new signal kind, no eager hook in layout save).*
4. **Cue wording and fallback.** Reuse the "can't reach" cue shape with the text "Seat taken", on the spot tile. *Default: yes.* "Next to the spot" means the 4 neighbours, nearest by walking path, tie-breaking to the tile the seat faces. *Default: yes.* If every neighbour is blocked or unreachable the character goes back to its own seat. *Default: yes.*
5. **Own seat.** Out of scope as in the ticket: own seat spot is never claimed; two members cannot both own it anyway.

## Blocking questions
None.

## Split proposal
None.
