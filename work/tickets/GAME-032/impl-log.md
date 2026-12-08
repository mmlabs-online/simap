## Attempt 1 — 2026-12-07

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/remote.ts` (+ `.test.ts`) | New pure reconciler: `positionsBySeat`, `reconcile`, settle/skip/revalidate, hidden seats |
| `src/lib/realtime/position-queue.ts` (+ `.test.ts`) | New pure latest-wins write queue with 429 hold |
| `src/ui/checkin/positions-api.ts` (+ `.test.ts`) | New client for GET positions / POST position |
| `src/ui/checkin/usePositions.ts` (+ `.test.ts`) | New: `createPositionsSync` (testable controller) and the `usePositions` hook |
| `src/ui/checkin/useRoomEvents.ts` (+ `.test.ts`) | `positions` signal kept and routed (`kindOf`, `dispatchSignal`, `onPositions`) |
| `src/ui/checkin/CheckinPage.tsx` | Wiring: positions read/refresh, `presenceView.positions`, `move.onDestination` |
| `src/ui/roomlayout/ownMove.ts` (+ test) | `onDestination` on a walk start (intent, held-key settle); `whoOf` exported |
| `src/ui/roomlayout/remoteMove.ts` (+ `.test.ts`) | New store/hooks for other members' motions |
| `src/ui/roomlayout/RoomMap.tsx` (+ test) | Prop wiring, hidden seats, WalkLayer mount |
| `src/ui/roomlayout/WalkLayer.tsx` | Remote walks painted per frame and settled |
| `src/ui/roomlayout/useWalks.ts` | Esc also skips remote walks |
| `src/lib/sprites/depth.ts` (+ test) | `layerPainters` takes `remote` motions |

### Tests added / changed
- 40 new tests: position-queue 4, positions-api 4, remote 12, remoteMove 4, usePositions 7, useRoomEvents 2, ownMove 5, depth 1, RoomMap 1.

### Checks (actual output summary)
- typecheck: exit 0 (next typegen + tsc); check:layers: 1654 files, no violations
- format:check: All matched files use the correct format
- test: Test Files 655 passed | 1 skipped; Tests 6782 passed | 7 skipped
- build: exit 0

### Out-of-plan files
- `src/app/dev/roommap-busy/BusyRoomDemo.tsx` — renders `WalkLayer`, which now requires `remote` and `onRemoteSettle`; passes `[]` and a no-op.

### Deviations from the plan
- The repo has no React testing library or DOM, so the hook logic lives in `createPositionsSync` (exported from `usePositions.ts`) and the tests drive it with fake timers instead of `renderHook`. `usePositions` takes the `PositionsApi` object, not `apiFetch`.
- `writeDone` returns `{state, refused, limited}` (refusal is reported there, not by `due`).
- `ownMove` derives the write from the rest key before/after (`destKey`), with no stored "last sent" key.
- The RoomMap AC4 test is a static-markup render with `positions` and no `move` (layout effects do not run there); the walk-layer mount for remote motions is covered at store level (`remoteMove.test.ts`).

### Follow-ups (noticed, not done)
- GAME-035: multi-tab own adoption and remote walk-out from the current position (as planned).

### Scope self-check
- Could the diff be smaller? No; reads, writes and drawing must land together.
- Diff size: about +262 / -25 in modified files plus new files.

## Attempt 2 — 2026-12-07 (REWORK)

### Files touched
- `src/ui/checkin/usePositions.ts` — review Issue 1: the controller gets `steer(on)`; when steering turns on for the open room and no reset was queued for it (`Room.reset`), it queues `{kind:"reset"}`, sets the read gate and pumps (same path as `open(id, true)`), keeping the snapshot. The hook calls it from an effect on `[sync, roomId, steer]`.
- `src/ui/checkin/usePositions.test.ts` — new case "open not steering, then steering turns on: one POST reset, then one GET; again: no second reset".
- `src/lib/sprites/remote.test.ts` — review Issue 2: new case for the `unreachable` branch (free tile and sit spot walled off on a cloned grid: snaps with `walk: null`, correct rest; wrong kind dropped).

### Tests added
- 2 (6784 passed now, was 6782).

### Checks
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, "check-layers: 1654 files, no violations"
- `pnpm test` — exit 0, "Test Files 655 passed | 1 skipped (656)", "Tests 6784 passed | 7 skipped (6791)"
- `pnpm build` — exit 0

### Out-of-plan files
- None new.

### Follow-ups
- None new.

### Scope self-check
- Only the two review blockers were fixed; no other changes.
