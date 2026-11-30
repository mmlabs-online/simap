# Consult — ux-architect (SIM-078, 2026-11-30)

## SIM-078 consult (ArchitectUX): zoom in 0.1 steps

Read-only. I read the ticket, `zoom.ts`, `paint.ts`, `useWheelZoom.ts`, `ZoomControl.tsx`, `RoomMap.tsx`, the `layout-editor/*` math, and the zoom grep across `src/ui/roomlayout`. I did not read D88 itself; the ticket quotes it, and my grep of `decisions.md` returned only one over-long line.

### Findings

**Where "integer zoom" is baked in**
- **Type and constant:** `layout.ts:6-7` has `ZOOM_LEVELS = [1,2,3,4] as const` and `Zoom` as a union. The union type is used in `ZoomControl`, `EditorToolbar`, `GestureOverlay`, `canvas-point.ts`, `tiles.ts`, `RoomMapSection`, `LayoutEditor` (`useState<Zoom>(2)`), `EditorCanvas`, `useWheelZoom` and `RoomMap`. A `number` type with a pure helper fixes all of these. `SeatOverlay`, `WalkLayer` and `paintWalkers` already take `number`.
- **`allowedZooms`:** `zoom.ts:13` filters `ZOOM_LEVELS`. `stepZoom` and `clampZoom` also search a list. At 0.1 steps the list is about 31 entries (1.0 to 4.0). That is cheap, so the list-based API can stay, but it needs a float-safe level list.
- **Canvas size:** `paintRoom` and `paintWalkers` (`paint.ts:66-71, 151-157`) use `bounds.w * zoom` for `canvas.width`. The `canvas.width !== w` check will fail at fractional values, because the browser truncates the value, and that sets `failed` and shows the error state. This is the highest-risk spot.
- **CSS size:** `RoomMap.tsx:180-196` and `EditorCanvas.tsx:261` use `width = bounds.w * effective` as the CSS size, and the stage, `SeatOverlay`, `WalkLayer` and `GestureOverlay` all derive from it.
- **Editor math:** `tiles.ts` and `canvas-point.ts` already divide by `zoom` and use `Math.floor`, so they work with fractions once the type is `number`. The tests are what need fractional cases.
- **Anchor:** `anchorScroll` is already ratio-based, so it works at fractions. `useWheelZoom` compares `a.target === state.zoom`, which is safe only if values are normalised the same way (see float drift below).

**Stepper display**
- `zoomStepLevel` is `x${z}`. At 0.1 steps it needs one decimal: `x${z.toFixed(1)}`. The ticket asks for `x1.1`, and it implies `x1.0` at the start.
- The `min-w-10` span (`ZoomControl.tsx:50`) fits `x1.0` to `x4.0`. Use `tabular-nums` and a slightly wider `min-w-12`, so the buttons do not shift while stepping. `aria-live="polite"` will announce every press, which is fine.
- Add `aria-valuetext`-style copy for screen readers, for example "Zoom 1.3 times", but only if the planner wants it.
- `ZoomControl` (the 1x-4x buttons) is the part to replace. The ticket says to use the stepper on the room detail map and in the editor. The `zoomControl: "buttons" | "stepper"` prop on `RoomMap` and `RoomMapSection` can then go. Only the check-in map uses `stepper`, so removing the prop touches the callers and tests. Note that `aria-pressed` and `zoomOption` copy go away with it.
- The stepper currently floats over the map's corner (check-in) while the buttons sit above the map (room detail and editor). Decide placement per view: the editor toolbar keeps the stepper inline, and the room detail can keep it above the map or move it to the corner.
- The `zoomLimited` note shows when `allowed.length < ZOOM_LEVELS.length`. That comparison must become "max allowed < 4.0".

**Wheel and pinch step size**
- `wheelZoomStep` takes one step per gesture, gated at `WHEEL_STEP_MS = 150`, so one trackpad pinch moves a full level. At 0.1 per 150 ms, a pinch would crawl (about 0.6 per second). Options:
  1. Keep the 0.1 step and the 150 ms gate, as the ticket says ("step 0.1 per gate interval"). This is simplest and matches the acceptance criteria.
  2. Lower the gate to about 60-80 ms for 0.1 steps. A continuous pinch then feels responsive, but a single mouse wheel notch (deltaY about 100) still gives one step.
  - Recommendation: option 1 as the baseline, and make the gate a named constant so it can be tuned. Do not scale the step by `deltaY`. Mouse wheels, Safari and Firefox report very different deltas, and it would break "step 0.1".
- Keep the anchor logic. After a step at 0.1 the content shifts by at most about 10% of a tile per step, so the cursor point stays within one tile easily.

**Pixel-art look at fractional zoom**
- Both the canvas draw (`ctx.imageSmoothingEnabled = false`) and the CSS (`image-rendering: pixelated`) are nearest-neighbour already. At a fractional scale, source pixels will be uneven widths (some 1 px wider). The ticket accepts this and Ming approved it (D88). The map stays sharp, with no blur.
- A real problem is that the canvas is drawn at the backing size, then the browser scales it to the CSS size. If the backing size is `round(bounds * zoom)` and the CSS size is the exact fractional value, the browser stretches the canvas by a tiny non-integer ratio. That adds a second layer of uneven pixels and, with `pixelated`, can create 1 px seams or moiré. Recommendation: make the CSS size the same whole-pixel value as the backing store (`Math.round(bounds.w * zoom)`), and draw with `ctx.scale(cw / bounds.w, ch / bounds.h)`. That keeps the draw and display 1:1.
- Whole device pixels versus CSS pixels: on a high-DPI display, a 1:1 CSS mapping is blurry-free only when `devicePixelRatio` is an integer. The ticket says "round the backing store to whole device pixels". That adds a dpr factor the code does not have today. Recommendation: stay with CSS pixels (as today) and treat dpr as a follow-up, because it is out of scope and changes sizing for every canvas.
- Rounding to the whole pixel changes the effective scale by under 0.5/bounds, which is invisible for rooms of a few hundred px or more.
- Tile edges: tile boundaries fall on fractional screen pixels at x1.1 and similar. `drawImage` with smoothing off does nearest sampling, so adjacent tiles can show a 1 px gap or overlap in places. The usual fix is to draw each op at rounded device coordinates. A test in the browser at x1.1, x1.3 and x2.7 should check this visually. If seams appear, the fix is in `paintRoom` (round op rects after scaling), not in the UI.
- Low zoom below about x1.5 makes tag text and sprite details small, but 1.0 is the existing minimum.

**Float drift**
- `1.1 + 0.1` is `1.2000000000000002`. Define one pure function in `zoom.ts` (for example `roundZoom(z) = Math.round(z * 10) / 10`) and normalise every step and clamp through it. Or store zoom as an integer in tenths (`10..40`) internally and divide when rendering. The tenths approach avoids equality problems in `a.target === state.zoom` and `includes()`, but changes more code. The `Math.round(z * 10) / 10` approach is a smaller change. Either way, tests must cover 1.1 + 0.1 = 1.2 and a full sweep from 1.0 to 4.0 for equality with literals.
- `Number.prototype.toFixed(1)` on a rounded value gives the right text.

**Canvas budget**
- `allowedZooms` should generate levels 1.0 to 4.0 in tenths and filter by `fitsCanvas(round(bounds.w * z), round(bounds.h * z))`. Use the same rounding as paint, so "allowed" and "paintable" never disagree. `fitsCanvas` uses `w * h <= 16,777,216` and `w, h <= 8192`.
- The existing doc comment "always a prefix of ZOOM_LEVELS" stays true, because area is monotonic in zoom. That matters for `clampZoom`.
- `clampZoom(requested, allowed)` returns the largest allowed level at or below `requested`. It still works, but it needs a rounded input. With fractional state, a request of 2.0 on a room whose cap is 1.8 returns 1.8, which is correct.

**Defaults per map (today)**
- Check-in map: `CHECKIN_MAP.defaultZoom = 1` (`CheckinView.tsx:15`).
- Room detail map: `RoomMapSection` `defaultZoom = 2`.
- Editor: `useState<Zoom>(2)` in `LayoutEditor.tsx:64`.
- The dev demo (`RoomMapDemo.tsx`) uses `ZOOM_LEVELS[0]`, which will not exist if the constant goes.
- Recommendation: keep the existing defaults (1.0, 2.0, 2.0), so the first view of each map does not change. If a room cannot fit 2.0, `clampZoom` already lowers it.

### Recommendations

1. **Math first (AC 1, 2, 5; test plan "unit").** In `src/lib/sprites/zoom.ts`, add `ZOOM_MIN = 1`, `ZOOM_MAX = 4`, `ZOOM_STEP = 0.1`, `roundZoom`, `zoomLevels()` and a `Zoom = number` alias. Make `allowedZooms`, `clampZoom`, `stepZoom` and `wheelZoomStep` round through `roundZoom`. Add `formatZoom(z)` returning `z.toFixed(1)` so the copy and tests share it. Remove the `ZOOM_LEVELS` constant from `layout.ts` or re-derive it, and update the demo page.
2. **Canvas sizing (AC 3).** Add one helper, `canvasSize(bounds, zoom)`, returning rounded whole pixel `{w, h}`. Use it in `paintRoom`, `paintWalkers`, `RoomMap`, `EditorCanvas`, `WalkLayer`, `SeatOverlay` and `GestureOverlay`, so the canvas, the stage and the overlays are the same size. Without this, overlays scale by the exact fraction and the canvas by the rounded one, so seats drift by up to a pixel at the far edge of big rooms. Then use the per-axis scale for `ctx.scale`.
3. **Hit testing and the editor (AC 3, 4).** Change the `Zoom` type to `number` in `tiles.ts` and `canvas-point.ts`. Add tests at 1.3, 2.7 and 3.9: pointer-to-tile at tile edges, marquee, `dragDelta`, and the anchor ratio. If recommendation 2 is adopted, the divisor should be the rounded scale, not the nominal zoom, or edge tiles will be off by one at large rooms.
4. **Controls (AC 1).** Remove `ZoomControl` buttons and use `ZoomStepper` everywhere, with one-decimal copy. Delete the `zoomControl` prop. Update the `zoomLimited` condition. Update `RoomMap.test`, `RoomMapSection.test`, `CheckinView.test` and `LayoutEditorViews.test`.
5. **Wheel (AC 1, 5).** Keep one step of 0.1 per gate interval; the gate is a named constant, and tune it only after a browser check.
6. **Spec and decisions.** Amend LAY-05 in `docs/spec-v1.md` (the ticket asks for it) with a change-log line, and check that the LAY "Visual style" text "whole numbers only" (quoted at `layout.ts:5`) and the `layout.ts` comment are updated too. Also note LAY-06 (nearest-neighbour) stays true, with the uneven-pixel caveat.
7. **Split.** Suggested: (a) math, sizing helper, copy and stepper on all three maps; (b) editor checks and tests. The ticket allows a split, but the editor changes are mostly type changes and tests, so one PR is feasible. Confirm that SIM-077 (pan) does not also edit `RoomMap`, `EditorCanvas` or `useWheelZoom`, and plan for a rebase.

### Risks

- **Canvas size mismatch** (the `canvas.width !== w` guard in `paint.ts`) shows the error state at any fractional size if sizing is not rounded; this is a regression risk for every fractional step.
- **Overlay drift:** seats, name tags and walks use `bounds * zoom`. If the canvas is rounded and they are not, they misalign by up to about a pixel, which is more visible with tags at the edge.
- **Seams** between tiles at fractional scale. Cannot confirm without a browser. This is the main visual risk, and a Playwright screenshot at x1.1, x1.3 and x2.7 is needed.
- **Float equality** in `includes`, `a.target === state.zoom` and `aria-pressed` comparisons, if any path skips `roundZoom`.
- **Merge conflicts** with SIM-077, which edits the same scroll frame, wheel hook and `RoomMap`/`EditorCanvas`. The ticket declares a dependency on SIM-077.
- **Big rooms:** at 0.1 steps the cap is more precise, so a large room can reach e.g. 2.3 instead of stopping at 2. The `zoomLimited` message and the stepper end state must handle a non-integer maximum.
- **Performance:** each step repaints the whole canvas; the first (single) paint is fine, but holding `+` or a fast pinch at 150 ms gates is about 7 repaints per second at up to 16 MP. That is probably acceptable. Consider a quick manual check on a large room.

### Open questions

1. Should the room detail and editor keep the buttons row position above the map, or move the stepper into the map corner like check-in? (Design call; not in the ticket.)
2. Should the zoom be stored per view or shared across maps? Today each map has its own state, so nothing changes, but the planner should say so.
3. Does Ming want device-pixel (dpr) rounding, as the ticket's technical note says, or CSS-pixel rounding as the code does today? I recommend CSS pixels now and dpr as a follow-up.
4. Is a faster wheel gate (60-80 ms) acceptable, or must it stay at 150 ms? The ticket wording ("per gate interval") allows either.
5. Does D88 say anything about the minimum below 1.0? The ticket says no zoom below 1x, so I assumed 1.0.
