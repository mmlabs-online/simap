# GAME-032 consult — software-architect (2026-12-07)

## Findings
1. **The remote-character model already exists.** `src/lib/sprites/move.ts` is pure and keyed by seat. It has `Motion` with rest seat/stand/sit, `moveTo` (re-routes from the tile being entered; goto/sit/seat intents), `presenceMove` (walk-out starts from the current position), `settle`, `skip`, `revalidate` and `motionFrame`. Today only the own character uses it, through `src/ui/roomlayout/ownMove.ts`. Remote characters fit as a `Map<seatId, Motion>` driven by the same functions; `held` and `latched` stay unused.
2. **Members can be joined to seats.** `RoomPresenceMember` (`src/lib/presence/types.ts:18`) has `memberId` + `seatId`, and the GAME-030 DTO has `memberId,x,y,sit`.
3. **The client drops the new signal today.** `useRoomEvents.kindOf` (`src/ui/checkin/useRoomEvents.ts:16-23`) keeps only `presence`/`chat`, so a `positions` signal would be thrown away. GAME-031 adds the kind server-side (`signal.ts:4`). This client filter and a new `onPositions` handler belong to GAME-032.
4. **Settling only covers the own character.** `WalkLayer` takes `walks` (presence walks, ended together by `onDone`) and one `own: Motion` with `onOwnSettle`. Remote motions need their own settle and frame path. GAME-029's `layerPainters({walkers, own, …})` should take a list of motions, not one `own`.
5. **Ownership is unclear.** `useWalks` → `splitOwn` sends presence intents for the own seed to the own controller and everything else to `startWalks`. A remote member who is away from their seat must also bypass `startWalks`. Otherwise a check-out walk-out starts at the seat, but spec l.1586-1587 says "the walk-out starts from it first".
6. **The server cannot tell "Back to my seat" from a cleared position.** GAME-030 stores a move to `own_seat` as cleared, the same as a clear. The spec says a cleared position draws at the seat "without a walk for others". So when a member uses "Back to my seat", viewers see a jump, not a walk.

## Recommendations
- **R-a: reconciliation in lib (AC1, AC2, AC5; Test plan "Unit").** Add a pure function `reconcile(prev, snapshot, presence, ctx)` in `src/lib/sprites/` (e.g. `remote.ts`) that turns each member's diff into an intent: `goto` for stand, `sit` for sit, a jump via `atSeat` when cleared. Apply it with `moveTo`, using `ctx.reduced` so reduced motion jumps. Unit-test the diff → motions here; it is the ticket's named unit test.
- **R-b: two stores, two layers (R1).**
  - A remote-motions store in `src/ui/roomlayout/`, like `createOwnMove`, but it never writes to the API.
  - A `usePositions` hook in `src/ui/checkin/`. It owns `apiFetch` and holds the snapshot, the read sequence number (drop answers that arrive out of order, as `useRoomPresence` does) and the write queue. It passes `positions` and `onWalkStart` through `presenceView.move`.
  - Route remote seats that are away from their seat out of `startWalks` (generalise `splitOwn`), so check-out walks out from the current position. Add away remote seats to `hidden`, like `ownHiddenSeat`.
- **R-c: write queue, latest wins (spec l.1571, l.1582).**
  - Derive each write from the *resulting* `motion.rest` after `intent()`: seat → `{reset}`, stand → `{x,y}`, sit → `{x,y,sit:true}`. This covers clicks, arrow steps and "Sit here" alike. Presence-driven motions never write.
  - Keep at most one request in flight and replace any queued write with the latest.
  - On 429, wait `Retry-After`, then send the latest destination. A re-read alone leaves other viewers stuck on the old position.
- **R-d: reset before the first read (spec l.1589).** On room open, send `{reset:true}` only when presence shows a check-in to this room. Do the initial GET only after the reset resolves; otherwise the first read shows the stale own entry.
- **R-e: the own entry in a read (OQ-126).** Ignore it while a write is in flight. Otherwise, if it differs from the last acknowledged write, another tab won: move the own character there with `moveTo`. A matching entry is just this tab's own echo; do nothing.
- **R-f: re-sync paths (AC3).** Re-read on `ready`, on 429 and on the presence safety-net poll while the stream is down. Without the poll, a stream that is down means positions never update.
- **R-g: hand-off to GAME-033.** Expose the snapshot so GAME-033 only derives `takenSitSpots` (the `OwnSync.takenSitSpots` input already exists). Do not build occupancy here.
- **R-h: AC4.** It is probably already met by the GAME-028 gating on `ownSeatId`. Verify it with a test; no new code.

## Risks
- **Two reads race.** Positions and presence are separate reads. A position can arrive for a member whose check-out presence has not landed yet: they jump to the seat, then walk out from it, which breaks l.1587. Mitigation: before jumping a cleared member, wait for the next presence read, or refresh presence on a clear.
- **Walker cap.** `MAX_WALKERS = 8`: decide whether remote walks count toward it. Beyond the cap, jump rather than hide.
- **Rebase and GAME-034.** GAME-029 also edits `WalkLayer`/`RoomMap`, so expect a rebase. Seats of away remote members draw as "away" until GAME-034 ships.
- **Size.** M is optimistic. This ticket adds two stores, a write queue, multi-tab adoption and four `WalkLayer`/`useWalks` seams (estimate: roughly 500+ production lines).

## Open questions
1. **Split?** Default: one ticket, because AC1 needs both the write and the read. Split line if the planner estimates more than about 500 production lines:
   - GAME-032: own writes, reset, read and remote drawing (AC1, AC2, AC4, AC5).
   - New ticket: re-sync hardening, meaning multi-tab own adoption, 429 retry and the check-out ordering race (AC3 plus the OQ-126 scope).
2. **"Back to my seat" (Finding 6).** For viewers this is a jump. Accept it, or have GAME-030 keep an "at seat" entry so viewers see a walk?
3. **Rate-limit headroom.** Holding an arrow key writes about 2.8/s, under the 5/s limit. Should the client also throttle click-spam re-routes before they reach the server?

Files: src/lib/sprites/move.ts, src/ui/roomlayout/ownMove.ts, src/ui/roomlayout/useWalks.ts, src/ui/roomlayout/WalkLayer.tsx, src/ui/roomlayout/RoomMap.tsx (lines 160-218), src/ui/checkin/useRoomEvents.ts, src/ui/checkin/CheckinPage.tsx (lines 146-190), src/lib/realtime/signal.ts.
