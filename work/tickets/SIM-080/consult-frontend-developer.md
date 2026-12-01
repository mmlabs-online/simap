# Consult — frontend-developer (SIM-080, 2026-12-01)

## Findings (SIM-080 consult, read-only)

**Where the lower bound is hard-coded**
- `src/lib/sprites/zoom.ts:13` `ZOOM_MIN = 1`. `zoomLevels()` (:23) is the only user of it and takes no argument. `allowedZooms(bounds)` (:61) filters `zoomLevels()` by the canvas budget. `clampZoom` (:74) and `stepZoom` (:82) are already list-driven. `wheelZoomStep` (:96) is too, so `useWheelZoom` needs no logic change.
- `isZoomLimited` (:69) checks only the top of the list (`< ZOOM_MAX`), so it still works with a lower bound below 1.
- `allowedZooms` is called with `bounds` only in `RoomMap.tsx:143` and `EditorCanvas.tsx:104`. `ZoomStepper` defaults to `zoomLevels()` (`ZoomControl.tsx:9`). `src/app/dev/roommap/RoomMapDemo.tsx:5,11` imports `ZOOM_MIN` for its initial state.
- `clampZoom` returns `allowed[0]` when the request is below the list (:78). With the default 1.0 bound, a fit zoom of 0.4 would silently clamp to 1.0. So `RoomMap` must receive the lower bound.
- Check-in options are `CHECKIN_MAP = { defaultZoom: 1, zoomPlacement: "corner", bare: true }` (`CheckinView.tsx:15`). It is spread at `CheckinPage.tsx:203`. `CheckinView.test.tsx:12` asserts it with `toEqual`.
- Zoom state is `useState(defaultZoom)` in `RoomMapSection.tsx:51`, with no reset on room change. `RoomMapSection` stays mounted across room switches. `presenceView.roomId` (`RoomMap.tsx:52`) is the room key. `map.state` comes from a loader in CheckinPage.
- The frame is the `scrollRef` div (`RoomMap.tsx:187-193`). In `fill` mode it is `lg:flex-1 lg:min-h-0`. Below `lg` it is `max-h-[70vh]` and sized by its content. It only exists after the atlas and layout list are ready (`RoomMap.tsx:179-182` returns the status view before that).
- The layout bounds come from `list.bounds` (a `buildDrawList` result, available only after `atlas` loads). `view.layout` alone has no pixel bounds.
- Overlay alignment already uses `canvasSize` and `screenRect` for the canvas, `SeatOverlay` (`SeatOverlay.tsx:103-106`) and `WalkLayer` (:104). They take any positive zoom, so alignment holds below 1.0 without new maths. `paint.ts:105` uses `Math.max(1, Math.round(zoom))` for the line width, which is fine. Name tags are HTML (`text-caption`, fixed px), so they keep their size. The risk is `layoutTags` (`SeatOverlay.tsx:122`): seat rects shrink (e.g. 32 px at 0.1× is 3 px) while tags keep their size. Tags could collide, but `layoutTags` already handles obstacles and area. Verify visually.
- `RoomMap.test.tsx:43` and `useWheelZoom.test.ts:103,110` use `zoomLevels()` as the baseline. Keep the default signature so they pass unchanged.

## Recommendations

1. **zoom.ts (pure, tested).**
   - `zoomLevels(min = ZOOM_MIN)` loops from `Math.round(min*10)`. Add a `CHECKIN_ZOOM_MIN = 0.1` constant. Add an optional `min` to `allowedZooms(bounds, min = ZOOM_MIN)`. Do not change `ZOOM_MIN`.
   - New `fitZoom({ bounds, frame: {w, h}, min = 0.1 })`:
     - Compute `Math.floor(Math.min(frame.w / bounds.w, frame.h / bounds.h) * 10 + 1e-6) / 10`.
     - Compare against the rounded `canvasSize` so the rounded canvas fits the frame. Step down while `canvasSize(bounds, z).w > frame.w || .h > frame.h`.
     - Cap at the largest `allowedZooms(bounds, min)` value, which covers both the 4.0 cap and the canvas budget.
     - Floor at `min`.
     - Return null or `min` for a non-positive frame or bounds. Pick one and document it.
     - Tests: small room zooms in; big room goes below 1.0; wide room (width-bound); tall room (height-bound); cap at 4.0; canvas-budget cap; floor at 0.1; float noise (e.g. exact fit gives 1.0, not 0.9); a frame of 0.
   - Also test the list with a lower bound below 1.0, e.g. `zoomLevels(0.1)` has length 40 and starts at 0.1, and a budget prefix.

2. **Frame size before first paint.**
   - Use a layout effect, not `ResizeObserver` and not a post-paint `useEffect`.
   - Inside `RoomMap`, which already has `list` and `scrollRef`, hold zoom as "unset" until the first measurement. Run `useLayoutEffect` keyed on the room id (`presenceView?.roomId`) plus the first `list` for that room.
   - In it, read `scrollRef.current.clientWidth/clientHeight`, compute `fitZoom`, and call `onZoom`. React flushes a state update from a layout effect before paint, so there is no visible jump from 1.0×.
   - Catch: the frame's size depends on its content below `lg` (`max-h-[70vh]`, no flex-1). A 1.0× canvas would size the frame before measurement. Two options:
     - (a) Measure a size that does not depend on the canvas: width from the wrapper (`clientWidth`), height as the `fill` flex height at `lg`, or `0.7 * innerHeight` below `lg`.
     - (b) Render the frame first with a placeholder stage (`width:0;height:0`) and measure it. This is more robust, but test it at `lg` and at 390 px.
   - Measure `clientWidth/Height` (excludes the scrollbar, which then never appears), minus the 1 px border if using the outer box.
   - Do it once per room, not on resize (out of scope). Do not put the frame size in the dependency list of any effect that re-fits.
   - Check that `useLayoutEffect` is fine in the client-only component (it already is, `RoomMap.tsx:146`).

3. **Per-surface min zoom plumbing.**
   - Add a `minZoom?: Zoom` prop (default `ZOOM_MIN`) on `RoomMap`, and a `fitToFrame?: boolean` on `RoomMap` and `RoomMapSection`.
   - `RoomMap`: `allowedZooms(list.bounds, minZoom)`, and pass `allowed` to `ZoomStepper` and `useWheelZoom`. They already do.
   - `CHECKIN_MAP` becomes `{ zoomPlacement: "corner", bare: true, minZoom: 0.1, fitToFrame: true }`, with `defaultZoom: 1` kept as the pre-measure value. Update `CheckinView.test.tsx:12`.
   - Spec asks the lower bound to be "the lower of 1.0× and the fit zoom". Implement it as `Math.min(1, fit)`, or simply as `allowedZooms` filtered to `>= min(1, fit)`. A room that fits at 2.3 then still bottoms out at 1.0. Compute this in the layout effect and keep it in state (`floor`), not as a pure `0.1`. Do not use 0.1 as the floor on check-in. That conflicts with the acceptance criterion (the stepper stops at `min(1.0, fit)`).
   - Keep `RoomMapSection`'s `defaultZoom` default of 2 and the editor untouched, since `EditorCanvas` calls `allowedZooms(list.bounds)` with the default.

4. **Reset on room switch.** Put the fit recompute in the `RoomMap` layout effect keyed on `presenceView.roomId`. Alternatively key `RoomMap` by room id in `RoomMapSection`, which remounts and re-measures. Remounting resets scroll and the atlas hook state too, so prefer the effect. Do not depend on the layout or `seatViews` in the key. A poll refresh must not re-fit and drop the user's manual zoom. Also guard against re-running when the same room's `view` goes loading then loaded: fit when `view` first becomes non-null for a given room id. Store "fitted room id" in a ref.

5. **Overlay alignment below 1.0×.** No code change is expected. Add a test in `SeatOverlay.test.tsx` and `RoomMap.test.tsx` at 0.5 and 0.1. Check that the button boxes match `screenRect` and the tag placement and name tags keep their classes. Tell the implementer to also check that `layoutTags` with 3 px seats does not throw or overflow.

6. **Wheel and stepper.** No logic change. Pass `allowed` with the new floor. Add `useWheelZoom.test.ts` cases with `allowed = zoomLevels(0.1)`: wheel-out from 1.0 reaches 0.9, and it stops at the floor. Add a `ZoomControl` test: with `allowed` starting at 0.4, the minus button is disabled at 0.4 and the label shows "x0.4".

7. **Tests for the section.** `RoomMapSection.test.tsx`: mock `clientWidth/clientHeight` on the frame (jsdom returns 0, so define them via `Object.defineProperty` on `HTMLElement.prototype`) and assert (a) it opens at the fit zoom, (b) switching `presenceView.roomId` re-fits, (c) a prop change with the same room does not re-fit, (d) no `fitToFrame` leaves the zoom at `defaultZoom`.

## Risks
- jsdom has zero layout. With a 0 frame, `fitZoom` must fall back to `defaultZoom` or the existing tests with no `fitToFrame` break. Guard `frame.w <= 0`.
- If the frame measured at 390 px is the 70vh-capped box and its height depends on the canvas, the fit can oscillate or measure the wrong size. This is the main pre-paint risk. Verify manually on a phone-width screen.
- A fit in the layout effect changes the canvas size after the first render. The canvas paint effect (`RoomMap.tsx:146`) then repaints. The first paint at 1.0× happens in the same commit but before the browser paints, so it should be invisible. Confirm no flash in the manual pass.
- Scroll position after fit: set `scrollLeft/Top` to 0 on room change.
- `clampZoom` fallback to `allowed[0]` can mask a wrong `minZoom` silently. Cover it with a test.
- The "zoom limited" note (`RoomMap.tsx:233`) is unaffected.
- Zoom state lives in the section, but the floor and fit come from `RoomMap`. Passing `onZoom` from inside a layout effect during mount is OK, but check for a double commit under React strict mode in dev.

## Open questions
- Should the measured frame at `lg` include the corner stepper overlay area? It is absolute-positioned, so the map is likely behind it. Spec says "fits the map frame", so assume the frame box as-is.
- On check-in, if the fit is above 1.0 (small room), should the lower bound be 1.0 (as read from the acceptance criteria) or the fit zoom itself? The text says "the lower of 1.0× and the fit zoom", so 1.0. Confirm.
- Should the `/dev/roommap` demo (`RoomMapDemo.tsx`) keep `ZOOM_MIN`? Yes, it is unaffected.

Files: /home/user/simap/src/lib/sprites/zoom.ts, /home/user/simap/src/ui/roomlayout/RoomMap.tsx, /home/user/simap/src/ui/roomlayout/RoomMapSection.tsx, /home/user/simap/src/ui/roomlayout/ZoomControl.tsx, /home/user/simap/src/ui/roomlayout/useWheelZoom.ts, /home/user/simap/src/ui/checkin/CheckinView.tsx, /home/user/simap/src/ui/checkin/CheckinPage.tsx, /home/user/simap/src/ui/roomlayout/SeatOverlay.tsx.
