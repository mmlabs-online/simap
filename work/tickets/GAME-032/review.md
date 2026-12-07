## Attempt 1 — 2026-12-07
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1758 files)
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1654 files, no violations"
- `pnpm test` — exit 0; "Test Files 655 passed | 1 skipped (656)", "Tests 6782 passed | 7 skipped (6789)" (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — CI-only; no DB code changed.

### Acceptance criteria
- [x] AC1 A's walk appears on B's map, same tile and pose — evidence: `ownMove.test.ts` › "a walk start writes once: a free tile, a sit spot, then back to the seat as a reset"; `position-queue.test.ts` › "first write sends; … a newer one replaces it …"; `useRoomEvents.test.ts` › "calls only the handler of the signal's kind"; `usePositions.test.ts` › "three refresh() calls during one GET give exactly one more GET"; `remote.test.ts` › "a new stand target walks from the seat spot along findPath …", "sit: true ends in the sit spot's pose …", "a new target mid-walk re-routes from the tile being entered". Wiring by code read: `CheckinPage.tsx:285` (`onDestination: positions.write`), `:195` (signal → `positions.refresh`). End to end is Ming verification.
- [x] AC2 Cleared position puts the character back at its seat — evidence: `remote.test.ts` › "a cleared target removes the motion (no walk back)", "a seat not present, a missing who, or a changed avatar seed is dropped", "revalidateRemote sends an invalid rest back to the seat"; `remoteMove.test.ts` › "presence without the seat drops its motion in the same sync". Note: the reload case of the clearing rule is undermined for the writer by Issue 1.
- [x] AC3 After a reconnect every viewer shows server positions — evidence: `CheckinPage.tsx:156-160` (`onReady` calls `refetch.current.positions()`); `usePositions.test.ts` › "stream down and visible: GET every 30 s; live: none; hidden: none", "an answer for the previous room is dropped …".
- [x] AC4 Not checked in: sees characters, no move controls — evidence: `usePositions.test.ts` › "not steering: GET only, never POST"; `ownMove.test.ts` › "without ownSeatId the intent is refused and nothing is written …"; `CheckinPage.tsx:278-290` (`positions` passed to every viewer, `move` only when `steer && my`); `RoomMap.test.tsx:254-280` (renders with `positions` and no `move`; weak, see Nits).
- [x] AC5 Reduced motion: others jump — evidence: `remote.test.ts` › "reduced: rest at the target, walk null"; `remoteMove.test.ts` › "reduced turning on skips running walks; a grid change revalidates".
- [x] AC6 Checks green — see above.

### Issues
#### Issue 1 — 🔴 blocker — correctness (spec PRE-09 reload rule, `docs/spec-v1.md:1586-1589`)
- **Where**: `src/ui/checkin/usePositions.ts:165-167` (`useEffect(() => { sync.open(roomId, latest.current.steer); }, [sync, roomId])`)
- **Expected**: when the member's page shows the room of their active check-in (page load, room switch), the own position is reset once (`{reset:true}`) before the first read, so a reload clears a stale position on the server (spec: cleared "when they reload the page or open the room in a new page load"; plan Q6 default "reset on every room open of the check-in room").
- **Actual**: the reset decision uses `steer` only at the render where `roomId` changes. `steer` depends on `myPresence` (`CheckinPage.tsx:243-244`), while `roomId` does not wait for `myPresence` when the URL has `?room=CODE` (`shownRoom` returns the requested room without `first`, `src/lib/checkin-room.ts:32-34`), and the page itself writes `?room=` on room switches (`CheckinPage.tsx:335`, `:177`). If the rooms + seats reads resolve before `GET` my presence, `open(roomId, false)` runs, no reset is sent, and when `steer` turns true later nothing resets. The server keeps the old tile while the own map starts at the seat; every other viewer sees the member standing at the stale tile until the member moves.
- **Fix instruction**: make the reset follow `steer` for the open room: e.g. add `sync.steer(on: boolean)` (or pass `steer` into the effect deps and have `open` keep the room when only `steer` changed) so that when `steer` goes false → true while a room is open and no reset has been sent for it, the controller queues `{kind:"reset"}`, sets the read gate and pumps (same path as `open(id, true)`); do not re-open (keep the snapshot). Add a `usePositions.test.ts` case: "open not steering, then steering turns on: one POST reset, then one GET; turning on again for the same room sends no second reset".

#### Issue 2 — 🔴 blocker — R5 (new logic without a test; planned test missing)
- **Where**: `src/lib/sprites/remote.ts:68-77` (the `unreachable` branch of `reconcile`: snap the rest to the target tile with `walkTarget`'s dir) vs `plan.md:99` ("a target unreachable on the client grid snaps to the tile (no walk)").
- **Expected**: a `remote.test.ts` case that drives `moveTo` to `outcome.reason === "unreachable"` (a free tile, and a sit spot, walled off from the seat on the client grid) and asserts the motion has `walk: null` and `rest` `{kind: "stand"|"sit", tile, dir}` at the target; plus a case where the unreachable target is of the wrong kind (`sit: true` on a free tile) and is dropped.
- **Actual**: only the `invalid` path is tested (`remote.test.ts` › "an invalid target (blocked, another seat, out of bounds) goes back to the seat"); `grep unreachable src/lib/sprites/remote.test.ts` finds nothing, and the impl-log does not record the omission.
- **Fix instruction**: add the test(s) above to `src/lib/sprites/remote.test.ts` (build a small grid with a fixture wall enclosing the target tile/sit spot).

### Deviations judged
- `createPositionsSync` factory tested instead of `renderHook`: **accepted**. There is no DOM test library; the hook (`usePositions.ts:147-177`) is a thin wrapper. Issue 1 sits in that wrapper, so the fix should move the steer handling into the factory where it can be tested.
- `CheckinPage.tsx` wiring without an automated test: **accepted on code read**. `onPositions`/`onReady` → `positions.refresh` (`:155-160`, `:195`), refresh on member change (`:219-222`), `positions: remote` for every viewer (`:278`), `onDestination: positions.write` only in `move` (`:285`).
- Out-of-plan `src/app/dev/roommap-busy/BusyRoomDemo.tsx` (+2 lines: `remote={[]}`, `onRemoteSettle`): **accepted**. Required by the new required `WalkLayer` props; dev-only page; logged under Out-of-plan files.
- `writeDone` reports refusals, `destKey` instead of a stored last key, `usePositions(api, …)` signature: accepted, behaviour matches the plan.
- Scope: every other changed file is in the plan's list. `work/backlog.md`, `work/batches/2026-12-07-3.md`, `work/tickets/GAME-031/ticket.md` come from the orchestrator commit `52f389a` (bookkeeping). No High path changed.

### Rules (CLAUDE.md)
- R1: no violations (`pnpm check:layers` clean; `src/lib/sprites/remote.ts` and `src/lib/realtime/position-queue.ts` are pure, UI imports only `@/lib/*`).
- R3, R6, R7: not touched (client only). The no-blind-retry and single `apiFetch` re-send note is at `positions-api.ts:47-51`.
- R5: violated, see Issue 2.

### Blockers from review agents
None.

### Nits (do not block)
- `RoomMap.test.tsx:254-280` only asserts `<canvas` and no alert; with static markup it cannot show that the walk layer mounts or that the stage has no click handler. Acceptable given no DOM test library; the plan's wording overstates it.
- `positions-api.ts:30-43`: `positionsOf` does not check `workDate`/`layoutVersion`; fine since they are unused.

### Follow-ups (out of scope)
- A member who checks in and moves at once can be drawn twice on other viewers (the presence walk-in walker of the seat plus the remote motion), because `reconcile` only checks `present`, not a running walk-in of that seat. Fold into GAME-035 (it already generalises the presence/remote split).

## Attempt 2 — 2026-12-07
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1758 files)
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1654 files, no violations"
- `pnpm test` — exit 0; "Test Files 655 passed | 1 skipped (656)", "Tests 6784 passed | 7 skipped (6791)" (matches impl-log attempt 2)
- `pnpm build` — exit 0
- `pnpm test:db` — CI-only; no DB code changed.

### Attempt 1 blockers
- Issue 1 (reset when steer turns on after open): **fixed**. `src/ui/checkin/usePositions.ts:119-127` adds `steer(on)`: with an open room, `on` true and no reset yet (`Room.reset`, `:22-23`, set from `open` at `:108`), it queues `{kind:"reset"}`, sets the read gate and pumps, without re-opening (snapshot kept). The hook calls it from an effect on `[sync, roomId, o.steer]` (`:180-182`), declared after the `open` effect (`:177-179`), so on a room change with `steer` already true `open` resets and `steer` is a no-op (no double reset); with `steer` false nothing is sent. A read in flight when steering turns on can still deliver a pre-reset snapshot, but the gate clears after the reset settles and `refresh` re-reads (`:89-92`, `:50-52`), so the view converges. Test: `usePositions.test.ts:65` › "open not steering, then steering turns on: one POST reset, then one GET; again: no second reset" (also checks a later `open(…, true)` resets again).
- Issue 2 (unreachable-target tests): **fixed**. `src/lib/sprites/remote.test.ts:159` › "an unreachable target snaps to the tile (no walk) when its kind matches, else is dropped" walls off a free tile and the sofa sit spot on a cloned grid (non-reduced ctx, so `walk: null` with `rest` at the target can only come from the `unreachable` branch at `remote.ts:68-77`), asserts `rest` `{kind:"stand", tile}` and `{kind:"sit", tile, dir: sofa.dir}`, and that the wrong-kind target is dropped in both cases.

### Regressions
- None found. The attempt-2 commit `3c52166` touches only `usePositions.ts`, `usePositions.test.ts`, `remote.test.ts` and the impl-log; all attempt-1 evidence for AC1-AC6 still holds and all checks are green. Caller unchanged: `CheckinPage.tsx:247`.

### Acceptance criteria
- [x] AC1-AC5 — evidence as in Attempt 1; AC2's reload case for the writer is now covered by the Issue 1 fix.
- [x] AC6 Checks green — see above.
- Ming verification after merge: end-to-end two-browser check (A walks, B sees it; reload clears; reconnect resyncs), as listed in the plan.

### Scope / rules
- No new out-of-plan files. No High path changed. R1 clean, R5 satisfied (both new behaviours tested). R3, R6, R7 not touched.

### Nits (do not block)
- Carried from Attempt 1 (`RoomMap.test.tsx:254-280` weak; `positionsOf` unchecked fields).
- `steer(false)` after a check-out leaves `Room.reset` true, so a re-check-in in the same room without reopening sends no reset. Matches the attempt-1 fix instruction and the test; check-out clears the position server-side.

### Follow-ups (out of scope)
- Unchanged from Attempt 1 (double draw of a fresh walk-in plus remote motion → GAME-035).
