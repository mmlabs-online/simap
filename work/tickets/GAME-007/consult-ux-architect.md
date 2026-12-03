# Consult: ux-architect (GAME-007, 2026-12-03)

## Findings

**What exists.** The three current styles are `Hairs.png` rows 3, 7 and 5 (`HAIR_ROWS` in `/home/user/simap/scripts/sprites/metrocity.mjs`), labelled short, medium bob and long. The sheet has 8 rows (0 to 7). Each row has 4 direction blocks of 6 frames (`s`, `e`, `n`, `w`), and `stand` is source frame 0. So all 8 rows already carry side and back frames, and the "draw where missing" work is probably small. Check that during PLAN by measuring the `n`/`e`/`w` frames of each candidate row, not only `s`.

**Rows by eye, from a downscaled view of the sheet.** Confirm each at 4x before relying on it.
- Row 0: dark-red short tuft, spiky and messy on top, ears and neck clear.
- Row 1: pale, close-fitting cap or very short crop.
- Row 2: red with strand lines, a fuller shape that falls past the ears.
- Rows 3 and 4: orange short rounded, near-identical to each other. Row 3 is today's style 1.
- Row 5: orange long, shoulder-length. Today's style 3.
- Row 6: black long, wavy or curly outline with a ragged hem.
- Row 7: dark rounded dome or bob. Today's style 2.

Rows 3 and 4 are too similar to count as two styles. Row 4 may only be a recolour or tiny variant of row 3.

**Index colours.** Hair is recoloured at runtime. The three index greys (light, mid, dark) must carry the strand and volume cues, because the row colours (red, black) will be mapped away.

## Recommendations

**1. Hair set (8 styles, 6 required).** Chosen so the silhouettes differ at 1x, at the top and sides of the head box `[8,1,16,18]`:

| Key | Look | Source / plan | Silhouette cue at 1x |
|---|---|---|---|
| 1 | short crop | row 3 (kept) | rounded, ears visible, ends above the neck |
| 2 | bob | row 7 (kept) | rounded, covers ears, ends at the jaw, a wider block |
| 3 | long | row 5 (kept) | falls past the shoulders, widest at the bottom |
| 4 | spiky/messy short | row 0 | jagged top edge, no side mass |
| 5 | curly/wavy | row 6 (or row 2 if row 6 reads as a bob at 1x) | bumpy outline, volume out to both sides |
| 6 | bun / top-knot | draw: row 3 or 1 base plus a 3x3 knot at the crown | a bump above the head, the only one with a break above the skull |
| 7 | buzz / close crop | row 1 | thinnest hair, almost the skull outline |
| 8 | ponytail (optional) | draw | back hair strand; asymmetric from the sides |

- Treat 6 as the floor: 1 to 6 are required and 7 and 8 are optional. Drop the second orange row, because near-duplicates do not count towards the six.
- The gender-neutral spread is covered as follows. Short or cropped: 1, 4, 7. Mid-length: 2. Long: 3, 5, 8. Updo: 6. No style should be labelled by gender. Keep names neutral (the Admin renames them anyway, per spec line 1359).
- Distinctness check: at 1x, blur the five-colour shapes to a silhouette and compare. The pairs most at risk are 1 vs 7 (both short) and 2 vs 5 (both mid-volume). The separators are the ear exposure and the hem shape (straight versus ragged).

**2. Directions.**
- `n` (back): hair is the dominant element because no face shows. Draw a full back-of-head dome. For the bun, show the knot centred on top. For long and curly, show the hem down the back. For the ponytail, show the tail centred, hanging over the neck. Add 1 px of the darker index tone as a parting or strand line so the back is not a flat blob.
- `e`/`w` (side): the hair mass sits behind and above the ear. Hair is longer at the back of the head, with a fringe at the front. The ear is visible only on the short styles (1, 4, 7). The bun knot sits at the back-top, not centred. `w` should be its own frame, not a flip, matching the style guide's rule for `sit.w` (the style guide only says `w` is optional, VIS-07). A mirror via a derive step (`mirrorPaint` exists) is fine for `w` if MetroCity's `w` block is not already a clean mirror.
- Where a source row has a weak side or back frame, redraw it with `paint` grids so it matches the front mass. Keep the head and hair anchor `[-8, -1]`.
- Hair must follow the head offset on walk frames (head bobs -1). The hair layer is placed with the head, so this should be free. Check at 4x that the hair stays attached on walk frames.

**3. Blink, per direction.**
- `s`: eyes closed for 1 frame. Replace the eye pixels with a 1 px dark lid line (`#2a3140`) across where the white and pupil were. This is a head layer change only.
- `e`/`w`: the single visible eye becomes a 1 to 2 px line (or a 1 px shorter dash). Keep it tiny so it still reads as a blink and not a missing eye.
- `n`: nothing is visible. Still ship a `blink.n` key (acceptance: "frames exist for every direction"), as a byte-identical copy of `head.n`, and say so in the sheet label. The animation system can skip blink for `n` as a cheap optimisation, but the key must exist, so it can be checked as a complete set.
- Blink must be a head-layer frame that reads at 1x: the face area is only about 3 px high, so a 1 px lid line is the minimum visible change. Check at 2x, since that is the likely room zoom, that the swap is noticeable but not flickery (about 150 ms, spec VIS-02).

**4. Mapping stored styles 1 to 3.** Keep the current three (rows 3, 7, 5) as stored styles 1, 2, 3. This is the lowest-risk choice: existing users see no change at all, and they still get "a style" (acceptance criterion 3). The new styles take ids 4 and up. Note this satisfies the spec text "stored styles 1–3 map to three of them" and also avoids any user-visible change. If Ming prefers a refresh of the look, the safest swap is to change only the art within a slot, never the character of the slot (short stays short, bob stays bob, long stays long).

**5. Contact sheet for fast approval.** Use the existing `pnpm sprites:contact` (4x), extended or run once for this ticket:
- One row per hair style; columns in the order `s`, `e`, `n`, `w`. Hair id and neutral name in the left gutter.
- Under each hair row, a second strip with the same character and hair on `blink` (head-only swap), so the open and closed frames sit side by side. For `n`, mark "same as open" in the label.
- Beside the 4x view, a 1x and 2x thumbnail of the `s` view for every style on one line. This is the silhouette check Ming cares about, and it is the quickest way to spot near-duplicates.
- Use one fixed skin and one fixed shirt for all rows, so only hair changes. Add a second panel with 3 hair colours (dark `#2b2118`, light `#b07a3a`, red `#a33b3b`) on styles 1 to 8, to confirm the three index tones hold.
- A mixed-pose strip: the `stand`, a `walk.1` and a `sit` frame, for 2 or 3 styles, to prove the hair stays attached when the head bobs and the figure sits.
- Mark the stored 1 to 3 with a label such as "legacy 1/2/3 (unchanged)" so Ming sees at once that nothing existing moved.

## Risks
- Rows 3 and 4 may look the same, which would leave only five real styles. Row 6 (black curls) may collapse to a bob at 1x after recolouring to the index greys, so the curl outline must be strong enough on its own.
- Redrawn side or back frames can drift off MetroCity's style (line weight, 1 px outline `#2a3140`, three tones only). Strict `map` in derive will catch off-palette pixels.
- The bun and ponytail are new art, so Ming's approval round is likely to bring rework. Keep them as optional (7 and 8 stay out of the required six) so the ticket does not block.
- Head box `[8,1,16,18]` is the union of the three current styles. A tall bun or a spiky top may exceed row 1, so the box may need to grow by 1 to 2 px upward. That touches the `head`/`hair` anchors and the body `head` byte, so it is a repack risk. Prefer designing within the box (bun no taller than 3 px above the skull).
- A blink on a 3 px face area can look like a face glitch if the lid line is too dark or wide.
- Per-direction keys `avatar.hair.<n>.<d>` are generated in `metrocity.mjs` (line 226 loops over `[1, 2, 3]`), so the key list and the `HAIR_ROWS` constant must both move to 6 or more entries, with `keys.json` and the tests for key completeness in step.

## Open questions
1. Is it acceptable to keep stored 1 to 3 as exactly the current three styles (my recommendation), or does Ming want any of them swapped?
2. Is a ponytail or bun (drawn, new art) wanted, or only recoloured MetroCity rows? Drawn styles raise review effort.
3. Should `blink.n` be a copy of `head.n` (my recommendation) or be left out and skipped by the animation code? The acceptance criteria say frames must exist for every direction.
4. Does `w` ship as its own drawn frame or as a mirror of `e`? Spec VIS-07 treats `w` as optional, but the style guide says both sides are drawn.
5. Do any of the v2 `Hair.png` styles (`/home/user/simap/assets/art/sources/metrocity/v2/Hair.png`) offer a better bun or curly source than v1 rows? I did not inspect it.

Files consulted: `/home/user/simap/work/tickets/GAME-007/ticket.md`, `/home/user/simap/docs/spec-v1.md` (VIS-02, VIS-03), `/home/user/simap/docs/art/style-guide.md` (§5, §8b), `/home/user/simap/scripts/sprites/metrocity.mjs`, `/home/user/simap/assets/art/sources/metrocity/v1/Hair/Hairs.png`.
