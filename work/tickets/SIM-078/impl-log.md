## Attempt 1 — 2026-11-30

### Files touched
All files in the plan's table, each as described there (math in `src/lib/sprites/zoom.ts` + `layout.ts`; `canvas-point.ts` snap-aware `canvasCell`; `paint.ts` device-space drawing at `screenRect`; `ZoomControl.tsx` (stepper only), `copy/roomlayout.ts`, `RoomMap*.tsx`, `CheckinView.tsx`, `EditorCanvas.tsx` (stepper header row), `EditorToolbar.tsx`, `LayoutEditor.tsx`, `GestureOverlay.tsx`, `SeatOverlay.tsx`, `WalkLayer.tsx`, `useWheelZoom.ts` (comment), `RoomMapDemo.tsx`, `docs/spec-v1.md` (Visual style, LAY-05, change log); plus their tests.
Small deviations inside plan files:
- `clampZoom` floors to the tenth (with 1e-6 tolerance) instead of `roundZoom`, so 1.25 -> 1.2 as the plan's test says (round would give 1.3).
- `paintRoom` does not call `setTransform` (a resize resets the context; keeps smoothing-off as the first call).
- `src/ui/roomlayout/index.ts` re-exported `ZoomControl`; now exports `ZoomStepper`.

### Tests added / changed
- `zoom.test.ts`: zoomLevels, roundZoom, allowedZooms (2048² stops 2.0, 2400² stops 1.7, prefix, fits rounded), isZoomLimited, canvasSize, screenRect (shared edges at 1.1/1.3/2.7, negative origin, integer zoom), formatZoom, clampZoom, stepZoom (ends, unrounded 1.2000000000000002), wheelZoomStep, anchorScroll fractional (1.2->1.3, 2.6->2.7).
- `canvas-point.test.ts › canvasCell at a fractional zoom` (1.1, 1.3, 2.7, 3.3; bounds 0 and -40); `tiles.test.ts › fractional zoom`.
- `paint.test.ts`: device-space dests / no scale+translate at 1.3, sizes at 1.1/1.3/2.7, zoom 3 same pixels, placeholder lineWidth, paintWalkers at 1.3; existing dest expectations updated to `screenRect`.
- `useWheelZoom.test.ts › fractional`; `RoomMap.test.tsx › ZoomStepper` (x1.0, x1.3, ends at 2.3); `SeatOverlay.test.tsx` zoom 1.3 box; `LayoutEditorViews.test.tsx` GestureOverlay at 2.7 and "toolbar has no zoom group"; `RoomMapSection.test.tsx`, `CheckinView.test.tsx` (`zoomPlacement`); `placement.test.ts` (ZOOM_LEVELS test removed).

### Checks (actual output summary)
- typecheck: `pnpm typecheck && pnpm check:layers` pass; "check-layers: 1047 files, no violations".
- format:check: "All matched files use the correct format."
- test: "Test Files 406 passed | 1 skipped (407); Tests 4081 passed | 7 skipped (4088)".
- build: "Compiled successfully".
- test:db: not run (no schema / DB change).

### Browser check (Playwright, Chromium, vite harness of the real CheckinView/RoomMapSection, SeatsPage, LayoutEditorPage with mocked /api; no DB, `pnpm dev` not used)
- Stepping from x1.0 on all three maps: labels x1.0, x1.1, x1.2, x1.3, x1.4, x1.5 (check-in, room page, editor); canvas 960x640 at x1.0, 1440x960 at x1.5. `-` disabled at x1.0. Ctrl + wheel one notch: x1.5 -> x1.6, back down -> x1.5 (all three). `+` disabled at x4.0 (3840x2560) on all three.
- Canvas CSS size equals backing size at 1.1 (1056x704), 1.3 (1248x832), 2.7 (2592x1728). Screenshots at x1.1, x1.3, x2.7 on all three maps: sharp, no blur, no tile seams seen in the check-in and room x1.3 / x2.7 shots I viewed (the others were not viewed).
- Seat click at x1.3: check-in -> the seat C302-01 reported to `onSelect`; room page -> the seat drawer for C302-01 opened (harness mock has no seat detail, so it shows "Seat not found", the code is right). Stepper above the map on the room page, in the corner on check-in. Seat button 83x41 at x1.3 (= 64x31.5 room px).
- Editor at x2.7: for 8 tiles across, the place ghost always contains the pointer; the pixel just left of a ghost edge gives the previous tile (292..379, width 87) and the edge pixel the same tile (379, width 86). Placed an item (ghost 724,498,87x86 == the new selection outline), placed a second, dragged the first by one tile (drag ghost and result at x 811 = 724 + 87), marquee over two placed items + plant selected 3 items (marquee-item count 3). No page errors.
- Not done: walk-in alignment at x1.3 (harness has no presence data), ctrl+wheel anchor check over a far seat, large-room "zoom limited" note, name tags. These are covered by unit tests only (paintWalkers 1.3, anchorScroll fractional, allowedZooms, SeatOverlay).

### Out-of-plan files
- `src/ui/auth/SignInScene.test.ts`, `src/ui/auth/SmallWorld.test.tsx` — each asserted the removed `ctx.scale(1, 1)` call from `paintRoom`; dropped that one assertion line (canvas size and smoothing-first assertions kept).

### Follow-ups (noticed, not done)
- Wheel gate tuning (150 ms may feel slow for 30 steps) and press-and-hold on the stepper.
- dpr-aware backing store (device pixels instead of CSS pixels).
- The `/dev/roommap` and the live `pnpm dev` + DB browser check (docker/DB) were not run; the harness check above replaces them.

### Scope self-check
- Could the diff be smaller? No; about half is tests.
- Diff size: +548 / -244 lines (before this log) across 32 files.
