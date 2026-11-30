Status: READY

# Plan — SIM-078: Zoom the room maps in 0.1 steps instead of fixed 1x–4x levels

## Scope summary
- `work/decisions.md` D88 (2026-11-30): "Room map zoom is continuous in steps of 0.1 (x1.0 → x1.1 → …), range 1.0–4.0
  capped by the canvas budget, on the check-in map, the room detail map and the layout editor; every map uses the
  `- x1.0 +` stepper (the 1x–4x buttons go). Drawing stays nearest-neighbour (no blur), so at a non-integer zoom some
  source pixels draw one screen pixel wider than others. Amends spec LAY-05 ("zoom 2×/3×/4×"). (SIM-078, M-100)"
- `docs/spec-v1.md` LAY-05 (line 468-469): "… multi-select and move a group by whole tiles, zoom 2×/3×/4× and pan …"
  — amended by this ticket.
- `docs/spec-v1.md` LAY "Visual style of rooms" (line 425-426): "Sprites scale by whole numbers only (2×, 3×, 4×,
  `image-rendering: pixelated`)." — contradicts D88; amended by this ticket.
- `docs/spec-v1.md` LAY-06 (line 479-480): "a custom image is drawn 1:1 in room pixels with nearest-neighbour zoom" —
  stays true (nearest-neighbour), with the D88 uneven-pixel caveat.
- Ticket scope: "Zoom math (step, clamp, round to one decimal) is pure, in `src/lib/sprites/zoom.ts`, with unit tests";
  "Ctrl/Cmd + wheel and trackpad pinch (SIM-076) step 0.1 per gate interval; the cursor anchor keeps working";
  "Drawing stays nearest-neighbour (no blur); seat overlays, name tags, walks, hit testing and the editor's tile
  snapping use the fractional zoom correctly"; technical note "round the backing store to whole … pixels".
- Out of scope (ticket): smooth scaling, zoom below 1x, touch pinch on phones, drag to pan (SIM-077, merged).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | On all three maps, `+` / `-` and Ctrl + wheel change the zoom by 0.1 (x1 → x1.1 → x1.2 …), the control shows one decimal; the ends are disabled / do nothing. | Unit: `zoom.test.ts › zoomLevels / stepZoom / wheelZoomStep` (0.1 steps, no drift, null at ends); `useWheelZoom.test.ts › fractional` (handler steps 1.2 → 1.3, nothing at the cap); `RoomMap.test.tsx › ZoomStepper` (`x1.0`, `x1.3`, ends disabled). `LayoutEditorViews.test.tsx` shows the toolbar no longer renders a zoom group; `RoomMapSection.test.tsx` / `CheckinView.test.tsx` show placement props. Browser check (Playwright, `pnpm dev`): on the check-in map (`/`), a room page (`/rooms/<code>`) and its editor, press `+` five times from x1.0 and read x1.1 … x1.5; Ctrl + wheel one notch moves 0.1; at x1.0 `-` is disabled; at the cap `+` is disabled. |
| 2 | The zoom never goes over the canvas budget for the room (a large room stops earlier). | Unit: `zoom.test.ts › allowedZooms` (2048 × 2048 px stops at 2.0; a 2400 × 2400 px room stops at a fractional cap; every allowed level fits with the rounded size; prefix property); `isZoomLimited` (true when the cap < 4.0). `paint.test.ts › refuses over the cap` stays green. |
| 3 | At any fractional zoom the map stays sharp (nearest-neighbour); seats, overlays, name tags, walks line up with the tiles; clicking a seat opens the right seat. | Unit: `zoom.test.ts › canvasSize / screenRect` (whole pixels, adjacent tiles share edges, no gaps); `paint.test.ts › fractional zoom` (paintRoom returns true at 1.1/1.3/2.7, canvas size = `canvasSize`, every drawImage/fillRect dest is whole pixels equal to `screenRect`, smoothing off; integer zoom output unchanged); `paintWalkers` at 1.3; `SeatOverlay.test.tsx › fractional` (seat button box = `screenRect`). Browser check: screenshots at x1.1, x1.3, x2.7 on the check-in map show no blur and no tile seams; at x1.3 click a seat → the right seat detail / check-in popup opens; name tags sit over their seats; a walk-in at x1.3 lines up. |
| 4 | In the editor, placing, moving, marquee and tile snapping land on the right tile at a fractional zoom. | Unit: `canvas-point.test.ts › fractional` (every edge pixel at 1.1, 1.3, 2.7, 3.3 maps to the tile whose painted pixels contain it, also with negative bounds); `tiles.test.ts › fractional` (pointToTile/dragDelta at 1.1, 2.7). `LayoutEditorViews.test.tsx › GestureOverlay at 2.7` (ghost/marquee boxes = `screenRect`). Browser check: editor at x2.7, place an item, move it, marquee two items; each lands on the hovered tile. |
| 5 | The point under the cursor stays under it after a wheel zoom (within one tile). | Unit: `zoom.test.ts › anchorScroll fractional` (1.2 → 1.3 and 2.6 → 2.7: the content point under the pointer moves < 1 px against the rounded layout, far below one tile); `useWheelZoom.test.ts › fractional` (anchor recorded with `from` 1.2, `to` 1.3, `target === 1.3`). Browser check: Ctrl + wheel over a seat at the far corner, the seat stays under the cursor. |

## Ming verification after merge
- A real trackpad pinch on macOS (Safari and Chrome): one pinch steps 0.1 per 150 ms; Ming judges whether that feels too slow (tuning is a follow-up, see Assumptions).
- Visual feel of uneven pixel widths at non-integer zoom on his own display (accepted by D88; Ming confirms it is acceptable in practice).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/layout.ts` | Lines 5-7: remove `ZOOM_LEVELS`; `export type Zoom = number` with a comment "1.0–4.0 in tenths, always a value from `zoomLevels()` / `roundZoom` (D88)". | The closed 1–4 union and "whole numbers only" comment are wrong under D88. Keeping the alias here avoids touching every `import type { Zoom }`. | No |
| `src/lib/sprites/zoom.ts` | Add `ZOOM_MIN = 1`, `ZOOM_MAX = 4`, `ZOOM_STEP = 0.1`, `roundZoom`, `zoomLevels()` (built from integer tenths `t / 10`, t = 10..40), `canvasSize(bounds, zoom)`, `screenEdge`, `screenRect(rect, bounds, zoom)`, `isZoomLimited(allowed)`, `formatZoom(z)` (`toFixed(1)`). `allowedZooms` (line 13) filters `zoomLevels()` by `fitsCanvas` of the **rounded** size. `clampZoom` / `stepZoom` (lines 18-32) round their input with `roundZoom`. Update doc comments (lines 12, 34). | Pure zoom math (ticket scope, CLAUDE.md "pure logic first"). | No |
| `src/lib/sprites/zoom.test.ts` | Rewrite level-based cases for tenths; add the tests listed below. | R5. | No |
| `src/lib/sprites/placement.test.ts` | Lines 5, 58-60: drop the `ZOOM_LEVELS is 1, 2, 3, 4` test (moved to `zoom.test.ts › zoomLevels`). | Constant removed. | No |
| `src/lib/layout-editor/canvas-point.ts` | `canvasCell` (lines 9-14): after the floor estimate, correct by one tile against the snapped painted edges (`screenEdge`), so a pixel maps to the tile whose painted pixels contain it. Doc comment. | AC 4: hit testing must match the rounded painting at a fractional zoom; unchanged result at integer zooms. | No |
| `src/lib/layout-editor/canvas-point.test.ts` | Add fractional edge-grid tests. | R5, AC 4. | No |
| `src/lib/layout-editor/tiles.test.ts` | Add fractional `pointToTile` / `dragDelta` cases (`tiles.ts` itself needs no change: `Zoom` becomes `number`). | Ticket test plan "pointer-to-tile at fractional zoom". | No |
| `src/ui/roomlayout/paint.ts` | `paintRoom` (lines 56-117) and `paintWalkers` (143-172): size the canvas with `canvasSize`; drop `ctx.scale`/`ctx.translate`; draw every op in device space at `screenRect` (frames via the 9-argument `drawImage`, fills, images); placeholder stroke in device space with `lineWidth = max(1, round(zoom))` inset by half the line width. `drawFrameOp` takes `bounds` and `zoom`. Update the "integer zoom" doc comment. | AC 3: today a fractional `bounds.w * zoom` is truncated by the canvas and `canvas.width !== w` turns the map into the error view (`paint.ts:71`, `:157`); snapped device rects give whole-pixel edges with no seams or antialiased fill edges. | No |
| `src/ui/roomlayout/paint.test.ts` | Update `scale`/`translate` expectations (lines 60-79, ~246) to device-space dest rects; add fractional cases. | R5. | No |
| `src/ui/roomlayout/ZoomControl.tsx` | Remove `ZoomControl` (lines 8-27). `ZoomStepper`: default `allowed = zoomLevels()`, label via copy (one decimal), span `min-w-12 tabular-nums`. Doc comment `- x1.0 +`. | D88: "the 1x–4x buttons go". | No |
| `src/ui/copy/roomlayout.ts` | Line 39: remove `zoomOption`. Line 44: `zoomStepLevel: (z) => \`x${formatZoom(z)}\``. | UI copy (D36); one decimal. | No |
| `src/ui/roomlayout/RoomMap.tsx` | Imports (lines 6-13, 30): no `ZOOM_LEVELS`/`ZoomControl`. Prop `zoomControl?: "buttons" \| "stepper"` (lines 80-81, 96) → `zoomPlacement?: "above" \| "corner"` (default `"above"`). Lines 185-186: `canvasSize(list.bounds, effective)` for stage and canvas style. Line 234: `ZoomStepper` above the map instead of `ZoomControl`. Line 235: `isZoomLimited(allowed)`. Line 187/194/240: `corner` replaces `stepper`. | AC 1-3 on check-in and room detail. | No |
| `src/ui/roomlayout/RoomMapSection.tsx` | Lines 31-32, 48, 83: rename the pass-through prop to `zoomPlacement` (`"above"` default). | Follows RoomMap. | No |
| `src/ui/checkin/CheckinView.tsx` | Line 15: `CHECKIN_MAP = { defaultZoom: 1, zoomPlacement: "corner", bare: true }`. | Follows RoomMap; check-in keeps the corner stepper. | No |
| `src/ui/roomlayout/EditorCanvas.tsx` | Line 24: drop `ZOOM_LEVELS`. Lines 180-181: `canvasSize`. Lines 254-258: a header row with `ZoomStepper zoom={effective} allowed={allowed} onZoom={onZoom}` and the `isZoomLimited` note. Lines 290-295 and 306-311: place ghost and selection boxes via `screenRect`. | AC 1, 3, 4 in the editor; the stepper must see the budget (`allowed`), which only the canvas knows. | No |
| `src/ui/roomlayout/EditorToolbar.tsx` | Remove `zoom` / `onZoom` props and the `ZoomControl` (lines 1, 5, 15, 19, 39); doc comment line 22. | The zoom control moves to the canvas header (see Assumptions). | No |
| `src/ui/roomlayout/LayoutEditor.tsx` | Lines 198, 202: stop passing zoom to the toolbar. Line 64 keeps `useState<Zoom>(2)`. | Follows EditorToolbar. | No |
| `src/ui/roomlayout/GestureOverlay.tsx` | Lines 16-21: `style` via `screenRect`. | Ghost/marquee line up with the snapped tiles (AC 4). | No |
| `src/ui/roomlayout/SeatOverlay.tsx` | Lines 102-111: seat box via `screenRect`, `widthPx` / `area` via `canvasSize`. | Seat buttons and tags line up with the painted seats (AC 3). | No |
| `src/ui/roomlayout/WalkLayer.tsx` | Lines 103-104: CSS size via `canvasSize`. | Walk canvas CSS size = backing size, no browser rescale (AC 3). | No |
| `src/ui/roomlayout/useWheelZoom.ts` | Doc comment only (lines 36-37: "steps one 0.1 level"). No logic change: values come from the same `allowed` array, so `a.target === state.zoom` (line 107) compares identical doubles. | Accuracy of the comment. | No |
| `src/ui/roomlayout/useWheelZoom.test.ts` | Add fractional handler cases. | R5, AC 1, 5. | No |
| `src/ui/roomlayout/RoomMap.test.tsx` | Remove the `ZoomControl` describe (lines 41-62); `ZoomStepper` cases with fractional values and `x1.0` (lines 64-80). | Component removed; R5. | No |
| `src/ui/roomlayout/RoomMapSection.test.tsx` | Lines 8-14, 103-124: `zoomPlacement` instead of `zoomControl`. | Prop rename. | No |
| `src/ui/checkin/CheckinView.test.tsx` | Line 11-12: expect `zoomPlacement: "corner"`. | Prop rename. | No |
| `src/ui/roomlayout/LayoutEditorViews.test.tsx` | Lines 98-113: drop `zoom`/`onZoom` from the toolbar helper, assert no zoom group in the toolbar; line ~324: add a GestureOverlay case at 2.7. | Toolbar props removed; R5. | No |
| `src/ui/roomlayout/SeatOverlay.test.tsx` | Add a fractional-zoom box test (render helper line 32 already takes `zoom`). | R5, AC 3. | No |
| `src/app/dev/roommap/RoomMapDemo.tsx` | Lines 4, 10: `useState<Zoom>(ZOOM_MIN)` from `@/lib/sprites/zoom`. | `ZOOM_LEVELS` removed. | No |
| `docs/spec-v1.md` | Line 425-426 "Visual style": replace "Sprites scale by whole numbers only (2×, 3×, 4×, …)" with "The map zooms from 1.0× to 4.0× in 0.1 steps, capped by the canvas budget, nearest-neighbour (`image-rendering: pixelated`); at a non-integer zoom some source pixels draw one screen pixel wider than others (D88)." Line 468-469 LAY-05: "zoom 2×/3×/4×" → "zoom 1.0×–4.0× in 0.1 steps with a `- x1.0 +` stepper and Ctrl/Cmd + wheel (D88)". Line 1043-1045: new top change-log row `2026-11-30 | D88 (SIM-078): room map zoom in 0.1 steps, 1.0–4.0 capped by the canvas budget, stepper on every map (the 1x–4x buttons go), nearest-neighbour with uneven pixel widths at non-integer zoom. LAY "Visual style" and LAY-05 amended.` | Ticket "Notes from Ming": "This ticket also amends LAY-05 … with a change-log line"; CLAUDE.md "spec wins; flag the conflict". | No |

No High path is touched (`.claude/loop.config.md` → High paths).

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/sprites/zoom.test.ts › zoomLevels is 1.0 to 4.0 in 31 tenths, each equal to its literal (1.1, 1.2, 2.7, 3.3)` | No float drift by construction. |
| `zoom.test.ts › roundZoom: 1.1 + 0.1 === 1.2, 0.1 * 3 + 1 → 1.3, 2.6999999 → 2.7` | Rounding. |
| `zoom.test.ts › stepZoom steps 0.1 up and down (1.0 → 1.1, 1.2 → 1.1), null below 1.0 and at the cap, works from an unrounded 1.2000000000000002` | Step + ends (AC 1). |
| `zoom.test.ts › wheelZoomStep: up from 1.2 → 1.3, down → 1.1, null at 4.0 / at a fractional cap / for deltaY 0 / NaN` | Wheel step (AC 1). |
| `zoom.test.ts › clampZoom: 2 with cap 1.8 → 1.8; 2.0 kept; 1.25 → 1.2; [] → null` | Clamp. |
| `zoom.test.ts › allowedZooms: 20 × 15 tile room allows all 31; 2048 × 2048 px stops at 2.0; 2400 × 2400 px stops at 1.7; 2048 × 32 px strip limited by the side cap; 4096 × 4097 allows none; result is a prefix of zoomLevels; every level satisfies fitsCanvas(canvasSize)` | Budget (AC 2); existing cases kept. |
| `zoom.test.ts › isZoomLimited: false for all 31, true for a cap of 2.3, true for []` | Limited note at a non-integer cap. |
| `zoom.test.ts › canvasSize rounds to whole pixels (bounds 330 × 260 at 1.1 → 363 × 286; at 1.3 → 429 × 338) and equals bounds * z at integer zoom` | Backing store size (AC 3). |
| `zoom.test.ts › screenRect: whole pixels; adjacent 32 px tiles at 1.1/1.3/2.7 share edges (right of tile n == left of tile n+1, no gap/overlap); the last tile ends at canvasSize; negative bounds origin; integer zoom == (x - bx) * z` | Seams and overlay alignment (AC 3). |
| `zoom.test.ts › formatZoom: 1 → "1.0", 1.3 → "1.3", 4 → "4.0"` | Display. |
| `zoom.test.ts › anchorScroll fractional: from 1.2 to 1.3 and 2.6 to 2.7, the content point under the pointer differs by < 1 px from its rounded layout position` | Anchor (AC 5). |
| `src/lib/layout-editor/canvas-point.test.ts › canvasCell at 1.1, 1.3, 2.7, 3.3: for every tile edge, the pixel just left of screenEdge maps to tile n-1 and the edge pixel to tile n, with bounds x 0 and -40; integer-zoom cases unchanged` | Editor hit testing (AC 4). |
| `src/lib/layout-editor/tiles.test.ts › pointToTile and dragDelta at 1.1 and 2.7 (35.2 / 86.4 px per tile)` | Ticket test plan. |
| `src/ui/roomlayout/paint.test.ts › paintRoom at 1.1, 1.3, 2.7 returns true, canvas size == canvasSize, smoothing off first` | The error-view bug at fractional sizes (AC 3). |
| `paint.test.ts › paintRoom draws every frame/fill at whole-pixel dest rects equal to screenRect at 1.3; no scale/translate call` | Sharp edges (AC 3). |
| `paint.test.ts › paintRoom at zoom 3 issues the same dest pixels as before ((x - bx) * 3)` | No regression at integer zoom. |
| `paint.test.ts › placeholder stroke lineWidth is round(zoom) (3 at 3, 1 at 1.3) and inset by half` | Placeholder look. |
| `paint.test.ts › paintWalkers at 1.3: canvas size == canvasSize, resized once, frames at screenRect, per-walker alpha` (replaces the scale/translate expectation near line 246) | Walk layer (AC 3). |
| `src/ui/roomlayout/useWheelZoom.test.ts › fractional: ctrl wheel up at 1.2 calls onZoom(1.3) and records anchor {from: 1.2, target: 1.3}; at the cap (allowed up to 2.3) nothing steps but the page zoom is prevented` | Handler level (AC 1, 5). |
| `src/ui/roomlayout/RoomMap.test.tsx › ZoomStepper shows x1.0 at 1 and x1.3 at 1.3; minus disabled at 1.0; plus disabled at the last allowed (2.3); both enabled in between` | Control (AC 1). |
| `src/ui/roomlayout/SeatOverlay.test.tsx › at zoom 1.3 the seat button left/top/width/height equal screenRect (whole px)` | Seat click target lines up (AC 3). |
| `src/ui/roomlayout/LayoutEditorViews.test.tsx › GestureOverlay at 2.7 places ghost and marquee boxes at screenRect` | Editor ghost (AC 4). |
| `LayoutEditorViews.test.tsx › toolbar has no zoom group` | Control moved. |
| `RoomMapSection.test.tsx` / `CheckinView.test.tsx` updated defaults (`zoomPlacement` "above" / "corner") | Prop rename. |

Vitest runs in `node` with no DOM library and none is added (D2): every test above is a pure function, a handler
with fake frames/canvases (existing `fakeCanvas` proxy in `paint.test.ts`, `createWheelHandler` fakes in
`useWheelZoom.test.ts`) or `renderToStaticMarkup`. Click, wheel, layout and seams are checked in the browser at review.

**Browser check at review (Playwright, recorded in review.md):** `docker compose -f compose.dev.yml up -d`,
`pnpm migrate`, `pnpm seed:dev`, `pnpm dev:token`, `pnpm dev`. Then:
1. Check-in map (`/`): step x1.0 → x1.5 with `+` (label each step), Ctrl + wheel one notch up/down; screenshot at x1.1,
   x1.3, x2.7 (no blur, no seams, tags over seats); at x1.3 click a seat → the right seat's popup.
2. Room page (`/rooms/<code>`): stepper above the map, same stepping, `-` disabled at x1.0; click a seat at x1.3.
3. Editor (`/rooms/<code>/edit` or the app's editor route): set x2.7; place an item on the hovered tile, drag it one
   tile, marquee two items; each lands on the hovered tile.
4. Optional large-room check (seeded or `/dev/roommap`): `+` stops before 4.0 and the "zoom limited" note shows.

## Approach
1. **Math (`zoom.ts`, `layout.ts`).** `Zoom = number`. Levels are `t / 10` for integer t, so every level is the same
   double as its literal and `===` comparisons in `useWheelZoom` stay safe; every external input goes through
   `roundZoom`. `canvasSize(bounds, z) = { w: Math.round(bounds.w * z), h: Math.round(bounds.h * z) }`.
   `screenEdge(px, origin, z) = Math.round((px - origin) * z)`; `screenRect({x,y,w,h}, bounds, z)` = left/top from
   `screenEdge` of the start, width/height = `screenEdge(end) - screenEdge(start)`, so neighbours share an edge and the
   last edge equals `canvasSize`. `allowedZooms` filters `zoomLevels()` with `fitsCanvas(canvasSize(...))`, the same
   rounding as paint, so "allowed" and "paintable" cannot disagree. `stepZoom`/`wheelZoomStep` keep their list logic.
   Tests first.
2. **Painter (`paint.ts`).** Size with `canvasSize`, `setTransform(1,0,0,1,0,0)`, smoothing off, then each op at its
   `screenRect`: frames as `drawImage(img, fx, fy, fw, fh, d.left, d.top, d.width, d.height)` with the op box
   `{op.x, op.y, frame.w, frame.h}`; fills with `fillRect(d…)`; images keep the `smoothFor` downscale path (D68,
   room-pixel comparison, unchanged). At integer zoom this produces the same pixels as today.
3. **Hit testing (`canvas-point.ts`).** `canvasCell` estimates `floor((o / z + bx) / TILE)` then moves one tile down if
   `o < screenEdge(t * TILE, bx, z)` or up if `o >= screenEdge((t + 1) * TILE, bx, z)` (snap error < 0.5 px, tiles
   ≥ 32 px, so one correction is enough). All editor gestures (place, drag, marquee) take `cell` from `canvasCell`
   (`pointer-gesture.ts:12`), so they inherit it.
4. **Views.** `RoomMap`, `EditorCanvas`, `WalkLayer`, `SeatOverlay`, `GestureOverlay` and the editor ghost/selection
   boxes use `canvasSize` / `screenRect`, so canvas CSS size == backing store (no browser rescale) and overlays sit on
   the snapped tiles. `ZoomStepper` everywhere: room detail above the map, check-in in the corner (`zoomPlacement`),
   editor in a header row of `EditorCanvas`. `isZoomLimited` replaces `allowed.length < ZOOM_LEVELS.length`.
5. **Copy and spec.** `x${formatZoom(z)}`; remove `zoomOption`. Amend `docs/spec-v1.md` Visual style, LAY-05 and the
   change log citing D88.
6. Run Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

CLAUDE.md rules: R1 — new code is pure `src/lib/sprites/zoom.ts` (lib → lib) and `src/ui/**` (ui → lib); no server
code; `pnpm check:layers` enforces it. R3 — no config. R4 — the files above only; the wheel-gate tuning, dpr scaling,
press-and-hold and presets go to follow-ups. R5 — tests above. D36 — copy in `src/ui/copy/roomlayout.ts`. R2/R6/R7 —
not touched (no schema, no API).

## Specialist input used
- frontend-developer F2 / ux-architect "Canvas size" (fractional `canvas.width` truncation → error view): **adopted**, `canvasSize` everywhere.
- ux-architect "CSS size = backing store, 1:1": **adopted**; refined: instead of `ctx.scale(cw / bounds.w, …)`, every op draws at a snapped device rect (`screenRect`), which also removes seams and antialiased fill edges (frontend F3 mitigation, adopted).
- frontend F4 / ux "Editor math" (float edges, round ghost): **adopted**, snap-aware `canvasCell` and `screenRect` for ghosts; ux recommendation 3 ("divisor should be the rounded scale") met by correcting against the snapped edges.
- Both: `Zoom = number`, `roundZoom`, `zoomLevels()` from tenths, `formatZoom`: **adopted**. Storing tenths as integers: **rejected** (larger change; tenths-built doubles are equality-safe).
- Both: `allowedZooms` with the same rounding as paint, prefix property: **adopted**.
- Both: replace `ZoomControl` with `ZoomStepper`, drop the `zoomControl` variant: **adopted** as a placement prop (`above`/`corner`); ux `min-w-12 tabular-nums`: **adopted**.
- `isZoomLimited` as "max allowed < 4.0" (ux): **adopted**.
- Wheel gate 150 ms kept, named constant (ux option 1): **adopted**; 60–80 ms gate or delta scaling: **deferred** to a follow-up.
- dpr (device-pixel) rounding (ux Q3): **deferred**; CSS pixels as today.
- Debounce the `aria-live` readout (frontend risk): **rejected** for now; one polite announcement per 150 ms step is acceptable.
- Frontend "no Playwright, use jsdom": **rejected** — no DOM library may be added (D2); pure/handler tests plus a Playwright browser check at review.
- Consult was written before SIM-077 merged; current `RoomMap.tsx`, `EditorCanvas.tsx`, `useWheelZoom.ts` (with `canStep`) and `useDragPan.ts` were re-read; no SIM-077 logic changes here (drag-pan works on scroll offsets, which are zoom-independent).

## Assumptions
- **Display at whole levels is `x1.0` / `x2.0`** (D88 writes "`- x1.0 +`"; frontend Q1).
- **Defaults unchanged** (frontend Q5, ux "Defaults per map"): check-in 1.0, room detail 2.0, editor 2.0; each map keeps its own zoom state (ux Q2), as today.
- **Placement** (ux Q1): room detail keeps the control above the map (where the buttons were); check-in keeps the corner stepper; in the editor the stepper moves from the toolbar to a header row directly above the canvas, next to the "zoom limited" note. Reason: the stepper must know `allowed` (the budget) and the effective zoom, which only `EditorCanvas` computes; today's toolbar `ZoomControl` gets neither (`EditorToolbar.tsx:39`), so 1x–4x buttons were enabled even when the canvas clamped. A corner stepper in the editor would cover tiles the Admin places on.
- **No presets, no press-and-hold** (frontend Q2): D88 says "every map uses the stepper (the 1x–4x buttons go)". 30 presses / 30 wheel notches from 1.0 to 4.0 is accepted; press-and-hold is a follow-up.
- **Wheel gate stays 150 ms** (frontend Q3, ux Q4): the ticket says "step 0.1 per gate interval"; Ming checks the pinch feel after merge (see Ming verification); tuning is a follow-up.
- **Minimum is 1.0** (ux Q5): ticket out of scope "zoom below 1x".
- **CSS pixels, not device pixels** (ux Q3, ticket technical note "whole device pixels"): the code has no dpr factor today; on an integer-dpr display whole CSS pixels are whole device pixels. dpr-aware backing stores are a follow-up.
- Overlay rects and canvas use the same `screenRect`; name-tag layout keeps its existing logic on top of the seat rect.
- `pointToTile` / `dragDelta` (`tiles.ts`) are only used by tests; they get fractional tests but no snap correction.
- Anchor uses the nominal `from`/`to` zoom; the rounded layout differs by < 1 px, inside the AC's "within one tile".
- Hotspots: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` on the board (`work/backlog.md`); SIM-077 is merged, so no rebase is expected.
- Size: about 500 changed lines, roughly half of them tests. Slightly over the ~400 guide; kept as one PR (see Split proposal).

## Blocking questions
None.

## Split proposal
None — one PR. Reason: the split the ticket suggests (math + map views, then the editor) does not give a clean
intermediate state. `paintRoom`, `allowedZooms` and `useWheelZoom` are shared by all three maps, so once slice A makes
zoom fractional, the editor's Ctrl + wheel already steps 0.1 and paints at fractional sizes; its hit testing
(`canvasCell`), ghosts (`GestureOverlay`) and toolbar control would have to be fixed in the same slice anyway, or main
ships an editor that misplaces items and shows 1x–4x buttons with none pressed at x1.3. The editor-only remainder
(`EditorCanvas` header, `EditorToolbar`, `LayoutEditor`, two test files) is under 100 lines and not worth a second
review cycle. Both consultants rate one PR as feasible.
