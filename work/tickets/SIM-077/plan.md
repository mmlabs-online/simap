Status: READY

# Plan — SIM-077: Drag with the mouse to pan the room maps

## Scope summary
From ticket.md and `docs/spec-v1.md` (as quoted there): LAY-05 (editor: "zoom 2×/3×/4× and pan"), LAY "Room view (all roles)" ("zoom and pan"), PRE-01 (check-in room map: zoom, pan). The spec names pan without fixing the input. Ming 2026-11-30: "drag and drop bằng chuột để di chuyển map".
Ticket scope: mouse drag on `RoomMap.tsx` moves the frame's `scrollLeft/Top` (cursor `grab`/`grabbing`); a press moving under about 4 px is still a click; a real drag never opens a seat; in `EditorCanvas.tsx` pan is Space + drag or middle-button drag; pan clamps at the scroll edges; pure pan math in `src/lib/` with unit tests. Out of scope: touch drag, keyboard pan, fractional zoom (SIM-078).

Code facts read (current main):
- `RoomMap.tsx:183-191` the scroll frame is `scrollRef` (`overflow-auto`); seat buttons (`SeatOverlay.tsx:151-156`, `onClick`, `data-map-seat`) and open-tag buttons (`:197-203`) live inside it, so a drag can start on a button.
- `useWheelZoom.ts` has `canStep?: () => boolean` ("False while something else (a drag) owns the frame"); the editor uses it with `gestureRef`.
- `EditorCanvas.tsx:190-205` `onPointerDown` on the click layer calls `gestureDown`; `pointer-gesture.ts:51` already ignores everything except `isPrimary && button === 0`, so a middle press never starts a gesture today. Region frame is `regionRef` (`:249`); `onRegionKeyDown` (`:230`) returns early when idle.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Check-in and room detail maps: press and drag moves the view with the pointer, grab/grabbing cursor, stops at edges | Unit `pan.test.ts` (delta to clamped scroll); `useDragPan.test.tsx` (mouse pointer events move `scrollLeft/Top` of a stub frame; cursor class `cursor-grab` then `cursor-grabbing`); local run: `/dev/roommap` (`RoomMapDemo.tsx`) at x3, drag pans and stops at the edge |
| 2 | Click without real movement opens the seat; a drag never opens it | `useDragPan.test.tsx`: move < 4 px then click still reaches the seat button; move >= 4 px then the following click is swallowed; `RoomMap.test.tsx › drag over a seat does not call onSelect`, `› click calls onSelect` |
| 3 | Editor: Space + drag and middle-drag pan; plain left drag still places/moves/marquees; no undo step | `EditorCanvas` test: Space held + drag pans and `onAction` is never called; middle-button drag pans; left drag still emits the existing move action (existing tests stay green); no action means no undo entry |
| 4 | Wheel scroll, Ctrl+wheel zoom (SIM-076), zoom controls work; touch unchanged | Existing `useWheelZoom.test.ts`, `RoomMap.test.tsx` stay green; new test: `pointerType: "touch"` and `"pen"` events do nothing; Ctrl+wheel during a pan is swallowed without a step (`canStep`) |

## Ming verification after merge
- Real-mouse feel of the drag on the check-in map, room detail and editor (Space and middle button); on a phone at 390 px, touch scrolling unchanged. Playwright is not set up in this repo (no spec files found), so the ticket's browser tests are done as jsdom component tests plus this manual check.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/pan.ts` | Create: pure `DRAG_THRESHOLD_PX = 4`, `exceedsDragThreshold(start, now, threshold)`, `panScroll({ start: {left, top}, origin: {x, y}, pointer: {x, y}, max: {left, top} })` returning `clamp(start - (pointer - origin), 0, max)` | Pure logic first, rule 6 | no |
| `src/lib/sprites/pan.test.ts` | Create: unit tests | Rule R5 | no |
| `src/ui/roomlayout/useDragPan.ts` | Create: hook `useDragPan(ref, { enabled, shouldStart?(e) })` returning `{ panning, onPointerDownCapture, ... }` or attaching listeners; mouse only; see Approach | Shared by both maps | no |
| `src/ui/roomlayout/useDragPan.test.tsx` | Create: hook tests | R5 | no |
| `src/ui/roomlayout/RoomMap.tsx` | Modify: use the hook on `scrollRef`; add `cursor-grab` / `cursor-grabbing` to the frame class; pass `canStep: () => !panning` to `useWheelZoom` | Ticket scope | no |
| `src/ui/roomlayout/RoomMap.test.tsx` | Modify: add drag-vs-click tests | R5 | no |
| `src/ui/roomlayout/EditorCanvas.tsx` | Modify: use the hook on `regionRef` with start only for Space-held or `button === 1`; track Space; cursor classes; `canStep` also false while panning | Ticket scope | no |
| `src/ui/roomlayout/EditorCanvas.test.tsx` (existing or new; check with Glob first) | Add editor pan tests | R5 | no |
| `src/ui/copy/roomlayout.ts` | Only if a hint text is added; default is no new copy | R4 | no |

No file touched is a High path.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `pan.test.ts › moves the scroll opposite to the pointer delta` | drag right by 30 px scrolls left by 30 |
| `pan.test.ts › clamps at 0 and at max` | edges, both axes; max below 0 (content smaller than frame) gives 0 |
| `pan.test.ts › threshold` | 3 px is a click, 4 px (either axis, diagonal included) is a drag |
| `useDragPan.test.tsx › mouse drag scrolls the frame` | criterion 1 |
| `useDragPan.test.tsx › touch and pen are ignored` | criterion 4 |
| `useDragPan.test.tsx › right button is ignored; only button 0 (or the configured button)` | no context-menu interference |
| `useDragPan.test.tsx › short press keeps the click; long drag swallows the click` | criterion 2 |
| `useDragPan.test.tsx › pointercancel and blur end the pan` | no stuck grabbing state |
| `RoomMap.test.tsx › drag over a seat does not call onSelect` / `› plain click calls onSelect` | criterion 2 |
| `EditorCanvas` tests: Space+drag pans with no action; middle drag pans; left drag unchanged; Space inside an `<input>` does not arm pan | criterion 3 and the Technical notes |

## Approach
1. `pan.ts` pure helpers plus tests (no React, no DOM).
2. `useDragPan`: on pointerdown (capture phase on the frame, mouse only, `isPrimary`, allowed button, `shouldStart` true) record origin and start scroll; do NOT capture yet. On pointermove, once `exceedsDragThreshold`, call `setPointerCapture` on the frame, set `panning` state (cursor `grabbing`), and write `scrollLeft/Top` from `panScroll` (max = `scrollWidth - clientWidth`, `scrollHeight - clientHeight`). On pointerup/cancel/lostpointercapture/window blur: release and end; if the pan crossed the threshold, add a one-shot capture-phase `click` listener on the frame that calls `stopPropagation` + `preventDefault` and removes itself (also removed on next tick via `setTimeout 0`, so a drag ending off a button leaves no stale blocker). Capturing only after the threshold keeps a plain click on a seat button untouched. Add `select-none` while panning and `preventDefault` on the first move to stop text/image drag. Pointer state lives in refs; only `panning` is React state (cursor).
3. RoomMap: `enabled` only when the map is shown (same condition as the frame render); cursor `cursor-grab` on the frame, `cursor-grabbing` while panning. Seat buttons keep their own pointer cursor via existing classes (no change there). Keyboard focus and seat Enter/Space are unaffected (pointer events only).
4. Editor: the hook starts on the region's capture-phase pointerdown only when (`e.button === 1`) or (`spaceHeld` and `e.button === 0`); in that case it calls `stopPropagation` so the click layer's `onPointerDown` never runs (no gesture, no effects, no undo step), and `preventDefault` for the middle button (stops browser autoscroll). Middle pan starts at once (no threshold needed, no click to protect). `spaceHeld` is a ref plus a state for the cursor: window `keydown`/`keyup` for `" "` (ignore `repeat`), ignored when `e.target` is `input`, `textarea`, `select`, `button`, or `contenteditable` (so palette search keeps typing a space, and Space on a focused button still activates it); `preventDefault` on Space only when the target is the region or body, to stop page scroll; reset on window blur. Cursor: `cursor-grab` while Space is held (overrides crosshair/pointer), `cursor-grabbing` while panning. A gesture already running (`gestureRef.current.kind !== "idle"`) means Space does not start a pan.
5. `canStep` for both maps returns false while panning, so Ctrl+wheel mid-drag does not zoom (and does not move the anchor).
6. Rules: R1 (hook in `ui`, helper in `lib`, `@/` imports), R4 (no extra changes), R5 (run format:check, typecheck, check:layers, test, build).

## Specialist input used
None (fast lane, no consult).

## Assumptions
- Editor pan gesture choice (kept open, non-blocking): default is both Space + left drag and middle-button drag, as the ticket proposes. If Ming wants only one, delete the other branch in `shouldStart`; nothing else changes.
- No Playwright in the repo, so the ticket's browser test plan is covered by jsdom component tests and the manual check above. jsdom has no layout, so the tests stub `scrollWidth/clientWidth` on the frame.
- Open-tag buttons (`SeatOverlay.tsx:197`) behave like seat buttons: a drag starting on them pans and swallows the click.
- Hotspots: `RoomMap.tsx`, `EditorCanvas.tsx` were also edited by SIM-076 (merged); no open ticket known to edit them. Recheck `work/backlog.md` at implement time (SIM-078 comes later and will touch the same `useWheelZoom`/zoom area, expect a rebase then).
- `touch-none` on the editor click layer is unchanged; touch is not handled by the hook at all.

## Blocking questions
None.

## Split proposal
None (est. 250-350 changed lines including tests, one cycle).
