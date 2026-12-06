# Consult — frontend-developer (BUG-015, 2026-12-06)

**Consult report for BUG-015: presence-view name tags**

I read `tag-layout.ts`, `SeatOverlay.tsx:205-285` and `placement.ts` (SeatItem, seatBoxes). I did not run the code or look at any test files, so I'm relying on the ticket's probe for the failure counts.

## Findings
- **Root cause confirmed in code.**
  - `layoutTags` tries up to 18 candidate slots per seat. They are above or below the desk box, in 3 rows and 3 x-alignments, and they are centred on the desk rect.
  - With no free slot, the seat gets a text-less `dot` (`tag-layout.ts:98-103`).
  - The only fallback before that is shrinking the tag to the seat width (`:94-97`).
- **The tag input is the desk footprint, not the character.**
  - `SeatOverlay.tsx:222-226` passes `rect(s)` of each `list.seats` entry.
  - `SeatBox` is built at `placement.ts:508-521` with `x/y/w/h = seat tile * TILE` and the parts box size. It has no character position.
- **The character spot already exists in the placement data.**
  - `SeatItem` has `chairX/chairY` (tile coordinates, set from `parts.spot` at `placement.ts:452-453`) and `dir`.
  - `IdleSeat` (`placement.ts:63-72`) carries pixel `x/y` of the spot. It is only present when `art.idle` is on, so it is not a reliable source for tag anchoring.
  - `SeatBox` doesn't carry the spot. The fix is to add the spot to `SeatBox`, for example `spotX/spotY` in pixels, plus the sprite height or a head offset.
- **Dot rendering.** When `kind === "dot"`, `hoverPos` is null (`SeatOverlay.tsx:249-250`). The name then appears only in the hover tag, placed with `SIDE/ALIGN` from `tagPlacement`. This is the reported "name only on hover" behaviour.

## Recommendations
1. **Add the character spot to `SeatBox`** in `placement.ts` (AC: tag anchors above the head, D107).
   - Add `spotX/spotY` in pixels (`chairX*TILE`, `chairY*TILE`), and a head-top y that accounts for the sprite height.
   - Read the actual character sprite height and pose offsets (sit and stand differ) from the art constants, and don't hardcode them.
2. **Change `TagSeat` to carry an anchor.** For example `ax` (spot centre x) and `ay` (head top y), and keep `left/top/w/h` only as an obstacle or fallback.
   - Rewrite `find` to try candidates centred on `ax`, with the bottom of the tag at `ay - GAP`.
   - Then shift sideways, then stack upward in rows. Never place below the head.
3. **Remove the name-less dot as the final fallback** (AC: no `dot` for any seat).
   - Final fallback order: full width, then truncated to `TAG_MIN`, then forced placement at the anchor with a vertical stack.
   - Last resort is to accept an overlap, but still render text. Keep `kind: "dot"` out of the type, or keep it unused.
   - Truncation is via CSS `truncate` with the full name on hover or focus (D80).
4. **Order the seats back-to-front, or by anchor x.** Tags of seats in a lower row (larger y) are lower on screen. Process in reading order, as now, and stack the upper ones upward so the lower rows keep their heads clear.
5. **Update `SeatOverlay.tsx`.**
   - Pass the anchor from `list.seats`.
   - Revisit `hoverPos` (`:249-250`). It is derived from the placed tag, so it should still work, but check it for tags that are far from the desk box.
   - Check the away cue text still fits (`:225`).
6. **Tests in `tag-layout.test.ts`** (AC1).
   - The 6×4 adjacent-desk grid (2-tile desks, 64×32 px, rows 64 px apart) yields a tag with text for every seat and no `dot`.
   - Each tag's bottom is at or above the seat's head y, and the tag is centred on `ax` unless clamped.
   - Add a variant at the fit zoom below 1.0×. Positions are overlay pixels, so scale the inputs by the zoom factor. The fit zoom itself comes from `SeatOverlay` (D91), so confirm how `rect(s)` scales.
   - Edge clamping: the map-edge cutoff from the BUG-014 screenshot gets a test on `clamp` against `area.w`.
7. **Record the placement rule next to D80 in `work/decisions.md`**, as the ticket asks: "tag above the character's head, then resolve overlaps".

## Risks
- **Head height depends on sprite art and pose.** Standing seats (`standing`), chair-only seats and desk-only seats differ. Wrong constants put the tag on the face or too high.
- **Obstacles.** `open` tag rects are the only obstacles passed in. A tag above the head may now collide with a bubble (D92) or the away cue. Bubble placement is out of scope unless it must move.
- **Top edge.** Heads in the top row leave no room above (the current code flips to below when `s.top < 2*TAG_H`). Under the new rule, clamp at y = 0, or flip below the character only as a last resort.
- **Density.** Dense rooms may need stacking several rows above. Stacked tags can drift far from their character, so read ordering and the hover or focus full tag matter.
- **Widths are estimated.** `CHAR_W = 7` is an estimate, not measured. That can cause unseen overlaps for wide glyphs such as CJK or Vietnamese diacritics.
- **R1 layers.** `tag-layout.ts` and `placement.ts` are `lib` (pure) and `SeatOverlay.tsx` is `ui`, so no layer problem arises. Keep the new fields pure.
- **Existing tests.** Tests that assert `kind: "dot"` or the old above/below candidates will need updating. I did not read them.

## Open questions
- Which sprite height and head offset does the art use (sit vs stand), and is there a constant to import? I have not checked this.
- Is the dot (`DOT`, `kind: "dot"`) used elsewhere, for example by `SeatOverlay` styling or other presence code? I searched only `layoutTags` and the placement files, so check for `kind === "dot"` usages in the UI before removing it.
- Should tags for characters in a row below be allowed to cover the desk of the row above? The ticket says "resolve overlaps from there", but it doesn't say whether covering desks is acceptable. I assume it is, because the name must always be visible.
- Is the `idle` flag always on in the presence view? If so, `IdleSeat.x/y` could be reused instead of a new `SeatBox` field. I couldn't confirm it.

Files:
- `src/lib/sprites/tag-layout.ts`
- `src/lib/sprites/placement.ts`
- `src/ui/roomlayout/SeatOverlay.tsx`
- `work/tickets/BUG-015/ticket.md`
