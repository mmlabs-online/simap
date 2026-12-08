# Implementation log — GAME-033

## Attempt 1 — 2026-12-07

### Adaptations to the merged GAME-030/031/032 (plan was written before them)
- Store has no `holderOf`/`peekSitHolder`: the service uses `store.list(org, room)` directly (no new store API; derived occupancy, as planned). `src/server/realtime/positions.ts` is therefore untouched.
- Entries are keyed by `gridKey` (layout version + seat/map-item stamp), not only `layoutVersion`; stale-entry revalidation in the sit block compares `gridKey` and uses `e.presence.seatId` as own seat.
- `listRoomPositions` already revalidates kind-aware (`(t.kind === "sit") === e.sit`), so the planned GAME-030 gap fix was not needed; only the fingerprint query was extracted into `activeInRoom` (shared by the read and the sit peek).
- The sit block revalidates every version-stale entry of the room (not only the destination tile) before deciding.
- `usePositions`/`createPositionsSync` already pass `(code, write)` to `onRefused` and re-read after any refusal (`writeDone` -> `refused`), so `positions.refresh()` is not called again in the page, and `usePositions.ts` is untouched. Its existing test already covers a `spot_taken` refusal reported once.
- The route maps `r.status/r.code` generically: no route change, only a `spot_taken` row in its test.
- `src/lib/realtime/sit-spots.ts` (pure) is new in `lib/realtime` (a different file `src/lib/sprites/sit-spots.ts` already exists for sit-spot geometry); it also holds `takenSitKeys`.
- `takenSitSpots` in the page is derived from `remote` (seat -> target, the viewer's own seat already excluded) instead of the raw snapshot.

### Files touched
| File | Required because |
|---|---|
| src/lib/api/error.ts | `spot_taken` code |
| src/ui/copy/api.ts | message for `spot_taken` (auth.test covers every code) |
| src/ui/copy/movement.ts | "Seat taken" cue text (D36) |
| src/lib/realtime/sit-spots.ts (+ .test.ts) | pure `decideSit`, `sitKey`, `takenSitKeys` |
| src/server/positions/positions.ts | holder peek, stale-entry revalidation, `decideSit`, 409 `spot_taken`; `activeInRoom` helper |
| src/server/positions/positions.unit.test.ts, positions.db.test.ts | new cases |
| src/app/api/rooms/[id]/position/route.test.ts | `spot_taken` passes through |
| src/lib/sprites/sit-fallback.ts (+ .test.ts) | pure `fallbackTile` |
| src/lib/sprites/move-input.ts | `MoveHandle.spotTaken` |
| src/ui/roomlayout/RoomMap.tsx | fills `spotTaken`: fallback goto or seat intent, labelled cue; `cue` state gains `label` |
| src/ui/roomlayout/MoveCue.tsx (+ MoveCue.test.tsx) | optional `label` |
| src/ui/checkin/CheckinPage.tsx | `takenSitSpots` from others' positions; `onRefused` -> `spotTaken` |

### Tests added / changed
- sit-spots.test.ts: free, held by other, held by caller, stale holder listed, standing never blocks, independent spots, `takenSitKeys`.
- positions.unit.test.ts "sit spot occupancy": Promise.all race (one ok, one 409), loser unchanged and no signal, re-sit own spot, no extra read on a free spot, holder moved/reset frees, stale fingerprint frees and clears, 60 s and work date, org/room isolation, version bump keeps a valid sitter, item moved away clears the sitter, floor tile dropped, no console.
- positions.db.test.ts: simultaneous POST, check-out and move-seat free the spot, other org unaffected, layout save removing the sofa. NOT RUN locally: no Postgres reachable (`pg_isready` no response, no DATABASE_URL); they run in CI (`pnpm test:db`).
- sit-fallback.test.ts, route.test.ts (`spot_taken`), MoveCue.test.tsx.
- Not added: a RoomMap component test for `spotTaken` (RoomMap needs canvas/atlas); logic is pure `fallbackTile` (tested) plus two intent calls. Manual two-browser test remains for Ming.

### Checks (actual output summary)
- typecheck: pass (tsc, no errors)
- check:layers: 1659 files, no violations
- format:check: all matched files use the correct format
- test: 658 files passed, 1 skipped; 6810 tests passed, 7 skipped
- build: pass

### Out-of-plan files
None. (Plan-listed `src/server/realtime/positions.ts` and `usePositions.ts` needed no change.)

### Follow-ups (noticed, not done)
- None beyond the plan's Questions.

### Scope self-check
- Could the diff be smaller? No; each file is required.
