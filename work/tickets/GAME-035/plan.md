Status: READY

# Plan — GAME-035: Positions re-sync hardening: multi-tab own position and walk-out from the current position

## Scope summary
Spec PRE-09 *Shared positions* (`docs/spec-v1.md:1586-1590`):
> A position is cleared (the character draws at its seat spot again, without a walk for others) when the member
> checks out (the walk-out starts from it first), checks in or moves seat (PRE-03), [...] when they reload the page or
> open the room in a new page load [...]. Several tabs of one member: last write wins (OQ-126).

OQ-126 (`docs/spec-v1.md:2251-2252`, answered with the default, D152):
> last write wins; the member's other tabs draw their character at the server position like any viewer; a reload in
> any tab resets the position to the seat.

PRE-07 (`docs/spec-v1.md:1399-1400`):
> (PRE-09) Walk-in ends on the member's seat spot; walk-out starts from the character's current free position
> (standing tile or the public chair it sits on), not from the seat.

Ticket scope items 1-3 are implemented. Item 4 (optional `layoutVersion` reload) goes to follow-ups (see Specialist input, R4).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1a | A move in one tab shows in the same member's other tab | `own-entry.test.ts › ownForeign returns the server entry when it differs from the last ack on a stable read`; `ownMove.test.ts › adoptRemote walks to an adopted tile without calling onDestination`; `ownMove.test.ts › adoptRemote of a reset jumps to the seat`; manual: two tabs of one member, click a tile in tab A, tab B walks there within about a second |
| 1b | This tab's own echo does nothing | `own-entry.test.ts › ownForeign ignores an entry equal to the last ack`; `usePositions.test.ts › a read that overlaps a write is delivered unstable`; `usePositions.test.ts › a write sent after a stable read marks the snapshot unstable`; `ownMove.test.ts › adoptRemote of the current destination is a no-op` |
| 1c | An adopted move during a local walk applies at settle | `ownMove.test.ts › adoptRemote during a walk is held and applied at settle, without a write`; `ownMove.test.ts › a local intent drops a held adoption` |
| 2 | A remote member who checks out while standing away walks out from where they stand | `remote.test.ts › presenceRemote walks an away member out from the standing tile`; `remote.test.ts › reconcile carries a running out-walk of a member who left presence`; `move.test.ts › splitIntents routes out and move intents of seats with a remote motion to remote`; manual: two browsers, B walks to a tile then checks out, A sees B walk to the door from that tile |
| 3 | A cleared position followed by a check-out never jumps to the seat and then walks out from it | `position-hold.test.ts › a cleared entry of a present member is held until a presence answer requested after the clear`; `position-hold.test.ts › a held entry is dropped when the member leaves presence`; `position-hold.test.ts › a held entry is released (seat) when the fresh answer still shows the member`; `position-hold.test.ts › equal inputs give the same result (idempotent)`; plus AC2 tests for the walk-out once released; manual as AC2 with the stream live (both orders occur) |

## Ming verification after merge
None (all criteria are checkable in a local run with two tabs and two browsers; the manual steps above are for the reviewer).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/realtime/own-entry.ts` (new) | `ownPosition(positions, members, ownSeatId): RemoteTarget \| null \| undefined` (undefined: own member not in `members`, no decision; null: no entry = cleared) and `ownForeign({entry, ack, stable}): PositionWrite \| null` | AC1: pure adoption decision (R-a), unit-testable, lib layer | No |
| `src/lib/realtime/own-entry.test.ts` (new) | Tests below | R5 | No |
| `src/lib/realtime/position-hold.ts` (new) | `holdCleared(prev, input) → { state, positions, requested }`: pure reducer that keeps the last entry of a member whose entry disappeared while still in `members`, until a presence answer with seq `>= until` | AC3 for both own and remote characters | No |
| `src/lib/realtime/position-hold.test.ts` (new) | Tests below | R5 | No |
| `src/lib/sprites/move.ts` (`:369-378`) | Replace `splitOwn` with `splitIntents(intents, ownSeed, remoteSeats)` → `{ own, remote, others }` (keep `splitOwn` as a thin wrapper only if another caller exists; grep shows only `useWalks.ts:16,63`) | AC2 routing (scope item 2) | No |
| `src/lib/sprites/move.test.ts` | Update `splitOwn` tests to `splitIntents` | R5 | No |
| `src/lib/sprites/remote.ts` (`:37-85`, new fn after it) | New `presenceRemote(motions, intents, c & {busy})` using `presenceMove`; `reconcile` carries over prev motions with a running presence walk (`walk.mode === "out"`, or `walk !== null && rest.kind === "seat"`) that the target loop did not set | AC2 | No |
| `src/lib/sprites/remote.test.ts` | Tests below | R5 | No |
| `src/ui/roomlayout/remoteMove.ts` (`:51-95`) | Store method `presence(intents, ctx)` calling `presenceRemote` | AC2 | No |
| `src/ui/roomlayout/remoteMove.test.ts` | Store-level out-walk test | R5 | No |
| `src/ui/roomlayout/useWalks.ts` (`:16`, `:30-35`, `:58-70`) | Use `splitIntents` with `remote.get()` keys; send `remote` intents to `remote.presence(...)`; widen the `remote` input type | AC2 | No |
| `src/ui/roomlayout/ownMove.ts` (`:61-228`) | `adoptRemote(w: PositionWrite)` + one held adoption applied in `settle`/`release`; cleared by `intent`, `presence`, room change | AC1 | No |
| `src/ui/roomlayout/ownMove.test.ts` | Tests below | R5 | No |
| `src/ui/checkin/usePositions.ts` (`:37-192`) | Track `writeSeq`, `ack` (last ok write, open reset included); deliver `{ snapshot, stable, ack }`; mark unstable on every send; expose `own: { stable, ack }` | AC1 echo guard | No |
| `src/ui/checkin/usePositions.test.ts` | Tests below | R5 | No |
| `src/ui/checkin/useRoomPresence.ts` (`:12-47`) | Expose `answered` (id of the last completed request, ok or failed, not stale) and `nextSeq()` (`counter.current + 1`) | AC3 release signal (fresh answer barrier, architect finding 6) | No |
| `src/ui/checkin/CheckinPage.tsx` (`:243-301`) | Apply `holdCleared` to the snapshot positions; feed held positions to `positionsBySeat` and `ownPosition`; compute `ownForeign`; pass `move.ownRemote`; `poll.refreshNow()` when a hold starts | Wiring AC1 and AC3 | No |
| `src/ui/roomlayout/RoomMap.tsx` (`:80-91`, after `:224`) | `MoveInputProps.ownRemote?: PositionWrite \| null`; a layout effect after `useOwnSync` that calls `own.store.adoptRemote(w)` keyed by the write's value | AC1 wiring | No |

No High path is touched (checked against `.claude/loop.config.md` → High paths).

## Data model / migration
None.

## API contract
None (reads `GET /api/rooms/[id]/positions` and `POST /api/rooms/[id]/position` as they are).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `own-entry.test.ts › ownPosition finds the own entry by the member at the own seat` | AC1 |
| `own-entry.test.ts › ownPosition returns null when the own member has no entry and undefined when the member is not in presence` | AC1, cleared vs unknown |
| `own-entry.test.ts › ownForeign returns the server entry when it differs from the last ack on a stable read` | AC1a |
| `own-entry.test.ts › ownForeign ignores an entry equal to the last ack` (move and reset) | AC1b |
| `own-entry.test.ts › ownForeign returns null when the read is not stable or there is no ack yet` | AC1b |
| `own-entry.test.ts › ownForeign maps a missing entry to reset` | AC1, OQ-126 reload |
| `position-hold.test.ts › a cleared entry of a present member is held until a presence answer requested after the clear` | AC3 |
| `position-hold.test.ts › an answer to a request started before the clear does not release the hold` | AC3, stale answer |
| `position-hold.test.ts › a held entry is dropped when the member leaves presence` | AC3 → AC2 hand-off |
| `position-hold.test.ts › a held entry is released (seat) when the fresh answer still shows the member` | spec "cleared → seat" |
| `position-hold.test.ts › a new entry for a held member replaces the hold` | AC3 |
| `position-hold.test.ts › requested is true only on the step that starts a hold` | refresh trigger |
| `position-hold.test.ts › equal inputs give the same result (idempotent)` | StrictMode double render |
| `position-hold.test.ts › a null snapshot or other room clears every hold` | room change |
| `move.test.ts › splitIntents routes out and move intents of seats with a remote motion to remote` | AC2 |
| `move.test.ts › splitIntents keeps in intents and seats without a remote motion in others, own by seed first` | AC2, no double walk |
| `remote.test.ts › presenceRemote walks an away member out from the standing tile` (first path tile = standing tile, mode out) | AC2 |
| `remote.test.ts › presenceRemote moves a standing member to the new seat from the tile, keyed by the new seat` | AC2 (move) |
| `remote.test.ts › presenceRemote with reduced motion or no walker slot removes the out motion` | budget, reduced |
| `remote.test.ts › reconcile carries a running out-walk of a member who left presence` | AC2 |
| `remote.test.ts › settleRemote removes a finished out-walk` | AC2 end |
| `remote.test.ts › reconcile still drops a present member with no target (jump to seat)` | regression of spec rule |
| `remoteMove.test.ts › presence out of a standing member keeps walking across a following sync` | AC2 store order |
| `ownMove.test.ts › adoptRemote walks to an adopted tile without calling onDestination` | AC1a, no ping-pong |
| `ownMove.test.ts › adoptRemote of a reset jumps to the seat without a walk or a write` | AC1, spec |
| `ownMove.test.ts › adoptRemote of the current destination is a no-op` | AC1b |
| `ownMove.test.ts › adoptRemote during a walk is held and applied at settle, without a write` (assert `onDestination` never called, also at settle) | AC1c |
| `ownMove.test.ts › a local intent drops a held adoption` | AC1c |
| `ownMove.test.ts › adoptRemote does not announce` (`said` stays null after the adopted walk settles) | default for open question 1 |
| `ownMove.test.ts › adoptRemote is ignored while the motion seat differs from the own seat` | seat-change race |
| `usePositions.test.ts › ack is the last ok write, including the open reset` | AC1 |
| `usePositions.test.ts › a read that overlaps a write is delivered unstable` | AC1b stale read |
| `usePositions.test.ts › a write sent after a stable read marks the snapshot unstable` | AC1b |
| `usePositions.test.ts › a refused write keeps the previous ack` | GAME-033 `spot_taken` path not regressed |

## Approach
1. **Positions sync (`usePositions.ts`).** In `Room` add `writeSeq` (incremented in `pump` when `d.send !== null`) and `ack: PositionWrite | null` (set to the sent write when `writeDone` is ok; the open reset counts). In `refresh`, record `seq = c.writeSeq` before each `api.read`; on delivery `stable = seq === c.writeSeq && c.queue.inFlight === null && c.queue.queued === null && c.queue.holdUntil === null && !c.gate`. Change `onSnapshot` to `(s, meta: { stable; ack } | null)`; add `onUnstable()` called on every send. `usePositions` keeps `{ snapshot, stable, ack }` in one state; `onUnstable` sets `stable: false`. Return `own: { stable, ack }` next to `snapshot`. Filtering stays inside `createPositionsSync` (frontend consult open question 4).
2. **Pure decision (`own-entry.ts`).** `ownPosition` finds the member whose `seatId === ownSeatId` in `members`, then their entry. `ownForeign`: null when `!stable`, `ack === null` or `entry === undefined`; maps `null` → `{kind:"reset"}`, a target → `{kind:"move", x, y, sit}`; null when equal to `ack`; else the write.
3. **Hold (`position-hold.ts`).** State: `{ roomId, shown: RoomPositionDto[], held: Map<memberId, { entry, until }> }`. Step input: `{ roomId, positions (snapshot or null), memberIds (Set), answered, nextSeq }`. For a member in `prev.shown` absent from `positions` and still in `memberIds`: hold with `until = nextSeq` (an already held member keeps its `until`). Drop a hold when the member leaves `memberIds`, a new entry arrives, or `answered >= until`. `requested` is true only when a new hold started. A null snapshot or other room returns an empty state. No timers (the release is the fresh presence answer; a failed load counts as an answer, so a hold cannot outlive one presence request).
4. **Room presence (`useRoomPresence.ts`).** Add `const [answered, setAnswered] = useState(0)`; in `load` after the stale check, `setAnswered(id)` (ok or not). Return `answered` and `nextSeq: () => counter.current + 1`. `poll.refreshNow()` during a load sets `dirty` and the re-run gets id `counter + 1`, so `until = nextSeq()` is a true barrier.
5. **CheckinPage.** In a `useMemo` keyed on `[positions.snapshot, memberKey, roomPresence.answered, roomId]`, run `holdCleared(heldRef.current, …)` and store the result in `heldRef` (idempotent for equal inputs). Use `held.positions` instead of `positions.snapshot.positions` in `positionsBySeat` (`:258-261`). `useEffect` on a hold counter: `void poll.refreshNow()` when `requested`. Compute `ownRemote = steer && my ? ownForeign({ entry: ownPosition(held.positions, members, my.seatId), ...positions.own }) : null` and pass it in `move` (`:291-298`). A non-steering tab draws no own character, so it never adopts (architect open question 3: yes).
6. **ownMove.adoptRemote.** Ignore when `!motion`, `!s?.ownSeatId` or `motion.seatId !== s.ownSeatId`. If `motion.walk || motion.held`: `queuedRemote = w` (latest wins), return. Key equal to `destKey(motion)`: return. `reset` → `set(atSeat(motion.seatId, motion.who))` (jump, spec "without a walk for others"); `move` → `moveTo(motion, sit ? {kind:"sit", spot} : {kind:"goto", tile}, ctx)`, `set` only if ok. Never call `write()`; `said = null`, `announce = false`. `settle()`: after its own `write`, if `next && !next.walk && next.held === null && queuedRemote`, apply it (clear first). `release()`: apply when no walk. `intent()`, `presence()` and a room change clear `queuedRemote`.
7. **RoomMap.** Add `ownRemote` to `MoveInputProps`; after `useOwnSync` (`:214-224`): `useLayoutEffect(() => { if (w) own.store.adoptRemote(w); }, [own.store, wKey])` with `wKey = JSON.stringify(w)`.
8. **Remote walk-out.** `splitIntents`: own by seed first; then `out` with `remoteSeats.has(seat)` or `move` with `remoteSeats.has(from)` → `remote`; else `others`. `presenceRemote`: for each intent, `m = motions.get(key)`; `noSlot` = running remote walks + `busy` ≥ `MAX_WALKERS`; `next = presenceMove(m, intent, { ...c, reduced: c.reduced || noSlot })`; delete `key`, set `next` under `out ? seat : to` when non-null. `reconcile`: after the target loop, carry over prev motions not yet in `out` whose walk is a presence walk (as in the Files table). `settleRemote`/`skipRemote` already end them (`settle` returns null for out). In `useWalks` (`:63-67`), pass `remote.get()` keys; call `remote.presence(remoteIntents, { grid, reduced, transition, busy: state.walks.length })` before `startWalks`. The `useWalks` layout effect stays declared before `useRemoteSync` so the standing motion is still in the store when the intent arrives (`RoomMap.tsx:192-234`, unchanged order).
9. Run `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test`.

Rules: R1 — new code is in `src/lib/**` (pure, no React) and `src/ui/**`; no server import. R4 — `layoutVersion` stays out. R5 — tests above. R7/R6/R2/R3 not affected (no route, no schema, no env). D36 — no new UI copy (adoptions do not announce).

## Specialist input used
- Frontend 1 / Architect R-a, R-c: `ownPosition` by the member at the own seat, pure decision in lib — adopted (in `own-entry.ts`).
- Frontend 2 / Architect R-a: `writeSeq` per read, `ack`, idle queue incl. `holdUntil` — adopted inside `createPositionsSync`; "mark unstable on send" added so a later presence-driven recompute cannot use an old stable flag.
- Architect R-b / Frontend 1: `adoptRemote` never calls `onDestination`, held adoption applied at settle after settle's own write, local intent drops it — adopted. Reset jumps to the seat (spec `:1586` "without a walk for others" plus OQ-126 "like any viewer") rather than `moveTo {kind:"seat"}`, which would walk.
- Architect R-d / Frontend 3: three-way split + `presenceMove` for remote + carry over running out-walks in `reconcile` — adopted.
- Architect R-e / Frontend 4: hold until a fresh presence answer — adopted, but as a pure reducer on the positions list in CheckinPage (one place for own and remote, finding 7) instead of a `pendingClear` in the remote store; barrier = request id from `useRoomPresence`, not `refreshNow()`'s promise (architect finding 6). No time cap: a failed load also releases, so the hold lasts at most one presence request.
- Architect R-f / Frontend 5: `layoutVersion` → follow-up — adopted.
- Architect open question 1 (announce adopted moves): no — adopted.

## Assumptions
- **Builds on GAME-034** (planned in parallel, built first; its `plan.md` did not exist when this plan was written). GAME-035 relies on GAME-034 leaving these unchanged in contract: `remoteHiddenSeats` / `ownHiddenSeat` semantics (every remote motion key hides its seat), the `useWalks` → `useOwnSync` → `useRemoteSync` declaration order in `RoomMap.tsx`, and `presenceMove` / `reconcile` signatures. GAME-034 is expected to split "hidden" into `away` vs `vacant` in `walk.ts` (`drawPresence`), `placement.ts`, `RoomMap.tsx`, `SeatOverlay.tsx`, `WalkLayer.tsx`.
- **Overlapping files with GAME-034:** `src/ui/roomlayout/RoomMap.tsx` (GAME-035 adds one prop and one layout effect near `:214-234`; GAME-034 edits the hidden set near `:268-280` and the follow tag), likely `src/lib/sprites/remote.ts` (GAME-034 may change `remoteHiddenSeats` at `:123-126`; GAME-035 edits `reconcile` and adds `presenceRemote`), possibly `src/lib/sprites/walk.ts` (GAME-035 does not edit it, only imports `MAX_WALKERS`/`Intent`) and `WalkLayer.tsx` (not edited here). Expect a rebase on `RoomMap.tsx` and `remote.ts`; line numbers in this plan are pre-GAME-034.
- **GAME-034 interaction to check after rebase:** a remote out-walk now lives in the remote store, so its seat is in `remoteHiddenSeats` during the walk-out. The member is no longer present, so GAME-034's `vacant` (present members only) must not apply, and its follow tag must not draw for a motion whose member left presence. If GAME-034 keys `vacant`/follow tag only on remote motion keys, the implementer adds a `present` check in that one spot and records it in impl-log.
- A hold delays the "cleared → seat" jump by one presence request (a reload in another tab, the 60 s stream timeout, a layout save); this is accepted to meet AC3.
- An adopted move counts against `MAX_WALKERS` only through the own store as today (own walks are not budgeted); unchanged.
- Hotspots: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` on `work/backlog.md`; only GAME-034 (above).
- Size: about 300-350 product lines plus tests; near the one-cycle guide, so the optional `layoutVersion` item is left out.

## Blocking questions
None. Non-blocking defaults taken (Ming may override in the batch round):
1. Adopted moves from another tab do not announce in the live region (default: no, like presence walks).
2. A held cleared position is released by the next presence answer requested after the clear, with no time cap (default); alternative: an extra 3 s timer in CheckinPage.
3. A tab that cannot steer (shown room is not the check-in room) ignores the own entry (default: yes; it draws no own character).
4. Another tab's reset makes this tab's character jump to the seat, not walk (default: jump, per spec `:1586`).

## Split proposal
None. Follow-up to record: "Compare `layoutVersion` from the positions read with the client layout and reload the layout when the server is newer" (ticket scope item 4, optional).
