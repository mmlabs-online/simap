# Consult — software-architect (GAME-035, 2026-12-08)

GAME-035 architecture consult (read-only)

## Findings
1. **The echo check has no sequencing.** `createPositionsSync` (`src/ui/checkin/usePositions.ts`) drops the write response. `writeDone` only clears `inFlight`, and nothing records the last acknowledged write. Reads and writes run on their own paths, so a read can start before this tab's write is sent and answer after the ack. That stale own entry differs from the last ack and would be wrongly adopted as "another tab", walking the character back.
2. **`ownMove.intent()` always calls `write()` and so `onDestination`.** If `adoptRemote` goes through it, the adoption re-writes the position, and two tabs then ping-pong last-write-wins forever. `settle()` also calls `write(before, next)` whenever `destKey` changes, so an adoption applied at settle has to skip that too.
3. **The own entry is never shown to the map.** `positionsBySeat` (`src/lib/sprites/remote.ts:20`) leaves out the own seat. Nothing passes the own member's entry to `RoomMap` or the own store.
4. **A remote walk-out currently starts from the seat.** Presence `out` intents go through `splitOwn` → `startWalks` (`useWalks.ts:63`), which walks out from the seat spot. The layout effect in `useWalks` runs before `useRemoteSync`, so the remote store still holds the standing motion when the intent arrives. That is the right hook point. But `reconcile` only keeps seats that have a target, and `positionsBySeat` drops members who are not in presence. So even a motion routed to the remote store would be dropped by the next `sync` unless an `out` walk is carried over, the way `ownMove.sync` keeps `walk.mode === "out"` (line 155).
5. **There are two race orders.**
   - Positions read first: the member is still present with no target. `reconcile` drops the motion, the character jumps to the seat, then the presence `out` walks out from the seat. This is AC3.
   - Presence first: covered by finding 4. This is AC2.
6. **`poll.refreshNow()` is not a "fresh answer" barrier** (`src/lib/presence/poll.ts:108`). While a load is in flight it sets `dirty` and returns the old promise, which resolves with data that may predate the check-out.
7. **The same race hits the own character across tabs.** Tab B checks out; tab A sees its own entry cleared and would adopt "back to seat", then walk out from the seat.

## Recommendations
- **R-a (AC1). Put the adoption decision in a pure lib function** (e.g. `src/lib/realtime/own-entry.ts`), which is easy to unit-test and allowed by R1.
  - `createPositionsSync` keeps `lastAck: PositionWrite` (set on an ok `writeDone`; the open reset counts) and a `writeSeq` that goes up on every send.
  - Each read records `writeSeq` when it starts. The own entry is "stable" only if the queue is idle (no `inFlight`, no `queued`, no `holdUntil`) and `writeSeq` did not change during the read.
  - Adopt only when the entry is stable, differs from `lastAck`, and the tab steers. Pass the result out next to the snapshot (e.g. `ownForeign: PositionWrite | null`). Comparing against `lastAck` rather than the local motion matches the ticket.
- **R-b. `ownMove.adoptRemote(w)` must never call `onDestination`.**
  - It maps `move` to a `goto` or `sit` intent and `reset` to a `seat` intent, then calls `moveTo` directly.
  - If `motion.walk` or `held` is set, it stores one held adoption (latest wins). `settle()` applies it once the walk ends with no held key, and only after `settle`'s own `write`, so that write sees the pre-adoption state.
  - A local `intent()` drops any held adoption (the local write is newer).
  - Once the adoption is applied, update `lastAck` to the adopted write so the next read does not re-adopt. `destKey` makes a re-adopt harmless anyway.
- **R-c. Find the own entry by `memberId`** from `members` using `my.seatId`. Either add an `ownPositionOf` next to `positionsBySeat` or return it from R-a.
- **R-d (AC2). Make routing a general function**, e.g. `splitIntents(intents, ownSeed, remoteSeats)` → `{own, remote, others}`. Seats that have a remote motion go to a new `remote.presence(intents, ctx)`, which uses `presenceMove(motion, intent)` the same way `ownMove.presence` does. Change `reconcile` to carry over earlier motions that have a running `out` walk; `settleRemote` already removes them when they finish.
- **R-e (AC3). Keep the character in place for one fresh presence answer, without timers in the store.**
  - A seat with no target that is still present and away keeps its motion, marked `pendingClear` with the current `presenceEpoch`.
  - `CheckinPage` asks for a presence refresh and raises `presenceEpoch` (passed in `RemoteSync`) only when an answer that was requested after the clear arrives. Count completed loads in the poll, or expose a `refreshAfter()` that resolves after the dirty re-run. Do not just await `refreshNow()`.
  - When the epoch advances: if there is an `out` intent, walk out from the current tile (R-d); if the member is still present, jump to the seat, which keeps the spec's "cleared → seat, without a walk for others".
  - Use the same deferral for a cleared own entry adopted in another tab (finding 7).
- **R-f. Leave the optional `layoutVersion` check to a follow-up (R4).** The ticket marks it optional, the client's layout version and reload path are not wired here, and it adds a separate risk.

## Risks
- **Ping-pong writes between tabs** if any path from an adoption reaches `write()`. Add a test that asserts `onDestination` is never called on adoption, both directly and at settle.
- **Stale-read adoption** (finding 1) causes visible "rubber-banding" if the sequencing is skipped.
- **A `pendingClear` that never resolves** (presence stream down, poll slow) leaves a ghost standing until the next poll, up to the poll delay. Resolve it on any completed presence load, and resolve it at once when the room changes or reduced motion is on.
- **Walker budget:** remote `out` walks moved out of `startWalks` must still count toward `busy`/`MAX_WALKERS`, and `remoteHiddenSeats` must still hide the seat during the walk-out.
- **A refused own write** (`position_invalid`, `spot_taken`) leaves `lastAck` behind the local motion. The read that follows a refusal shows `lastAck`, so nothing is adopted. That is correct, but needs a test so GAME-033's cue path does not regress.
- **Size:** this touches 6–7 files across lib, ui and checkin. M is tight; keep `layoutVersion` out.

## Open questions
1. Does an adopted move announce in the live region? I recommend no, matching presence walks (`announce = false`).
2. How should a `pendingClear` resolve if no fresh presence answer arrives: a time bound (e.g. 3 s, as a fallback timer in `CheckinPage`) or the next completed load only?
3. Should a tab that does not steer (shown room is not the member's check-in room) ignore its own entry entirely? I assume yes, because it draws no own character.

Files: /home/user/simap/src/ui/roomlayout/ownMove.ts, /home/user/simap/src/ui/roomlayout/remoteMove.ts, /home/user/simap/src/ui/roomlayout/useWalks.ts, /home/user/simap/src/ui/checkin/usePositions.ts, /home/user/simap/src/ui/checkin/CheckinPage.tsx, /home/user/simap/src/lib/sprites/remote.ts, /home/user/simap/src/lib/sprites/move.ts, /home/user/simap/src/lib/realtime/position-queue.ts, /home/user/simap/src/lib/presence/poll.ts. Spec: /home/user/simap/docs/spec-v1.md:1586-1590, :2251.
