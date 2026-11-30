## Attempt 1 — 2026-11-30

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/zoom.ts` | pure `wheelZoomStep`, `wheelGate`, `anchorScroll`, `WHEEL_STEP_MS` |
| `src/lib/sprites/zoom.test.ts` | unit tests for the three helpers |
| `src/ui/roomlayout/useWheelZoom.ts` (new) | `createWheelHandler` (testable) and `useWheelZoom` hook: native `wheel` listener `{ passive: false }`, scroll anchor in a layout effect |
| `src/ui/roomlayout/useWheelZoom.test.ts` (new) | handler tests with fake events |
| `src/ui/roomlayout/RoomMap.tsx` | `scrollRef` on the frame; hook enabled when `onZoom` is set and the map is shown (check-in and room detail) |
| `src/ui/roomlayout/EditorCanvas.tsx` | new `onZoom` prop; hook on `regionRef`; `canStep` false while a gesture runs |
| `src/ui/roomlayout/LayoutEditor.tsx` | pass `onZoom={setZoom}` |

### Tests added / changed
- `zoom.test.ts` › wheelZoomStep, wheelGate, anchorScroll
- `useWheelZoom.test.ts` › ctrl wheel (ctrl, meta, anchor), plain wheel, ends, burst, canStep false

### Checks (actual output summary)
- format:check: exit 0
- typecheck + check:layers: exit 0
- test: Test Files 404 passed | 1 skipped (405); Tests 4050 passed | 7 skipped
- build: exit 0
- Browser check (Chromium via the flr harness, real RoomMapSection and LayoutEditorPage, `page.mouse.wheel` with Control held): Ctrl+wheel up 1x->2x->3x on the map and 2x->3x->4x in the editor; a burst of 5 fast events moved one level (3x->2x); down to 1x then a further Ctrl+wheel stayed at 1x; plain wheel did not zoom; the zoom control showed "1x" after wheel zoom; editor scrollLeft after 2x->3x at pointer ~(100,80) was 50 (anchor math as expected); no page errors. The map-mode frame fits the viewport, so scroll anchoring was seen only in the editor.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- A pending scroll anchor is dropped on the next zoom change only; if a parent refuses a zoom and later reaches the same level by a button, a stale anchor could apply once. No such parent exists today.
- Safari desktop pinch via `gesture*` events (older versions) is not handled; the ticket text assumes `wheel` with `ctrlKey`.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +330 / -2 lines including tests.
