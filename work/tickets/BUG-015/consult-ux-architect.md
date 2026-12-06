# Consult — ux-architect (BUG-015, 2026-12-06)

## Findings
- Root cause confirmed in code:
  - `src/lib/sprites/tag-layout.ts:73-103`. `find()` builds candidates from the seat rect: above or below it, with up to two rows further out. If nothing is free, it returns `kind: "dot"` with no text.
  - `src/ui/roomlayout/SeatOverlay.tsx:219-231`. `layoutTags` is fed `rect(s)`, the desk footprint (`SeatBox` x/y/w/h = `parts.box`, `placement.ts:508-521`). It is not fed the character's position.
- The character spot already exists internally. `SeatItem.chairX/chairY` (tile units, `placement.ts:139-140`) is used for idle and overlay placement (`:650`). It is not exposed in `SeatBox`, so `DrawList.seats` has no head anchor.
- The hover tag (`SeatOverlay.tsx:249-250`) is positioned relative to the placed tag, so it follows any new placement automatically. Dots are consumed in the same file, so check the dot rendering code there too.
- D80 requires the tag to be always visible, with no overlap handled by offset, stack or truncate. A dot violates this. Ming's rule "above the head" is new and is not yet recorded in `work/decisions.md`.

## Recommendations
1. Expose the spot in `SeatBox`. Add optional `spotX` and `spotY` in pixels, or `headX` and `headY`, from `chairX/chairY * TILE`. Add them at `placement.ts:508`, where `parts.spot` is available. Keep the fields optional or default them, so existing tests and fixtures still compile.
2. Change `TagSeat` to carry an anchor, for example `ax` (centre x) and `ay` (top of the character, in overlay px after `screenRect` scaling), alongside the existing rect. The SeatOverlay mapper computes both at the current zoom. This covers the 1.0× and fit-zoom (D91) criterion, because the anchor is scaled the same way as the rect.
   - The sitting character is about 1 tile tall, with the head near the top of the chair tile. Check the sprite height to pick the offset, and check whether the sprite is taller than a tile.
   - Standing seats (desk-only, D107) use the standing tile.
3. Rework `find()`.
   - First candidate: centred above the anchor, `y = ay - TAG_H - GAP`.
   - Then horizontal shifts, left and right, in tag-width steps.
   - Then stacking upward by rows, with the existing ±2-row logic kept as a fallback.
   - Then a truncated width (existing `TAG_MIN` logic), and last a shifted position below.
   - Replace the dot with a guaranteed tag. After all candidates fail, force-place a truncated tag at the least-overlapping or topmost-stacked position, even if it overlaps. Never return `kind: "dot"` for an occupied seat. Either remove `"dot"` from the type (and its rendering and the `DOT` constant) or keep it unused. Removal is cleaner.
   - The y-clamp at 0 (`rect()`) already keeps top-row tags inside the area. The existing `s.top < 2*TAG_H` flip to below-first should become "no room above, so go below the character".
4. Keep open-desk tags (D77, `openTagRect`) as obstacles, and keep the away cue text unchanged. Keep the left and right clamp to `area.w`, which fixes the tag cut off at the map edge in the BUG-014 screenshot.
5. Tests in `tag-layout.test.ts`:
   - The 6×4 grid of 2-tile desks (64×32 px, rows 64 px apart) gives 24 tags, all with `kind: "tag"` and non-empty text.
   - Each tag's bottom is at or above the anchor's head y when there is room, and its centre x is within the tag-width tolerance of the anchor.
   - The same case at a 0.5–0.75× scale.
   - Tags stay inside the area and do not overlap one another, except in a documented forced case.
   - The `placement.test` assertion that `seats` carries the spot fields.
   - Confirm the new tests fail on `main` before the fix, per the acceptance criterion.
6. Record the decision. In `plan.md`, write "D80 amendment: tag anchored above the character's head (Ming 2026-12-06)". Add a row to `work/decisions.md`, either in the plan or at DONE per the loop convention.
7. Bubble placement (D92) is out of scope, but check for collisions. Look in SeatOverlay and the bubble code for where bubbles sit. If they are also above the head, the new tags will collide with them. Either treat the bubble rects as obstacles or keep the bubble above the tag, and ask Ming if unsure.

## Risks
- Placing tags over the character's head means they cover the desk behind and the characters of the row above, because rows are only 64 px apart and a tag is 22 px high. Dense rooms push tags into stacking or truncation, and the visual density needs eyeballing at 1.0× and at the fit zoom.
- Tags may cover the monitors, the sprite glow or the away cue.
- Forced overlap as a last resort violates "no overlap" in extreme cases. The alternative is to shrink to `TAG_MIN` and stack further up, so decide the priority order.
- Adding fields to `SeatBox` touches the high-traffic `placement.ts`. Check `.github/risk-tiers.yml` for whether it is a High path, which would need plan approval (the ticket already has Gate: plan-approval).
- Any snapshot or golden tests of the draw list or `SeatBox` may need updating.
- The 22 px tag height is fixed, while the overlay is scaled by the zoom. At fit zoom below 1.0× tags are relatively larger than the characters, so crowding is worse there and needs a test at that zoom.

## Open questions
- Does a maximum stack depth or a lower bound on truncation width apply when the room is very dense? Is overlap allowed as a last resort, or does a stacked-far-away tag (leader line) fit better?
- Should the hover and focus tag keep its present position, which follows the visible tag, or anchor to the head as well? It follows the visible tag today, which seems fine.
- Standing seats: should the tag go above the standing character's head or at the desk? Ming's rule implies above the head.
- Do bubbles (D92) share the above-head space? What takes priority, the tag or the bubble?
