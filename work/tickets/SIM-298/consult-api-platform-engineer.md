SIM-298 server consult (read-only). Paths are relative to /home/user/simap/.claude/worktrees/board/.claude/worktrees/sim-298.

## Findings
1. **Write path** (`src/server/positions/positions.ts`): `walkTarget` decides `sit`. A bad tile, or a `sit` mismatch, is 422 `position_invalid` (179-187). `decideSit` gives 409 `spot_taken` (198-207, `src/lib/realtime/sit-spots.ts:15`). Validation and store run with no await (174), so they are atomic in one process.
2. **The bench already works** through `SIT_RULES` (`src/lib/sprites/sit-spots.ts:17-21`). `scene.tet` front-row tiles are blocked, so they are refused today.
3. **Standing spots need no wire change.** `{x,y,sit}` and `RoomPositionDto` suffice.
4. **Hold time is not stored.** `updatedAt` is reset on every accepted write, including the same tile (219). The layout revalidation spread keeps it (195, 285).
5. **Check-out does not remove the entry at once.** It goes stale and is dropped on the next read (253-259). The write path loads staleness only when the destination is held (159-169).
6. **Displaced member:** clearing the entry is enough. Their tab's `ownForeign` yields `reset` (`src/lib/realtime/own-entry.ts:43-55`), and `applyRemote` puts them home at once (`src/ui/roomlayout/ownMove.ts:152-157`), meaning seat or lobby spawn. The server computes no tile. The signal carries no member data.
7. **The client ignores the write response** (`src/ui/checkin/positions-api.ts:87`) and walks before the server answers. A refused `spot_taken` moves the character beside the spot (`RoomMap.tsx:487-495`), which breaks "full: nobody moves".

## Recommendations
**A. Spot rule (AC1-2).** Add a standing variant of the library rule (`dir:"s"`, `pose:"stand"`, scene flag) that feeds `grid.sitSpots`. `walkTarget` returns kind `sit` with pose `stand`, so `sit:true` means "holds a fixed spot". Keep spot membership derived from the grid, never from client input. Check that `rest.kind`, `destKey` (`ownMove.ts:159`), arrival revalidation (`move.ts:395`) and pet sleep (`pet-follow.ts:78`) do not treat a stander as a sitter.

**B. Store `heldSince` (AC3).** Add it to `PositionEntry`. Keep it when the previous entry has the same member, room, tile and `sit`; otherwise set `now`. Never send or log it.

**C. Takeover (AC2-3),** inside the synchronous block, after revalidation (189-197):
- Run it only when the destination is a **scene** spot and is held. Sofas and `chair.public` keep today's path.
- Drop stale holders among all scene spots first, using `fresh`.
- If a scene spot is free, answer 409 `spot_taken`.
- If the requester already holds a scene spot, answer 409 and evict nobody.
- Otherwise take the holder with the oldest `heldSince` where `now - heldSince > 600_000` (tie: leftmost). Clear them, store the requester on **that** tile with a new `heldSince`, and signal once.
- If nobody qualifies, answer 409. I suggest an additive `scene_full` code (`src/lib/api/error.ts`) so the client need not guess "full" from a stale snapshot.

**D. Request and response.** Keep both shapes. The client posts any held scene spot, and a 200 may return a different `x,y` from the one asked. The client must read it, set `ack` to the returned tile, and only then walk. For a full scene it writes first and walks after. Free-spot clicks can stay optimistic.

The alternative (only the longest-held tile succeeds, the client tries all three) needs no response handling, but costs up to three writes and still needs write-before-walk. I prefer D.

**E. Leaving (AC5).** Existing rules cover it: walk away or reset (175-183), presence mismatch (check-out, move room, day change), layout save through `gridKey` (189-197, 262-290), and restart. No new hook is needed. A scene moved by one tile can leave a holder on a still-valid spot with `heldSince` intact; accept and test that.

**F. R7, limits, scope.** Keep the existing order: auth wrapper, 429 before DB work (`position/route.ts:22-28`), then 404/409/422. No new 401/403. Keys are already org:room, and lobbies and super-admin need no special case (128, 154). No migration.

## Risks
- **Chain eviction:** a displaced member can immediately take another spot held over 10 minutes. It ends after at most three, because each new holder is protected. The spec sets no cooldown.
- **Stale tab:** someone aiming at a spot they saw as free can trigger a takeover if the scene filled meanwhile. This matches the spec.
- **429:** the queue resends later (`position-queue.ts:48-57`), so the client must not assume success.
- **Older tab during rollout:** standing tiles are blocked in its grid, so remote standers are not placed there (`remote.ts:94-105`), probably shown at their seat or not at all (not verified). It cannot write those tiles. Reload fixes it.
- **Older image with a new tab:** 422 `position_invalid`, harmless. Positions are lost on restart.
- **Brief overlap:** other viewers may see the evicted character held on the spot until presence is re-read (`position-hold.ts:48-57`).
- Adding the rule also changes scene draw depth (`placement.ts:949-956`); verify with screenshots.

## Open questions
1. Does `heldSince` reset when a member hops between spots of the same scene? By default it does (per spot, as the spec reads).
2. Should a displaced member have a re-take cooldown? Default: none.
3. Does the displaced member get a message? The spec asks only that a running countdown stops.
4. Is `scene_full` acceptable beside the ticket's `spot_taken`?

## Tests (AC2, AC3, AC5, R5)
- Exactly 600,000 ms (no takeover) and 600,001 ms.
- A same-tile re-post keeps `heldSince`; leaving and returning resets it.
- Longest-held wins; two concurrent takers; the evicted member re-taking.
- A requester already on a spot; one free or stale holder means no eviction.
- Sofa and `chair.public` held over 10 minutes are never taken; the bench is.
- Scene removed or moved on layout save, check-out, lobby.
- A standing tile with `sit:false` is 422.
- Org isolation, `heldSince` absent from reads, 429 changes nothing.
- Client: redirected 200 and full scene without movement.
