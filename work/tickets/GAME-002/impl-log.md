## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/character.ts` | `Anim` += `type`, `Pose.blink`, type/blink/legacy-stand candidate chains, `restPose`, `walkKeyFrame` (AC1, AC2, AC4) |
| `src/lib/sprites/idle.ts` | `typeFrame`, `blinkOn`, `idlePose`, `idlePainters(idle, now, manifest)`, `idleFrameKey`; bob removed (AC3, AC4) |
| `src/lib/sprites/placement.ts` | `IdleSeat` shape, rest pose per seat mode, every present seat idle, seated draw order (rank override + desk mask) |
| `src/lib/sprites/walk.ts` | 4-frame walk, `startPose`/`endPose`, `WalkFrame.pose`, `walkerOps(manifest, who, pose, ...)` (AC1) |
| `src/lib/sprites/walk-path.ts` | spots carry `pose` (sit/stand) for the walk end pose |
| `src/ui/roomlayout/paint.ts` | `paintWalkers` mask erased with `destination-out` (draw order on overlay) |
| `src/ui/roomlayout/WalkLayer.tsx` | new painters, 50 ms tick repaints only when `idleFrameKey` changed |
| `src/lib/sprites/character.test.ts`, `idle.test.ts`, `placement.test.ts`, `walk.test.ts`, `walk-path.test.ts`, `src/ui/roomlayout/paint.test.ts` | R5 tests |

### Tests added / changed
- character.test.ts: type frame 0 = sit; type frame 1 chain; blink head slot; sit e/w chain; stand chain; sit s/n aliases; walkKeyFrame; restPose
- idle.test.ts: typeFrame/blinkOn determinism, burst/pause timing, blink timing, 8-sub desync, idlePose per mode, idlePainters keys/mask, idleFrameKey tick count (bob tests replaced)
- placement.test.ts: idle option tests updated; new "seated draw order and rest poses (VIS-02)" (draw order, mask, e/w side frame, sit.e fixture, distinct seeds, per-shape poses, idle off)
- walk.test.ts: views -> poses; stand at start/end; frame cycle 0..3; 2-step committed keys; 4-frame fixture; no blink
- walk-path.test.ts: `pose` sit/stand on spots
- paint.test.ts: mask erase with destination-out, `walkerOps` pose signature

### Checks (actual output summary)
- typecheck: `pnpm typecheck && pnpm check:layers` exit 0; "check-layers: 1335 files, no violations"
- format:check: "All matched files use the correct format."
- test: Test Files 519 passed | 1 skipped (520); Tests 5157 passed | 7 skipped (5164)
- build: `pnpm build` exit 0
- Manual browser check: not run (no browser here); left to Ming per plan.

### Out-of-plan files
None. `public/sprites/*` untouched, `pnpm sprites:pack` not run.

### Follow-ups (noticed, not done)
- Walker 1 px step bob (A8) stays until 4-frame art (GAME-005/006).
- Seat shapes wiring into `RoomMap` is SIM-109 (A1); live check of desk-only/chair-only waits for it.
- Tests assert 357 ms per tile via `STEP_MS`; legacy 2-key walk now flips leg frame at a different phase (eighth of a tile) than before, same speed.

### Scope self-check
- Could the diff be smaller? No; every file is in the plan list.
- Diff size: about +829 / -170 lines (13 files, mostly tests) vs `origin/feature/change-game-ui`.
