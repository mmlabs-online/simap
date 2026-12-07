# GAME-029 consult — frontend-developer (2026-12-07)

## Findings (from main code)

- `paintWalkers` (paint.ts:242) draws walkers on a separate overlay canvas (WalkLayer) above the static canvas, with no depth sorting. Painter order today is idle seats, then ambient, then walks, then own. Only an idle seated character facing south has a mask (`IdleSeat.mask`, placement.ts:799 = that seat's desk-group ops). `eraseMask` (paint.ts:217) uses `destination-out` and redraws frames by silhouette and images/placeholders by box. A free-walking character (`walkerOps(...)` in WalkLayer:114, own in :120) has no mask, so it always draws over desks, sofas and wall tops. That is the core gap.
- Static order comes from `ordered` (placement.ts:676). Items are sorted by `hostRow ?? sortRow(i)`, where `sortRow = y+d-1` (the front row of the footprint), then by tier, x and id. Ops are then re-sorted by layer rank. `DrawList` exposes only the flattened `ops` and has no per-item row or occluder list. An occluder lookup needs a new field. Option: `DrawList.occluders?: { row: number; ops: DrawOp[] }[]`, built in the `emitItem` loop beside `groupOps` (placement.ts:776-782), excluding shadows and floor and `under` items.
- Wall tops need checking. Find which layer or kind the wall ops use, and give them a row (the wall's bottom row). Custom image and placeholder items emit `image`/`placeholder` ops (placement.ts:711-718), which `eraseMask` handles by box. A custom image box can be taller than its footprint, so box erasing could clip a character beside it. Test this.
- Away look: `presence==="away"` seats are skipped (placement.ts:702) and draw no character. `ownHiddenSeat`/`isAway` (move.ts:263-266) and RoomMap:212 (`walkHidden` plus own) feed a "hidden seats" set that draws the seat as away. Check that this path gives the empty chair plus a monitor-on screen. The `screen` op is emitted only for `presence === "present"` at placement.ts:804. Check whether "present but off-seat" is currently treated as away, which would turn the monitor off. AC2 needs the opposite: chair empty, monitor on, no tag.
- The name tag and bubble live in SeatOverlay/RoomMap (`own.snap.said`, :459). They are anchored to the seat (`SeatBox.spotX/headY`), so they must follow the walker position instead. `followOwn` already gets x/y per frame.
- `MAX_WALKERS = 8` (walk.ts:25) caps remote walkers (`walk.ts:211` drops extras, which snap). The own character is separate (`own` prop), so total drawn can be 9 or more. GAME-032 will add other members.
- WalkLayer repaints the whole canvas per rAF while any walk runs, then at the idle tick only when `timerKey` changes (`IDLE_TICK_MS`, `idleTicking`). Idle is already handled. The cost is the full-canvas `clearRect` plus redrawing every idle seat and ambient item each frame at high zoom.

## Recommendations
1. AC1: in the lib layer, add a pure function, for example `sortCharacters` and `occludersFor(ch, occluders)` in `src/lib/sprites/` (testable without a canvas). It sorts all characters (idle, walking, own) by foot row (`y/TILE` of the feet, with a stable tiebreak on id). For each character it selects the occluders whose `row` is greater than the character's foot row and whose box overlaps the character's bounds. Pass this as `mask` into `paintWalkers`, which already erases per walker. Only overlapping occluders keep the per-frame erase cost low.
2. Compare strictly on row. Characters stand on a tile centre, so a character on row r is in front of items with sortRow < r and behind items with sortRow > r. A character in the same row as an item needs a rule (same row: character in front, except for wall tops). Define it and test it.
3. Make occluders the drawn furniture ops themselves (silhouette erase, not box) wherever possible. Fall back to the box for `image` and `placeholder` ops, and for multi-tile items clip the box to the rows that are in front.
4. AC2: add a `PresenceView` state "present, off-seat" (empty chair, screen on, no tag). Move the tag and bubble into the walk layer (or SeatOverlay position fed by `followOwn`) so they track the character. Keep tags, bubbles, seat overlays (`layer: "overlay"`) and the time tint outside the masking path. Check the z-order of the tint element in RoomMap.
5. AC4 performance: dirty-rect repaint. Keep the last painted rects per character (the union of the previous and current bounds), `clearRect` and redraw only the characters that intersect them. Keep the 125 ms ambient grid. Revisit `MAX_WALKERS` (the cap exists for the old shared-sprite cost). Measure 8 walkers plus own on the largest room at 1x and 2x, and record it in the impl-log. Consider raising the cap only if the measurement allows it.
6. Tests: unit tests for sort and mask selection (a character behind and in front of a desk, a sofa, a wall top, a multi-tile item, a custom image). Add a paint.test.ts snapshot using the existing fake-canvas approach.
7. Consider splitting. Part .1 is the sorting and masking in lib and paint (AC1, AC3). Part .2 is the away look and the follower tag (AC2), plus the performance work (AC4).

## Risks
- `eraseMask` runs per walker and erases everything under the mask on the whole overlay canvas, including other characters already drawn and ambient pulses (the WalkLayer:111 comment). Sorting by row and drawing back to front handles characters. Ambient items must be drawn after the masks, or be masked against the same occluders.
- Alpha: walkers fade in and out, and `globalAlpha` is reset to 1 inside `eraseMask`. That is fine, but check there is no fringing.
- Zoom: masks are redrawn in device space at every frame. At 2x and higher with many occluders this is the dominant cost, which is why the overlap filter is needed.
- The `furnitureRank` ops (a seat's character drawn behind its desk) already handle the static seated case. Do not double-mask the same seat (the idle `mask` plus the new occluders).

## Open questions
- Same-row rule and the wall-top row convention.
- Should the "off-seat but present" monitor stay on for the own character only, or for any present member? This overlaps GAME-032.
- Is raising `MAX_WALKERS` in scope here, or a follow-up if the measurement passes at 8?
- Should the dirty-rect approach be a must, or is full repaint acceptable if VIS-05 is met?

Files: src/ui/roomlayout/paint.ts, src/ui/roomlayout/WalkLayer.tsx, src/ui/roomlayout/RoomMap.tsx, src/lib/sprites/placement.ts, src/lib/sprites/idle.ts, src/lib/sprites/move.ts, src/lib/sprites/walk.ts.
