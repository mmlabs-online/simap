Status: READY

# Plan — GAME-012: Camera easing

## Scope summary
Spec VIS-05 (`docs/spec-v1.md:1348-1350`): "Camera: zoom eases between the D88 steps and panning by buttons, keys or wheel eases; drag panning follows the pointer as today. Zoom range and steps are unchanged (D88, D91). Reduced motion: instant. Flying to a colleague stays SIM-091."
Ticket scope: "Easing between D88 zoom steps and for button, key and wheel panning; drag follows the pointer as today." Out of scope: fly to a colleague (SIM-091). D88/D91 (zoom 1.0-4.0 in 0.1 steps, check-in fit zoom below 1.0) stay as is. D142: GAME track, branch `ticket/GAME-012` from `origin/feature/change-game-ui`, one PR into it.

How the camera works today (read from code):
- Zoom is NOT a CSS transform. `zoom` is React state; `RoomMap.tsx:246` sizes the stage and canvas to `canvasSize(bounds, zoom)` (whole pixels, `zoom.ts:33`), and `paintRoom` repaints the canvas on each zoom change (`RoomMap.tsx:192-198`). Zoom comes from the `ZoomStepper` buttons and Ctrl/Cmd + wheel (`useWheelZoom.ts`).
- Wheel zoom keeps the cursor point fixed: `anchorScroll` (`zoom.ts:157`) computes the new scroll and a layout effect applies it (`useWheelZoom.ts:102-111`). The stepper buttons do not anchor (scroll is left as is).
- Pan is native scroll of the `overflow-auto` frame `scrollRef` (`RoomMap.tsx:249-255`, focusable, `tabIndex=0`): plain wheel, arrow/Page keys, scrollbars. There are no on-screen pan buttons. Drag sets `scrollLeft/Top` directly (`useDragPan.ts:124-125`).
- `useReducedMotion` exists (`src/ui/roomlayout/useReducedMotion.ts`).
- Layout editor (`EditorCanvas.tsx`) shares the two hooks but is out of this ticket (see Assumptions).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Zoom steps and range unchanged | `zoom.ts` and `zoom.test.ts` have no diff; `pnpm test` passes; `stepZoom`/`allowedZooms` still the only source of levels. Zoom state commits to the target level at once (stepper shows the target). |
| 2 | Easing is whole-pixel at rest | `ease.test.ts › zoom ease end state` (scale is exactly 1 and the transform is cleared when settled); `ease.test.ts › pan ease end state` (final scroll is an integer, equals the rounded clamped target); `useCameraEase.test.ts › settles and clears the stage transform`. Local run: after an ease, stage `style.transform` is empty. |
| 3 | Reduced motion: instant | `useCameraEase.test.ts › reduced motion: no rAF, no transform, no intercepted keys/wheel`. Local run with OS "reduce motion": steps jump. |
| 4 | Zoom eases between steps (VIS-05) | `ease.test.ts › easeOutCubic`, `› zoomEaseStart`, `› retargeted zoom start`; `useCameraEase.test.ts › zoom change starts a transform ease and frames reach scale 1`. Manual: stepper and Ctrl+wheel on the check-in map. |
| 5 | Key and wheel panning ease; drag unchanged | `useCameraEase.test.ts › arrow key eases scroll to target`, `› wheel notches accumulate and retarget`, `› pointerdown cancels the ease and snaps to target`; `useDragPan.test.ts` untouched and green. |
| 6 | rAF cancelled on unmount and on new input; new input retargets from the current value | `useCameraEase.test.ts › unmount cancels the frame`, `› new zoom mid-ease starts from the current visual zoom`, `› new pan input mid-ease extends the target`. |

## Ming verification after merge
Feel of the duration and curve on a real trackpad and mouse wheel (assumptions 1-3), on the deployed check-in map.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/ease.ts` (new) | Pure math: `EASE_MS = 180`, `easeOutCubic`, `easeProgress(elapsed, duration)`, `zoomEaseStart({fromVisual, to})` (start scale = fromVisual/to), `easeScaleAt(s0, k)` (s0 + (1-s0)k; exactly 1 at k>=1), `easeOrigin({before, after, ratio})` per axis (the stage point that stays fixed: `(after-before)*r/(r-1)`, 0 when r=1), `panTarget({current, delta, max})` (rounded, clamped 0..max), `panAt({from, to, k})` (rounded each frame, exactly `to` at k>=1), `keyPanDelta(key, client)` | R1: easing math is pure, lives in lib, no DOM | no |
| `src/lib/sprites/ease.test.ts` (new) | Unit tests for the above | R5 | no |
| `src/ui/roomlayout/useCameraEase.ts` (new) | `createCameraEase({getFrame, getStage, now, raf, caf})` factory (testable with fakes, like `createDragPan`) plus `useCameraEase(frameRef, stageRef, {zoom, resetKey, enabled, reduced})` hook. rAF loop writes `stage.style.transform/transformOrigin` and `frame.scrollLeft/Top` directly, no React state per frame. | Wiring (ui layer, imports `@/lib/sprites/ease` only) | no |
| `src/ui/roomlayout/useCameraEase.test.ts` (new) | Tests with fake frame, stage, raf, clock | R5 | no |
| `src/ui/roomlayout/RoomMap.tsx` | Call `useCameraEase` (before `useDragPan`, so its capture `pointerdown` listener runs first); pass `useReducedMotion()`; add nothing else. Lines about 216-225 | Wiring | no |

No other file changes. `useWheelZoom.ts`, `useDragPan.ts`, `zoom.ts`, `pan.ts` are untouched (the ticket's technical note lists `zoom.ts`/`pan.ts`; a new `ease.ts` keeps their tested surface intact, per the task's "or a new ease module").

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `ease.test.ts › easeOutCubic` | f(0)=0, f(1)=1, monotonic, f(0.5)>0.5; clamps outside 0..1 |
| `ease.test.ts › easeProgress` | elapsed/duration clamped; duration 0 gives 1 |
| `ease.test.ts › zoomEaseStart` | 1.0→1.1 gives 1.1/1.0 scale-down start... i.e. fromVisual/to; zoom out gives s0>1; equal gives 1 |
| `ease.test.ts › easeScaleAt end state` | exactly 1 at k=1 (no float residue) |
| `ease.test.ts › easeOrigin` | wheel-anchored case returns scroll_after+pointer; unanchored (scroll unchanged) returns 0; r=1 returns 0; round trip: origin is a fixed point of old→new mapping |
| `ease.test.ts › panTarget` | rounds, clamps to 0..max, max<0 gives 0, accumulates from the current target |
| `ease.test.ts › pan ease end state` | `panAt` integers every frame; equals the target at k=1 |
| `ease.test.ts › keyPanDelta` | arrows 40 px, PageUp/Down 0.875 of client size, Home/End to the ends, other keys null |
| `useCameraEase.test.ts › zoom change starts a transform ease and frames reach scale 1` | rAF loop, transform cleared at the end |
| `useCameraEase.test.ts › new zoom mid-ease starts from the current visual zoom` | retarget (visual zoom = committed zoom × current scale) |
| `useCameraEase.test.ts › settles and clears the stage transform` | whole-pixel rest |
| `useCameraEase.test.ts › no ease on first paint, room switch or fit change` | `resetKey` change skips the ease |
| `useCameraEase.test.ts › arrow key eases scroll to target` / `› wheel notches accumulate and retarget` | pan easing; only when the key target is the frame; Ctrl/Meta/Alt wheel and fine trackpad deltas not intercepted |
| `useCameraEase.test.ts › pointerdown cancels the ease and snaps to target` | drag during ease: scroll at target, transform cleared, then drag starts from there |
| `useCameraEase.test.ts › unmount cancels the frame` | caf called, no write after cleanup |
| `useCameraEase.test.ts › reduced motion: no rAF, no transform, no intercepted keys/wheel` | instant |

## Approach
1. `ease.ts` pure math (R1: lib, no DOM, no imports from ui). Duration 180 ms, easeOutCubic.
2. Zoom ease (FLIP on a CSS transform, no per-frame React render). The new zoom still commits to React state at once, so the canvas repaints once at the target and the layout is final. In a `useLayoutEffect` keyed on `zoom`, when the previous zoom exists, `resetKey` (list bounds identity plus `fitting`) is unchanged and not reduced: take the ratio r = to/from, the scroll before (ref kept by a `scroll` listener and updated after each own write) and after (read after `useWheelZoom`'s layout effect has set the anchor; call the hook after `useWheelZoom` in `RoomMap`, but before `useDragPan` is not needed for this part, only for the pointerdown listener, so register the pointerdown listener in its own `useEffect` declared before... see note below). Start scale s0 = fromVisual/to, where fromVisual = committed-from × the current in-flight scale (retarget). Transform origin = `easeOrigin` (per axis, stage px), which keeps the anchor (cursor for wheel; whole stage origin for the stepper, which does not anchor today) visually stable from frame 0. Each rAF frame: `scale(easeScaleAt(s0, k))` on the stage with `will-change: transform` only while easing. At the end: remove transform, transform-origin and will-change. The rest state is the committed, whole-pixel layout.
   Hook order note: the pointerdown cancel listener is registered in the hook's own `useEffect`; call `useCameraEase` before `useDragPan` in `RoomMap` so the capture listener on the same element runs first. The zoom layout effect only needs to run after `useWheelZoom`'s layout effect: call order in `RoomMap` is `useCameraEase`'s zoom effect... To satisfy both without ordering games, split into two hooks exported from the same file: `useCameraEasePan` (listeners; called before `useDragPan`) and `useCameraEaseZoom` (layout effect; called after `useWheelZoom`). Implementer may instead read the anchor from `useWheelZoom`'s `WheelAnchor` if simpler, recording why.
3. Pan ease (JS tween on `scrollLeft/Top`): intercept only (a) keydown on the frame itself (`e.target === frame`; arrows, Page keys, Home/End, no modifiers) and (b) plain mouse-wheel notches (no ctrl/meta/alt; `deltaMode` line or page, or integer |delta| >= 50). Fine pixel deltas (trackpads, already smooth) are left native. Target = `panTarget` from the current target while an ease is running (retarget/accumulate) else from the current scroll, clamped to `scrollWidth - clientWidth`. `preventDefault` only when the target differs from the current scroll, so edge behaviour is unchanged (`overscroll-contain` already on the frame). Each frame `panAt` writes rounded integers; the last frame writes exactly the target.
4. A capture `pointerdown` on the frame (mouse primary) cancels any running ease: cancel rAF, set scroll to the pan target, clear the stage transform, so `createDragPan` reads a settled `scrollLeft/Top` as its start. Drag code is not changed and keeps following the pointer exactly.
5. A new zoom input retargets from the current visual zoom; a new pan input retargets from the current target; both restart the clock and reuse the single rAF handle (cancel then request). Unmount cleanup and `enabled=false` cancel rAF and clear styles.
6. Reduced motion (`useReducedMotion`): zoom commits as today with no transform; pan listeners are not attached (native instant scroll). If the preference flips mid-ease: cancel and snap.
7. Rules: R1 (ui imports `@/lib/sprites/ease` only, no server code); R3/R2/R6/R7 not touched (no config, DB or API); R4 stays within the file list. Checks: `pnpm test`, `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm build`.

## Specialist input used
None (fast lane, no consult).

## Assumptions
1. Duration 180 ms (inside the suggested 160-200 ms). For Ming to confirm by feel.
2. Curve easeOutCubic. For Ming to confirm.
3. The Ctrl/Cmd + wheel zoom eases, one 0.1 step per 150 ms as today (`WHEEL_STEP_MS`, unchanged); each step retargets from the in-flight value, so a pinch reads as continuous motion.
4. "Panning by buttons, keys or wheel": there are no on-screen pan buttons today; panning is native scroll. So keys (arrows, Page, Home/End on the focused map region) and mouse-wheel notches are eased in JS; trackpad fine deltas and scrollbar drags stay native. If Ming wants pan buttons, that is a new ticket.
5. Easing applies to the check-in `RoomMap` only. The layout editor (`EditorCanvas.tsx`) stays as is: VIS-05 says the editor canvas stays static (`docs/spec-v1.md:1347`), and the ticket names the check-in map. Programmatic `scrollIntoView` on seat focus (`RoomMap.tsx:236`) and the fit-zoom open (D91) are not eased (fly-to is SIM-091).
6. Mid-ease visual: a zoom-out starts with scale > 1, which can transiently enlarge the scroll area (scrollbar flicker). Accepted; if it shows in the manual run, add `overflow: hidden` on the frame only during an ease and record it.
7. During a zoom ease the seat overlay buttons and tags scale with the stage (blurry-free because the canvas is pixelated and text is DOM scaled for 180 ms); at rest everything is the normal layout.
8. Hotspots: GAME-001..011 are MERGED; no open ticket edits `RoomMap.tsx`. Not expected to need a rebase.
9. Size: estimated about 300 changed lines including tests, one slice.

## Blocking questions
None

## Split proposal
None
