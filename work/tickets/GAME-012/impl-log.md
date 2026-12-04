# Implementation log — GAME-012

## Attempt 1 — 2026-12-04

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/ease.ts` (new) | Pure easing math (R1: lib, no DOM) |
| `src/lib/sprites/ease.test.ts` (new) | R5 tests for the math |
| `src/ui/roomlayout/useCameraEase.ts` (new) | `createCameraEase` factory (fakeable) + one `useCameraEase` hook |
| `src/ui/roomlayout/useCameraEase.test.ts` (new) | R5 tests with fake frame, stage, raf, clock |
| `src/ui/roomlayout/RoomMap.tsx` | One hook call after `useWheelZoom` (+7 lines) |

Deviation from plan step 2 (the plan allowed it): one hook instead of two. It is called after `useWheelZoom`, so
that layout effect has set the wheel anchor before the ease reads the scroll. The pointerdown snap is a `window`
capture listener (runs before `useDragPan`'s element capture listener), so call order against `useDragPan` does not
matter and `useDragPan.ts`/`useWheelZoom.ts`/`zoom.ts`/`pan.ts` have no diff. For a retarget mid-ease the origin uses
ratio = to / (from x in-flight scale), an approximation of the visual state.

### Tests added / changed
- `ease.test.ts`: easeOutCubic, easeProgress, zoomEaseStart, zoom ease end state, easeOrigin (anchor, unanchored,
  fixed point), panTarget, pan ease end state, keyPanDelta (incl. Home/End clamp).
- `useCameraEase.test.ts` (factory level): zoom starts a transform ease and reaches scale 1; settles and clears the
  stage styles; new zoom mid-ease retargets from the visual zoom; arrow key eases to target; modified/other keys and
  no-op keys not intercepted; pan input mid-ease extends the target; wheel notches accumulate; fine deltas and
  Ctrl/Meta/Alt wheels not intercepted; snap (pointerdown) lands on target and clears the transform; snap/unmount
  cancels the frame, no later write.
- Not covered by a unit test (no DOM test environment for hooks in this repo): the hook's `resetKey` skip and the
  reduced-motion switch-off (`on = enabled && !reduced`: no listeners, no ease). Covered by reading only.

### Checks (actual output summary)
- typecheck: exit 0 (next typegen + tsc)
- format:check: "All matched files use the correct format."
- check:layers: "check-layers: 1346 files, no violations"
- test: "Test Files 534 passed | 1 skipped (535); Tests 5352 passed | 7 skipped (5359)"
- build: exit 0

### Smoke run (Playwright, system Chrome, `pnpm dev`, `/dev/roommap`; no auth or DB needed)
Clicked the stepper `+` 25 times then `-` once; focused the map region and pressed ArrowRight, ArrowDown x2,
PageDown. Mid-ease the stage had `transform: scale(0.995097)` (ease in flight); after settling the transform was
empty. Final: zoom label x3.4, scrollLeft 40, scrollTop 501 (max 440 / 501), all integers. No console or page
errors. Reduced-motion and wheel not exercised in the browser. Dev server stopped afterwards.

### Out-of-plan files
None

### Follow-ups (noticed, not done)
- Mid-ease retarget origin is approximate; check the feel on a real pinch/wheel (Ming verification).
- Plan assumption 6 (scrollbar flicker on zoom-out) not observed in the smoke run (only zoom-in tested).

### Scope self-check
- Could the diff be smaller? No (new math, factory, tests, one hook call).
- Diff size: about +640 / -0 lines including tests (RoomMap +7).
