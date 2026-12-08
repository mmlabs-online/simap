# GAME-032 consult — frontend-developer (2026-12-07)

Sources: the GAME-032 ticket, the GAME-029, GAME-030 and GAME-031 plans, and `ownMove.ts`, `move.ts` and `useRoomEvents.ts`.

## Findings
- **Own movement:**
  - `createOwnMove` (`src/ui/roomlayout/ownMove.ts`) holds a `Motion` for the own character only. It says "never calls the API".
  - Own walks are built by `moveTo` and `go` in `src/lib/sprites/move.ts`. `Rest` is `seat | stand | sit`.
  - There is no hook where an intent turns into a position write. The ticket's "one write per walk start" needs a new seam.
  - `ownMove.intent()` returns `r.outcome`, and `moveTo` also accepts `takenSitSpots` (GAME-033's input). The write can fire from `intent()` when the walk starts, or from a `set()` observer that sees the destination change.
- **Signals:**
  - `useRoomEvents` (`src/ui/checkin/useRoomEvents.ts`) hard-codes `presence | chat` in `kindOf`, and `onSignal` maps anything else to `onChat`.
  - `RoomSignalKind` comes from `ROOM_SIGNAL_KINDS` in `src/lib/realtime/signal.ts`. Once GAME-031 adds `positions`, the unknown-else-chat branch would wrongly fire `onChat` for it. `kindOf` must also accept `positions`, and `Handlers` needs `onPositions`.
  - `onReady` already fires on every `ready`, including after a reconnect. It currently refetches presence and chat, so GAME-032 adds a positions refetch there.
- **429 and reconnect re-sync:** `createRoomEventsClient` is pure and injected. A 429 on the position write is a separate client path.
- **Drawing:**
  - GAME-029 `characterPainter` and `layerPainters({ idle, ambient, walkers, own, occluders, manifest, now })` take `walkers` as `ActiveWalk[]`. Remote characters fit there.
  - `WalkLayer` repaints only while walks are active. Remote walks therefore have to go through the same `walks` prop, or they will not animate.
  - `MAX_WALKERS = 8` (`walk.ts:25`) is enforced in `planWalk` for presence walks (`walk.ts:211`). GAME-029 states the own character is outside the cap.
  - Remote position walks are a new source. Decide whether they share the cap. With many members, an unbounded count breaks the VIS-05 bar (8 walkers).
- **Remote walk construction:** `build()` in `move.ts` creates an `ActiveWalk` with id `${seed}#own`, `mode`, `endPose` and `hideSeat`. A remote walk needs a per-member id, such as the `memberId` from the positions DTO. It also needs a `Who` for each member. `Who` comes from `SeatView` (`whoOf`), found through the member's seat in presence/views.
- **DTO:** `GET /positions` returns `{roomId, workDate, layoutVersion, positions:[{memberId,x,y,sit}]}`. `sit` gives the end pose. The seat spot is implied by absence (`position: null` = at seat).
  - The DTO has no seat id. The member-to-seat/`who` mapping must come from presence data. Check that the presence read exposes `memberId` per seat. If it does not, that is a gap.
- **Server stores only the destination, not the path.** The client plans the path itself with `findPath` on its own grid, from the member's previous drawn tile.

## Recommendations
1. **Pure reconciler in lib** (`src/lib/sprites/remote.ts`, or the like):
   - Signature: `reconcile(prev: Map<memberId, Drawn>, next: positions[], grid, who lookup, now, reduced) → { walks, rests, removed }`.
   - It diffs two snapshots (AC test plan), plans paths with `findPath`, and leaves unchanged members alone.
   - A cleared position walks back to the seat through the existing `in` or `out` mode, or jumps when reduced.
   - It keeps rest state (`stand`, `sit`, `seat`) per remote member for drawing after the walk ends.
2. **New hook** `useRemotePositions` in `src/ui/roomlayout/` (the ticket names a new hook there):
   - It fetches on room open, `onPositions` and `onReady`.
   - It coalesces refetches (one in flight, one queued).
   - It handles 429 with `Retry-After` and a full re-sync.
   - Stale-response guard by request counter.
3. **Own-tab rules:**
   - Send `{reset:true}` on room open.
   - Skip the own `memberId` in the reconcile unless a different tab moved it. Last write wins: when the server position differs from the own `Motion` rest, adopt it via `ownMove` (new `adoptRemote(rest)`).
   - Do not interrupt a local walk mid-way. Queue the server position and apply it at `settle`. This is the ticket's named risk.
4. **Write path:**
   - One POST per walk start, using the destination tile and `sit`.
   - Return to the own seat = `{reset:true}`.
   - On 409/422, reconcile to the server position (refetch). On 429, back off and refetch. Do not retry a write blindly (`apiFetch` re-sends once on 401/403, per R7).
   - Make sure fire-and-forget writes cannot reorder: serialize them per tab and keep the latest.
5. **Move controls:** viewers who are not checked in get no controls. This already holds for non-owners, because `createOwnMove` only exists with `ownSeatId`. Write a test that the hook sends no write without an `ownSeatId`. Do not render other members' characters as interactive.
6. **Signals:** extend `kindOf` and `Handlers`, and keep `onChat` strictly for `chat`. Add a `useRoomEvents` test.
7. **Cap:** put remote walkers into the GAME-029 `layerPainters` `walkers` list, and cap simultaneous remote animated walks at the `MAX_WALKERS` budget. Excess walks jump (snap) to the end tile. State this in the plan.
8. **Hotspots:** GAME-032 rebases on `WalkLayer.tsx` and `RoomMap.tsx` (GAME-029). Keep the diff there to prop wiring.

## Risks
- A remote walk arriving mid-local-walk of the same member in another tab (queue at `settle`, see rec. 3).
- Refetch load. The server coalesces signals per 250 ms, but the client must also dedupe in-flight fetches.
- The `memberId` to `who`/seat mapping is missing in presence if it is not exposed.
- A member's character with no tile on the client grid (grid drift, layout version change): fall back to the seat. Compare `layoutVersion`.
- Hidden tabs close the stream (D152), so the tab must do a full re-sync on `ready` (already via `onReady`).
- Position clear at 60 s after stream close can race with a quick reconnect. A `ready` re-sync resolves it.
- Performance: `findPath` per changed member per signal. Fine at room scale.

## Open questions
1. Does the presence read expose `memberId` per seat, so a position can be matched to a seat and `who`? If it does not, add it to an existing DTO (and note which ticket owns that change).
2. Do remote walks count against `MAX_WALKERS`? Default: yes, with a snap beyond the cap.
3. Where should the write fire: inside `ownMove.intent()` (a store-level callback), or from the map component? Default: a callback injected into `createOwnMove`, to keep it testable.
4. What does a remote member's character do while away-from-seat, before GAME-034 (tag and seat look)? Default: the seat shows `away` as today. The tag stays at the seat. The character is drawn walking or standing.
5. Does a not-checked-in viewer need the same `positions` fetch? Yes (the GET works for any org member). Confirm the D86 super-admin is included (the GAME-030 plan says yes).
