# Implementation log — GAME-035

## Attempt 1 — 2026-12-08

### Files touched
| File | Required because |
|---|---|
| `src/lib/realtime/own-entry.ts` (+test) | AC1 pure adoption decision (`ownPosition`, `ownForeign`) |
| `src/lib/realtime/position-hold.ts` (+test) | AC3 hold of a cleared entry until a fresh presence answer (`holdCleared`, `holdKey`) |
| `src/lib/sprites/move.ts` (+test) | AC2 `splitOwn` replaced by `splitIntents` (own / remote / others) |
| `src/lib/sprites/remote.ts` (+test) | AC2 `presenceRemote`; `reconcile` carries running presence walks |
| `src/ui/roomlayout/remoteMove.ts` (+test) | AC2 store `presence()` |
| `src/ui/roomlayout/useWalks.ts` | AC2 routes away-member intents to `remote.presence` |
| `src/ui/roomlayout/ownMove.ts` (+test) | AC1 `adoptRemote`, held adoption applied at settle/release |
| `src/ui/checkin/usePositions.ts` (+test) | AC1 `writeSeq`, `ack`, `stable`, `onUnstable`; hook returns `own: { stable, ack }` |
| `src/ui/checkin/useRoomPresence.ts` | AC3 `answered`, `nextSeq()` |
| `src/ui/checkin/CheckinPage.tsx` | wiring: hold, `ownRemote`, refresh on hold |
| `src/ui/roomlayout/RoomMap.tsx` | `MoveInputProps.ownRemote` and the adopt layout effect |

### Tests added / changed
- own-entry.test.ts: ownPosition (2), ownForeign (4)
- position-hold.test.ts: 8 tests of the plan
- move.test.ts: `splitOwn` test replaced by two `splitIntents` tests
- remote.test.ts: presenceRemote (3), reconcile carry, settleRemote out-walk, reconcile drops present member with no target
- remoteMove.test.ts: presence out keeps walking across a following sync
- ownMove.test.ts: 7 adoptRemote tests
- usePositions.test.ts: ack, overlap unstable, unstable on send, refused keeps ack

### Checks (actual output summary)
- typecheck + check:layers: exit 0, "check-layers: 1667 files, no violations"
- format:check: "All matched files use the correct format."
- test (full, after last change): Test Files 662 passed | 1 skipped (663); Tests 6859 passed | 7 skipped
- build: exit 0

### GAME-034 adaptation check
- A remote out-walk of a member who left presence: `seatLook` gives `away` for `walk.mode === "out"`; RoomMap's `vacant` set filters on `presence[seat] === "present"` and `onFollow` only draws followers in `vacant`. So no vacant look and no follow tag for a member who left presence; no extra `present` check was needed. No code change for this.
- `remoteHiddenSeats` is unused by RoomMap now; untouched.

### Adaptations
- The refresh on a new hold is keyed on `holdKey(state)` in CheckinPage (an effect), not on `requested`, so a StrictMode double `useMemo` cannot lose the trigger. `requested` stays in the reducer result (tested).
- `stable` also requires the queue to have been idle when the read started (a read started while a write was in flight and delivered after it settled would otherwise count as stable).
- Test fixes made while running: door entry is `grid.entries`, not (0,0).

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Optional ticket item 4: compare `layoutVersion` from the positions read with the client layout and reload the layout when the server is newer.
- An adopted move is ignored if it arrives while the motion seat differs from the own seat; it is not retried until the entry changes.

### Scope self-check
- Could the diff be smaller? No; every file is in the plan list.

## Attempt 3 (REWORK 2) — 2026-12-08
Fixes review Issue 1 (AC1): the comparison base is now the last own entry this tab knows about, including adoptions.
- `src/ui/checkin/usePositions.ts`: `createPositionsSync.adopt(w)` sets `ack = w` and calls the new `onAdopt` callback (hook state `ack` updated); `usePositions` returns `adopt`. Required because the base was only updated by own writes.
- `src/ui/checkin/CheckinPage.tsx`: an effect calls `positions.adopt(ownRemote)` once per delivered value (keyed by JSON). A later own ok write overwrites `ack` again.
- Tests: `usePositions.test.ts` "adopt sets the base: ..."; `own-entry.test.ts` sequence tests (reset -> X -> null gives reset; Y -> X -> Y gives the Y move).
- Manual two-tab check (A idle, B moves, B reloads, A goes back to the seat): not run here (no browser); covered by the sequence tests. Ming to confirm in two browsers.
- Out-of-plan files: none. Follow-ups: none new.
- Checks after last change: format:check ok; typecheck + check:layers ok (1667 files); test 662 files passed, 6862 tests passed | 7 skipped; build ok.
