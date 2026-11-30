Status: READY

# Plan — SIM-076: Ctrl + mouse wheel (and trackpad pinch) zooms the room maps

## Scope summary
From ticket.md (Ming, 2026-11-30: "Ctrl + mouse wheel zoom on the check-in, room detail and layout editor maps"):
- "a `wheel` listener with `ctrlKey` or `metaKey` ... calls `preventDefault()` ... and steps the zoom one allowed level: wheel up = in, down = out. The listener is registered with `{ passive: false }`."
- "The point under the cursor stays under the cursor after the zoom (adjust the frame's `scrollLeft`/`scrollTop`)."
- "A burst of wheel events ... moves at most one level per short interval (about 150 ms) or by an accumulated delta threshold."
- "Wheel without Ctrl/Cmd keeps scrolling the frame as today. At the lowest or highest allowed level, Ctrl + wheel still prevents the page zoom and does nothing."
- "The level-step and scroll-anchor math is a pure function in `src/lib/sprites/` ... with unit tests."
- Spec: `docs/spec-v1.md` LAY "Room view", PRE-01, LAY-05 (zoom and pan). No conflict; levels stay `ZOOM_LEVELS` limited by `allowedZooms`.
- Out of scope: new or fractional levels, touch pinch on phones, keyboard shortcuts, drag pan.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Ctrl + wheel up/down steps one allowed level on check-in map, room detail map, editor; page does not zoom over the map | `wheelZoomStep` unit tests (direction, allowed limit); `createWheelHandler` test: ctrl event calls `preventDefault` and `onZoom(next)`; code check that all three maps use `useWheelZoom` with `{ passive: false }` |
| 2 | Cmd + wheel and trackpad pinch (wheel with `ctrlKey`) do the same | `createWheelHandler` test with `metaKey: true` and with `ctrlKey: true` |
| 3 | Tile under cursor stays under cursor (within one tile) | `anchorScroll` unit tests: content point under the pointer is equal before and after for 1→2, 2→3, 3→2; clamps at 0 |
| 4 | One fast burst moves one level per interval | `wheelGate` unit tests (events 0, 50, 100 ms: one step; 160 ms: second step); handler test with injected clock |
| 5 | Plain wheel scrolls as before; Ctrl + wheel outside the map zooms the page | handler test: no ctrl/meta → no `preventDefault`, no `onZoom`; listener is on the scroll frame only (code check) |
| 6 | Control shows level after wheel zoom; ends do nothing and show no error | Level state is the existing `zoom` state (`setZoom`) feeding `ZoomControl` / `ZoomStepper`, so no extra code; handler test at ends: `preventDefault` called, `onZoom` not called |

## Ming verification after merge
Mouse and trackpad pinch on Chrome and Safari (Cmd + wheel on macOS) on the check-in page, room detail Map tab and layout editor: the page does not zoom, the cursor point stays put, one pinch moves one level.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/zoom.ts` | Add pure `wheelZoomStep(zoom, allowed, deltaY)` (uses existing `stepZoom`; deltaY < 0 = in, > 0 = out, 0 = null), `wheelGate(lastAt, now, intervalMs = WHEEL_STEP_MS)` and `anchorScroll(...)`; export `WHEEL_STEP_MS = 150` | pure math with tests (ticket scope) | no |
| `src/lib/sprites/zoom.test.ts` | Add tests below | R5 | no |
| `src/ui/roomlayout/useWheelZoom.ts` | New hook plus exported `createWheelHandler` (testable without a DOM) | shared by both components | no |
| `src/ui/roomlayout/useWheelZoom.test.ts` | Handler tests with fake event objects (vitest env is `node`, no DOM library) | R5 | no |
| `src/ui/roomlayout/RoomMap.tsx` | Add `scrollRef` on the scroll div (line ~175); call `useWheelZoom` above the early returns (before line 166), enabled when `onZoom` is set and the map is shown | check-in and room detail maps | no |
| `src/ui/roomlayout/EditorCanvas.tsx` | New prop `onZoom: (zoom: Zoom) => void`; use existing `regionRef` (line 237) with `useWheelZoom`; `canStep` false while `gestureRef.current.kind !== "idle"` | editor map | no |
| `src/ui/roomlayout/LayoutEditor.tsx` | Pass `onZoom={setZoom}` to `EditorCanvas` (line ~216) | editor wiring | no |
| `src/ui/roomlayout/LayoutEditorViews.test.tsx` | Only if it renders `EditorCanvas` and typecheck needs the new prop | typecheck | no |

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `zoom.test.ts › wheelZoomStep` | up = next higher, down = next lower, null at 1x and at the highest allowed, respects `allowed` of `[1,2]`, deltaY 0 → null, empty allowed → null |
| `zoom.test.ts › wheelGate` | first event passes (lastAt null); within 150 ms blocked; at/after 150 ms passes |
| `zoom.test.ts › anchorScroll` | point under pointer unchanged (`(scroll+p)/from*to - p`), non-zero scroll, clamp at 0, from === to returns same scroll |
| `useWheelZoom.test.ts › ctrl wheel` | ctrlKey and metaKey call `preventDefault`, call `onZoom` with next level |
| `useWheelZoom.test.ts › plain wheel` | no `preventDefault`, no `onZoom` |
| `useWheelZoom.test.ts › ends` | at the end: `preventDefault` yes, `onZoom` no |
| `useWheelZoom.test.ts › burst` | three ctrl events within 150 ms (injected `now`) → one `onZoom` call, all three prevented |
| `useWheelZoom.test.ts › canStep false` | `preventDefault` yes, no `onZoom` (editor drag running) |

## Approach
1. `zoom.ts`: add the three pure helpers. `anchorScroll({ scroll: {left, top}, pointer: {x, y}, from, to })` where pointer is relative to the frame's padding box (`clientX - rect.left - el.clientLeft`); returns `{left, top}` = `max(0, (scroll + pointer) / from * to - pointer)` per axis (the browser clamps the maximum).
2. `useWheelZoom(ref, { zoom, allowed, onZoom, enabled, canStep })`: keep latest values in a ref; in `useEffect` (deps: `enabled`, ref) add `wheel` listener on `ref.current` with `{ passive: false }`, remove on cleanup. `createWheelHandler(getState, now = Date.now)` returns the listener: ignore unless `ctrlKey || metaKey`; then `preventDefault()`; if `!canStep()` return; `next = wheelZoomStep(...)`; if null return; if `!wheelGate(last, now(), WHEEL_STEP_MS)` return; record `last`, store pending `{ target: next, left, top }` computed with `anchorScroll`, call `onZoom(next)`. `deltaMode` is ignored: only the sign of `deltaY` is used.
3. A `useLayoutEffect` in the hook keyed on `zoom`: when a pending anchor's target equals the new `zoom`, set `scrollLeft`/`scrollTop` and clear it (the canvas has the new size in the same commit). Clear a stale pending anchor if the zoom never reaches the target (clamped, parent refused).
4. Wire into `RoomMap` (only when `onZoom` is given; the demo, check-in and room detail all pass it) and `EditorCanvas`. In the editor, the wheel handler never touches pointer handlers; a running gesture blocks stepping (existing effect at line 142 would otherwise cancel it on a zoom change).
5. Rules: R1 holds (ui imports lib only via `@/lib/sprites/zoom`); no server code; UI copy unchanged; format with oxfmt.

## Specialist input used
None (fast lane, no consult).

## Assumptions
- Throttle uses the 150 ms time gate only (no accumulated delta threshold); the ticket allows either. A pinch sends many small events, so the first event steps and the rest within 150 ms are dropped, which is one level per interval.
- Pinch zoom direction: Chrome sends pinch-out (zoom in) as negative `deltaY`, same as wheel up; Safari trackpad pinch on desktop arrives as `gesture*` events in older versions, but current Safari also sends `wheel` with `ctrlKey`; accepted per ticket text.
- `RoomMap` wheel zoom is active only when `onZoom` is passed (read-only uses without a zoom control stay unchanged).
- Hotspots: `RoomMap.tsx`, `EditorCanvas.tsx` and `LayoutEditor.tsx` were edited by SIM-072/073/075 (all merged); no other open ticket is known to touch them, but the orchestrator should check the board for any ticket in `IN_PROGRESS`/`REVIEW` on `src/ui/roomlayout/`.
- Vitest runs in `node` with no DOM library, so the "component" test in the ticket is done as handler-level tests with fake events; the real listener registration and scroll anchoring are checked manually (Ming verification).

## Blocking questions
None

## Split proposal
None (about 150 changed lines including tests).
