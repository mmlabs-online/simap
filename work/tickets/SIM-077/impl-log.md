## Attempt 1 — 2026-11-30

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/pan.ts` | Pure pan math and click threshold (plan) |
| `src/lib/sprites/pan.test.ts` | Unit tests for it |
| `src/ui/roomlayout/useDragPan.ts` | Shared drag-pan controller (`createDragPan`), `useDragPan`, and the editor's Space tracker (`createSpaceTracker`, `useSpaceHeld`) |
| `src/ui/roomlayout/useDragPan.test.ts` | Tests of the controller and the Space tracker |
| `src/ui/roomlayout/RoomMap.tsx` | Use the hook, grab/grabbing cursor, `canStep` false while panning |
| `src/ui/roomlayout/EditorCanvas.tsx` | Space + left / middle-button pan, cursors, `canStep` false while panning |

### Tests added / changed
- Change from plan (Ming's instruction, stack rule D2: no DOM library): the jsdom component tests are replaced by tests of the
  pure helpers and the hook's handler logic with fake events (as SIM-076's `createWheelHandler`): `useDragPan.test.ts` (`.ts`, not `.tsx`).
- `pan.test.ts`: moves opposite to the pointer delta; clamps at 0 and max; threshold (3 px click, 4 px drag, diagonal).
- `useDragPan.test.ts`: mouse drag scrolls and clamps; touch and pen ignored; non-primary button / secondary pointer / configured button;
  short press keeps the click, long drag swallows it; cancel ends the pan; immediate (editor) owns the press; Space tracker (arm, keyup,
  blur, repeat, input/button targets, no page scroll on frame/body).
- `RoomMap.test.tsx` and `EditorCanvas` tests from the plan were not added: they need a DOM (RoomMap tests are SSR only). Their behaviours
  (click vs drag on a seat, Space/middle drag, no undo step, left drag unchanged) were checked in the browser instead (below).
- Browser check (Playwright Chromium, real maps from the SIM-076 harness with one seat added, fresh Tailwind CSS): room detail map at x3:
  drag moves scrollLeft/Top with the pointer (60,40 for a 60,40 drag), cursor `grab` idle and `grabbing` while dragging, drag to the far
  corner stops at 0,0; a 2 px press on the seat opens it (URL gets `seat=C302-01`); a drag starting on the seat pans (80,60 to 120,90) and
  does not open it. Editor: middle-button drag pans (50,30), Space held shows `cursor-grab` and Space + left drag pans (-20,-10), undo
  stays disabled; a plain left drag on a fixture still moves it (undo enabled). No page errors. Check-in map shares `RoomMap`; not run separately.

### Checks (actual output summary)
- typecheck: `pnpm typecheck && pnpm check:layers` exit 0 (check-layers: 1047 files, no violations)
- format:check: exit 0, all matched files use the correct format
- test: `Tests 4062 passed | 7 skipped (4069)`
- build: `pnpm build` exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Space does nothing while a button has focus (e.g. right after clicking a zoom button): by design, so Space still activates the button; click the canvas area or press Escape first, or use the middle button.
- Short-press-then-click and the click-swallowing listener (`swallowClick` in the hook) are only covered by the browser check, not by unit tests.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +470 / -4 lines including tests.
