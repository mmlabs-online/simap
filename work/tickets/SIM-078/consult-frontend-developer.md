# Consult — frontend-developer (SIM-078, 2026-11-30)

## SIM-078 consult (frontend): fractional zoom in 0.1 steps

Based on a read of origin/main code plus the SIM-077 plan. I did not look at the in-progress working tree.

### Findings

1. **`Zoom` is a closed union of 1–4 (`src/lib/sprites/layout.ts:6-7`).** `ZOOM_LEVELS` is used as the allowed set, the button list and a length check:
   - `allowedZooms` (`zoom.ts:13`) filters `ZOOM_LEVELS`.
   - `ZoomControl` maps over it.
   - `RoomMap.tsx:230` and `EditorCanvas.tsx:243` use `allowed.length < ZOOM_LEVELS.length` to show the "zoom limited" note.
   - `stepZoom`, `clampZoom` and `wheelZoomStep` only walk a list of levels, so they carry over once the list is built from 1.0 to 4.0 in 0.1 steps.
   - Other places that type it as `Zoom`: `useWheelZoom.ts`, `EditorToolbar.tsx`, `GestureOverlay.tsx`, `LayoutEditor.tsx:64`, `RoomMapSection.tsx:30,51`, `canvas-point.ts`, `tiles.ts`, `RoomMapDemo.tsx`, `CheckinView`, tests.

2. **The painter breaks at a fractional zoom (`paint.ts:66-71`).** This is the biggest risk.
   - `paintRoom` sets `canvas.width = bounds.w * zoom`. A fractional width is truncated by the canvas.
   - The next line, `canvas.width !== w`, is then true, so `paintRoom` returns false and `RoomMap` shows the error view.
   - `paintWalkers` (`paint.ts:151-157`) has the same check, and `WalkLayer.tsx:103-104` sizes its CSS from `bounds * zoom`.
   - The fix is one shared helper in `lib/sprites/zoom.ts`, for example `canvasSize(bounds, zoom) -> {w, h}` using `Math.round`. Use it in `paintRoom`, `paintWalkers`, the `RoomMap` stage and canvas `style` width and height, `WalkLayer`, and `fitsCanvas` / `allowedZooms`.
   - The CSS size then equals the backing store exactly, with no browser resampling blur.
   - Seat overlay, tag and gesture overlay positions can keep `* zoom`. The error is at most half a pixel, but anchor them to the same rounded size if drift is visible.

3. **Nearest-neighbour is only approximate at a fractional zoom.**
   - `imageSmoothingEnabled = false` plus `ctx.scale(zoom, zoom)` keeps hard edges. Some source pixels come out one device pixel wider than others (already flagged in the ticket).
   - `fillRect` edges for `shadow` and `screen` ops, and the placeholder's `strokeRect(+0.5)` and hatch line (`paint.ts:107-111`), will antialias or blur at fractional scales. That conflicts with the "stays sharp" acceptance criterion.
   - Possible seams between adjacent sprites if edges round differently.
   - Mitigation: round the device-space rectangle for fills (`Math.round(x*zoom)` and so on) and draw the placeholder stroke in device space. Test visually at x1.1, x1.3 and x2.7.
   - The `smoothFor` downscale path for custom images (D68) is unaffected.

4. **Editor hit testing is already plain arithmetic.**
   - `pointToTile`, `dragDelta` and `canvasCell` use `TILE * zoom` with `Math.floor`. They only need the type widened to `number`.
   - Float risk: `16 * 1.1` is not exact, so a click exactly on a tile edge may fall one tile off. Keep zoom as a rounded one-decimal value and add unit tests at 1.1, 1.3, 2.7 and 3.3 over a grid of edge pixels.
   - `GestureOverlay` multiplies by `zoom`, so fractional values work. The ghost can sit up to half a pixel off the painted tile; round it to match the canvas rounding.

5. **The wheel and anchor code needs no change in logic.** `anchorScroll` divides and multiplies by `from` and `to`, which works for fractions. The `a.target === state.zoom` check in `useWheelZoom.ts:107` compares floats, so both values must be normalized by the same `roundZoom`.

6. **UI copy.**
   - `zoomOption` and `zoomStepLevel` (`src/ui/copy/roomlayout.ts:39,44`) print `${z}`. Format with one decimal (`toFixed(1)`), and decide whether `x1.0` or `x1` shows at whole levels. The ticket example says "one decimal".
   - The `min-w-10` span in `ZoomStepper` may need to be wider for `x4.0`.
   - `zoomLimited` ("Larger zoom levels are off…") still fits.

7. **The 0.1-step stepper does not suit the room detail and editor buttons.**
   - Replace the `ZoomControl` buttons (1x–4x) with `ZoomStepper`, as the ticket's planner default says.
   - Stepping from 1 to 4 takes 30 clicks. Consider press-and-hold repeat, or keeping preset buttons such as 1x, 2x, 3x and 4x beside the stepper. The ticket scope and D88 say "stepper on every map", so this is a UX question for Ming.
   - The editor opens at x2 and `RoomMapSection` defaults to 2, so keep those defaults (they are valid numbers).

8. **Wheel behaviour.**
   - `WHEEL_STEP_MS = 150` gives one 0.1 step per 150 ms. A pinch will feel slow (3.0 levels would take about 4.5 s).
   - The ticket says "step 0.1 per gate interval", which is acceptable. Consider a shorter gate (about 50–80 ms), or scaling the step with `|deltaY|`, as a follow-up and not in this ticket.

9. **Performance.** Every 0.1 step repaints the whole canvas and the walk layer. This is fine for the budgeted sizes, but wheel-driven steps at 0.1 are more frequent, so keep the repaint in the existing `useLayoutEffect` and avoid extra allocations. The tinted-frame cache is unaffected.

10. **Budget cap.**
    - `allowedZooms` should generate its list from the budget instead of filtering four levels: `levels = tenths 10..40` filtered by `fitsCanvas(round(w*z), round(h*z))`. It stays a prefix, because the area grows with zoom.
    - Check for a gap at the cap: for a given room, 1.0 itself may not fit, and `clampZoom` then returns null and the map shows the "too large" status, as today.

### Recommendations

- **Representation (acceptance criteria 1 and 2).**
  - Replace the `Zoom` union with `export type Zoom = number`. Add to `zoom.ts`: `ZOOM_MIN = 1`, `ZOOM_MAX = 4`, `ZOOM_STEP = 0.1`, `roundZoom(z)` = `Math.round(z * 10) / 10`, `zoomLevels()` built from integer tenths, so `1.1 + 0.1 === 1.2` by construction.
  - `ZOOM_LEVELS` can be removed or turned into the generated array. Update the comment in `layout.ts:5` ("whole numbers only"), which would be wrong.
  - Keep `allowed` as an array of tenths-based levels (about 31 entries). `stepZoom`, `clampZoom` and `wheelZoomStep` then work unchanged, apart from using `Math.round` equality (or index lookup) instead of `includes` on floats.
- **Canvas size (criteria 2 and 3).**
  - Add `canvasSize` and use it in `paint.ts`, `RoomMap.tsx`, `WalkLayer.tsx` and the allowed-levels check.
  - Round the fill and stroke ops as described in finding 3.
  - Add a paint test using a stub canvas: width equals `Math.round(bounds.w * 1.1)`, and `paintRoom` returns true.
- **Editor (criteria 4 and 5).**
  - Widen `Zoom` to number in `tiles.ts`, `canvas-point.ts`, `GestureOverlay` and `EditorToolbar`.
  - Add unit tests for edge pixels at fractional zooms.
  - Swap `ZoomControl` for `ZoomStepper` in `EditorToolbar` and `RoomMap` (the `zoomControl` prop's "buttons" variant goes away or maps to a wider stepper).
- **Spec.** The ticket already says to amend LAY-05 with a change-log line and to mention D88. Also check `docs/spec-v1.md` "Visual style", which says whole numbers only (cited in the `layout.ts:5` comment), and PRE-01.
- **Tests.**
  - There is no Playwright in the repo. The SIM-077 plan notes this, so the ticket's browser test plan becomes jsdom tests plus a manual check by Ming.
  - Update the existing tests: `zoom.test.ts` (24 matches), `useWheelZoom.test.ts`, `RoomMap.test.tsx`, `RoomMapSection.test.tsx`, `CheckinView.test.tsx`, `LayoutEditorViews.test.tsx`, `placement.test.ts`.

### Split proposal

A split is reasonable, but it is also OK as a single M ticket because the type change touches every file at once. If split:

1. **SIM-078a (math, types, map views, painter):** `zoom.ts` and `layout.ts` types, `canvasSize`, the `paint.ts` and `WalkLayer` fix, `RoomMap`, `RoomMapSection` and `CheckinView` with the stepper, copy, and tests. This delivers criteria 1–3 on the check-in and room detail maps.
2. **SIM-078b (editor):** `EditorCanvas`, `EditorToolbar` and `LayoutEditor` with the stepper, tile math tests, `GestureOverlay` rounding, and the LAY-05 amendment. This delivers criteria 4 and 5.

Caution: if 078a lands first, the editor must stay compiling. Keep `Zoom = number` in the 078a commit and make the editor use the new generated levels (the buttons then show 1–4 only). Otherwise do not split.

### Risks

- SIM-077 is editing `RoomMap.tsx` and `EditorCanvas.tsx` now (the hook, `canStep` and cursor classes). SIM-078 touches the same `useWheelZoom` call sites and the frame JSX, so expect a rebase conflict. Do not start until SIM-077 merges, as the ticket's Depends-on already says.
- The 0.5 px and rounding mismatches at a fractional zoom between the canvas, `SeatOverlay` hit boxes and the walk canvas could make seats look misaligned by one pixel at some zoom levels. Verify visually at x1.1–x1.9.
- A fractional zoom produces uneven pixel sizes (nearest-neighbour); document this in the amended LAY-05 (M-100 already accepted).
- The `aria-live` zoom readout updates up to 30 times for a continuous wheel pinch. Consider debouncing the announcement, or accept the noise.
- Float drift if any code compares zoom by `===` after arithmetic, so always route through `roundZoom`.

### Open questions

1. Whole levels display as `x2` or `x2.0`? The ticket example says "one decimal", so `x1.0` is the proposed default.
2. Do the room detail and editor drop the 1x–4x preset buttons entirely (the default per D88), or keep quick presets next to the stepper? A press-and-hold repeat on `+` and `-` would be useful; is it in scope or a follow-up?
3. Wheel gate (150 ms per 0.1 step) is probably slow for a pinch. Keep it as is, or tune it in a follow-up?
4. One ticket or the 078a/078b split?
5. Should the editor remember its open zoom of 2.0, and the room page default of 2.0, as the unchanged defaults?
