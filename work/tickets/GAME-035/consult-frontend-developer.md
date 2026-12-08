# Consult — frontend-developer (GAME-035, 2026-12-08)

Consult report GAME-035 (read-only; I read the ticket plus ownMove.ts, remoteMove.ts, useWalks.ts, usePositions.ts, lib/sprites/remote.ts, move.ts, CheckinPage.tsx:235-285 and RoomMap.tsx:180-250).

FINDINGS
- `ownMove.adoptRemote` does not exist yet. The ticket names it as new API. The store has `intent`, `presence`, `adopt(walk)`, `settle`, `sync`.
- The own entry is never exposed to the map. `positionsBySeat(positions, members, ownSeatId)` (src/lib/sprites/remote.ts:11) skips the own seat. CheckinPage.tsx:258-265 feeds only the others into `presenceView.positions`. The own entry (by member id) is dropped, so a new prop or return value is needed.
- There is no "last acknowledged write" on the client.
  - `createPositionsSync` (usePositions.ts) keeps `queue.inFlight` and `queued`. `writeDone` clears `inFlight` on success and does not record the acked write.
  - The server entry for the own member is `{x,y,sit}` or absent, and absent means reset. The own store maps this with `destKey`, where a seat rest means cleared.
  - So the echo check needs to be: the read's own entry equals the tab's own current/last-written destination (`destKey` of the motion's rest, or the last written `PositionWrite`). Reads with `inFlight` or `queued` non-null must be ignored; "no write in flight" must include `queued` and the 429 hold (`holdUntil`).
  - Gap: `usePositions` exposes no `pendingWrite` flag, and reads race writes. A read that started before the write was acked can return the old value and look like another tab's move. Plan this: e.g. a `lastAcked` value plus a `pending` check at the time the snapshot is delivered. Better still, ignore any snapshot whose request began while a write was in flight, using a per-read "writes sent" counter.
- `splitOwn` (move.ts:370) splits by `ownSeed` only. After a remote member's check-out, `startWalks` in `useWalks` (line 66) walks from the door or seat, because it has no knowledge of the remote store. `remote.ts reconcile` also drops a motion whose seat is no longer `present`. Check-out then makes `reconcile` omit that entry (`present.has(seatId)` false, so `continue`), so the remote motion is lost before the walk-out can use it.
- `presenceMove(m, intent, c)` already does the "walk out from where the character is" for the own store (origin, door path). It is generic over `Motion`, so remote walk-out can reuse it with `intent.kind==="out"`.
- Race: the sequence is positions read (cleared entry, so reconcile returns the character to the seat) and then presence answer (out). The reverse order is also possible, and the stream makes both likely. When the position clears before the presence answer, reconcile has `present` true and no target, so the motion is dropped (character jumps to the seat), and the later `out` intent then walks from the seat.
- `layoutVersion` is already in `RoomPositionsResponse` and in write responses. The client layout version source was not checked; this item is optional.

RECOMMENDATIONS
1. Own entry (AC1):
   - Make `positionsBySeat` unchanged, and add `ownPosition(positions, ownMemberId)` in lib/sprites/remote.ts (pure, unit-testable). It returns `RemoteTarget | null`, where null means no entry or cleared.
   - Pass it as a new prop (`presenceView.move.ownRemote`) through RoomMap into `useOwnSync`, or call `own.store.adoptRemote(target|null, {pending})`.
   - In `createOwnMove` add `adoptRemote(target)`:
     - If the target equals `destKey(motion)`, do nothing (echo). Also do nothing if a write is pending, which the caller passes in.
     - If no walk is running, call `moveTo(motion, goto/sit intent)` and `set` WITHOUT `write()` and without `announce`. Writing back would echo the move and loop between tabs.
     - If a walk is running, store `queuedRemote` and apply it in `settle()` after the walk completes (clear on any local `intent` or newer remote).
     - A null target while away means another tab reset: go to seat via `moveTo` `{kind:"seat"}`; check the intent name in move-input.ts.
2. Expose from `createPositionsSync` a `hasPending()` (inFlight or queued or hold) and pass it with the snapshot; drop or defer snapshots whose read began during a write. Add a `readSeq`/`writeSeq` guard.
3. Remote walk-out (AC2):
   - Change `splitOwn` to a three-way split, or add a `remote` store method `presence(intents)` that uses `presenceMove(existingMotion, intent, ctx)` for `out` and `move`.
   - In `useWalks`, route others whose seat has a motion in the remote store (`remote.has(seatId)`) to it; keep `startWalks` for those at their seat.
   - In `reconcile`, keep a motion that has a running out-walk (`m.walk?.mode==="out"`) even when the seat is no longer present, and let `settleRemote` end it (`settle` returns null for out).
   - Order concern: `useWalks`'s layout effect must run before `useRemoteSync` (already declared in that order; keep).
4. Race (AC3): in `reconcile`, if a motion exists, the member is `present`, and the target is absent, keep the current motion for a hold window: either until the next presence answer or call `refresh` of presence. Simplest is a store-level `pendingClear` set that `sync` consults. A cleared target with presence still `present` is held, and released on the next `sync` where presence changed (out: walk from the tile; still present: go back to the seat) or after a time bound (say 2 to 3 s, using `o.now()`, no timers in the stores). Alternatively trigger presence refresh through a callback prop. Pick one and document it.
5. Optional `layoutVersion`: compare `snapshot.layoutVersion` against the client layout version and call the layout reload. Only do it if a client layout version is cheap to get; otherwise send to follow-ups (R4).
6. Tests (R5): extend ownMove.test.ts (echo, other tab, during a walk applies at settle, null target), remoteMove.test.ts and `remote.test.ts` (out-walk from a standing tile, cleared-then-out ordering both ways), and usePositions.test.ts (pending flag, stale read dropped). `move.test.ts` for `splitOwn` if its signature changes.
7. Layers (R1): all changes stay in `src/ui/**` and `src/lib/**`, with no server imports. Any new UI copy goes to `src/ui/copy/`; none is needed.

RISKS
- Write-back loop between two tabs if `adoptRemote` calls `write()`; keep it silent.
- A stale read that began before a write returns the old entry and snaps the character back (flicker). The in-flight guard in item 2 is essential.
- Reduced motion: the adopted move should jump (moveTo already handles `reduced`).
- A remote out-walk consumes a `MAX_WALKERS` slot; reuse the existing `busy`/reduced fallback.
- `presenceMove` with `m.rest.kind==="seat"` plans a walk-out from the seat; make sure a remote at its seat still goes through `startWalks` and does not get double walks.
- After a seat change in another tab, `ownSeatId` and the motion's `seatId` differ; the adopted target may be invalid on the new grid, so keep the `revalidate` fallback.

OPEN QUESTIONS
- The hold window for the race: time-bound or refresh-driven (a presence refresh trigger from `CheckinPage`)? I suggest the refresh trigger plus a time cap.
- Does the spec (PRE-09 `:1587`, D152) fix how a cleared position by another tab is shown (go to seat vs stay)? I did not read `docs/spec-v1.md`; the planner should check it.
- Is a client-side layout version available (for the optional item)? If not, defer to follow-ups.
- Which signal tells a tab that "a write is in flight" across reads: should the snapshot carry the acked write, or should `usePositions` filter it before `onSnapshot`? I recommend filtering inside `createPositionsSync`.
