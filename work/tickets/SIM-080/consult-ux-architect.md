# Consult — ux-architect (SIM-080, 2026-12-01)

**Consult (UX/architecture) SIM-080.** I read the ticket, PRE-01 and D91, and the code in RoomMapSection, RoomMap and zoom.ts. I did not open CheckinPage, SeatOverlay, ZoomControl internals or the tests.

**Findings**
- The frame is the `scrollRef` div in `RoomMap.tsx`. It only exists after the atlas and draw list are ready. Before that, `RoomMap` shows `RoomMapStatus` "loading". `RoomMapSection` owns `zoom` via `useState(defaultZoom)`, one level above the frame, and it never resets on a room switch.
- `allowedZooms(bounds)` is built from `zoomLevels()` (1.0 to 4.0) and filtered by the canvas budget. `clampZoom(zoom, allowed)` already snaps the requested zoom, so an open zoom below 1.0 is not allowed until the lower bound is per-surface (matches the ticket note).
- At 390 px the check-in frame has `max-h-[70vh]` (no `lg:` fill). The frame height is therefore content-driven, up to 70vh, and not a fixed box. The fit height is measured against a frame whose height depends on the map. The fit zoom must use a defined height, or it will be circular.
- "Who's here" sits below the map at 390 px, so that page scrolls. On desktop (`lg:flex-1`) the frame height is fixed by the layout.

**Recommendations**
1. **No jump on load.** Measure the frame once, before the first paint at the final zoom. Do not mount `RoomMap` at 1.0 and then correct it.
   - Hold the "loading" status until both the draw-list bounds and the frame size are known.
   - Measure with a `useLayoutEffect` or ResizeObserver read on a stable wrapper that exists during loading, for example the always-rendered Card body or a placeholder frame. Do not measure the scroll div that only appears after load.
   - Use the first-show measurement only, with no resize listener (D91). Store the chosen fit zoom in state keyed by room, so a later resize cannot change it.
2. **Room switch.** Reset by remounting: give `RoomMapSection` or its inner map `key={roomId}`. That recomputes the fit zoom on the new room's first show and clears scroll position, pan state and any stale zoom together. It is simpler and safer than an effect that watches the room.
   - Re-measure on the switch (spec says "again on every room switch").
   - Keep the previous room's map out of view during the switch, or the old zoom flashes for one frame. The "loading" state already covers this if the key change also resets the frame.
3. **Stepper below 1.0.**
   - Make the lower bound a per-surface option: `zoomLevels(min)` and `allowedZooms(bounds, min)`. The `RoomMap` and `ZoomControl` defaults stay 1.0, so `/rooms/<code>` and the editor are unchanged.
   - The check-in minimum is `min(1.0, fit)`, floored at 0.1.
   - The fit zoom is already ≤ the cap, so it lies inside `allowed`. Keep the cap check so a map the canvas budget cuts off cannot open on a level outside `allowed`.
   - The stepper label `x0.5` already works through `formatZoom`. The down button disables at the lower bound.
   - Do not add a "fit" or reset button. That is not in D91 (see Open questions).
4. **Readability and click targets below 1.0.**
   - D91 keeps name tags at normal size and accepts overlap (D80), so that is within scope.
   - Seat overlay hit boxes scale with `screenRect`, so at 0.2 to 0.4 a seat target is a few pixels wide. That is below touch-target size. Do not invent a fix. Name tags that open `onOpenTag` stay full size, so they remain the usable target. State this in the plan, and verify in manual tests at 390 px with a big room that seat detail can still be reached through the tags. Check that overlay boxes use `screenRect` rounding and have no minimum width or height of 1 px.
5. **Layout at 390 px.**
   - Compute the fit zoom against the frame's width (full content width) and against its height.
   - Define the height before measuring. Either use the same 70vh cap as a CSS-fixed height on that surface, or measure the available height (viewport minus the other content). Pick one in the plan.
   - Do not use `max-h` for the measure, because an auto-height frame makes the fit-height test trivially true.
   - Account for the scrollbar and border (`border`, padding `p-2` in bare mode): use the scroll div's `clientWidth/clientHeight`, not the card's size.
6. **Tests.**
   - Unit: fit zoom with exact-fit, rounding down to 0.1, a bound smaller than 1, and cap by budget.
   - Unit: `allowedZooms(bounds, 0.3)` and `clampZoom`/`stepZoom` at the lower edge.
   - UI: a key-change reset test.
   - The pure function should take plain numbers: layout bounds and frame inner size. That keeps it free of DOM and covers R1 (lib).

**Risks**
- If measurement happens after the first render, the map visibly jumps. This is the main UX risk. Gate the first paint on the measured size.
- Sub-pixel frame sizes (for example from a zoomed browser) can cause 0.1 rounding differences between measure and render. Use `Math.floor` on the frame size.
- `useWheelZoom` and `anchorScroll` take `allowed` from `RoomMap`. A lower bound below 1.0 must be threaded to both, or the wheel stops at 1.0 while the stepper goes lower.
- A tall, narrow room at 390 px can produce a very small fit zoom (for example 0.2). The map then looks like a thumbnail with full-size name tags covering it. That is the D91-accepted tradeoff, but flag it in the review.
- The first-show measurement is stale if the frame later changes size (for example the "Who's here" list loads and changes the layout). D91 says no recompute on resize, so this is accepted. Make sure the layout is stable (no late-loading content above the frame) when the measurement happens.

**Open questions (for Ming, not decided here)**
- Is there a way to return to the fit zoom after the member zooms (a "fit" button, or double-click)? D91 does not mention one, so I recommend none in this ticket, and a follow-up if Ming wants it.
- On a room switch, should a member's manual zoom on the previous room carry over? D91 says recompute on every switch, so no. Confirm only if this is felt as a regression.
- What height should the frame use at 390 px for the fit measure (see item 5)? If the plan sets a fixed height there, that is a layout change on that surface. Flag it to Ming if the height differs from today's `max-h-[70vh]` behaviour.

Files: /home/user/simap/src/ui/roomlayout/RoomMapSection.tsx, /home/user/simap/src/ui/roomlayout/RoomMap.tsx, /home/user/simap/src/lib/sprites/zoom.ts, /home/user/simap/docs/spec-v1.md (lines 729-736).
