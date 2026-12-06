Status: READY

# Plan — BUG-015: Uploaded device type images are drawn at a fixed 24 px and overflow small slots

## Scope summary
Bug report (ticket.md) and BUG-014 layout (merged on this branch: `placeDevices` in `src/lib/sprites/device-slots.ts`, base strip in `desk-top.ts`).

- Expected: "An uploaded image is scaled down, keeping its aspect ratio and pixel-crisp, to the box of its slot kind (for example phone about 12 px, other about 14 px, monitor up to its frame size), and stays inside the tabletop like any sprite device."
- Scope: "Size each uploaded device image to a per-kind box (code-defined, next to the BUG-014 layout) ... and feed that box to the BUG-014 layout so it is clamped and packed like a sprite. Keep the monitor screen rect in sync with the drawn image box."
- Out of scope: the tabletop layout itself, the upload limits (24-100 px, D68), the Device types page.
- Root cause (confirmed, line numbers corrected for the current HEAD):
  - `src/lib/sprites/device-slots.ts:138` `IMAGE_BOX = 24` (used at 246-250) feeds the layout the same square for every kind.
  - `src/lib/sprites/placement.ts:45` `DEVICE_IMAGE = 24` is used for the draw op (`placement.ts:650-653`) and the monitor screen rect (`placement.ts:557-560`).
  - Both ignore the slot kind. The phone frame is 8x12 and the other frame 14x12, so a 24 px image overflows them.

Decision check, D68 (`work/decisions.md:75`): "Device type images may be any square PNG from 24 x 24 to 100 x 100 px ... The map draws the image scaled to the device's slot." Per-kind boxes follow this ("scaled to the device's slot"). The "24 px box" is only the code comment/constant from SIM-040, not a decision text. No conflict and no new D row is needed. Consequences planned within D68:
- Images are always square, so "keeping the aspect ratio" means the box is square.
- The smallest upload is 24 px, so every per-kind box (at most 24) is a downscale and never an upscale. That is why no box exceeds 24, including the monitor ("up to its frame size": the smallest monitor frame side is 24 for e/w and 30+ for s/n, and the box is capped at 24).
- Pixel-crisp: `src/ui/roomlayout/paint.ts:113-124` already draws `op.w x op.h` and chooses smoothing per source/size (`smoothFor`). No UI change is needed. The canvas keeps its smoothing rule.

## Acceptance criteria -> verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression test reproduces the bug: for an image device of each slot kind, the drawn image is no larger than its kind's box (square) and stays inside the tabletop in all 4 directions. It fails on the code before the fix. | `pnpm vitest run src/lib/sprites/desk-devices.test.ts -t "BUG-015 regression"` is green. Run the same test against the pre-fix `device-slots.ts` and `placement.ts` (scratch worktree): it fails (for example the phone image is 24 px, not 12). |
| 2 | The monitor screen rect of an image monitor equals its drawn box. | `placement.test.ts` › "BUG-015: the screen rect of an image monitor equals its drawn image box" (all 4 directions, lit seat, two monitors). |
| 3 | The layout treats the image as its kind's box: strips are packed, clamped to the tabletop and not overlapping, like sprites. | `desk-devices.test.ts` › "BUG-015 regression" (strip inside the top, no strip overlaps) and `device-slots.test.ts` › "imageBox". |
| 4 | All checks pass. | `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test`, `pnpm build` (the checks in `.claude/loop.config.md`). |

## Ming verification after merge
- In a real room, a device type of slot `phone` / `other` / `laptop` / `pc` with an uploaded image (24-100 px): the image looks right (size and crispness) on the desk, at a few zoom levels. The per-kind sizes (12 / 14 / 20 / 16 / 24 px) are a first guess ("for example" in the ticket), so Ming should say if one looks too small.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/device-slots.ts` | Replace the single `IMAGE_BOX` with `IMAGE_BOX: Record<DeviceKind, number>` = phone 12, other 14, pc 16, laptop 20, monitor 24, exported, with a doc comment (D68: square, 24-100 px, so never above 24 and never an upscale). Use `IMAGE_BOX[e.kind]` at lines 243-250 for the layout box and the offsets `bx`/`by`. Add `image?: { size: number; dx: number; dy: number }` to `DevicePlacement` (box size and top-left relative to the frame's top-left, i.e. `bx`/`by`) and fill it in the final `entries.map`. Fix the `DeviceArt` doc comment (line 70). | Per-kind box fed to the BUG-014 layout, and one source of truth for the draw op and the screen rect. | no |
| `src/lib/sprites/placement.ts` | Remove `DEVICE_IMAGE` (line 44-45; no other user in `src`). `Item.image` becomes `{ src; version; size; dx; dy } \| null` (line 128). At `placement.ts:548` pass `d.image`. The image op (644-654) and the monitor rect (554-562) both use `size`/`dx`/`dy`, so they are the same rect. | Draw and screen rect use the placed box. | no |
| `src/lib/sprites/desk-devices.test.ts` | New first test `BUG-015 regression ...` (see Tests). | Regression test. | no |
| `src/lib/sprites/placement.test.ts` | Update the SIM-036.4 image tests that hard-code 24 (lines 408-425 and 457-473) to the per-kind box. Add the screen rect test. | Their expectations encode the bug (24 px phone image). | no |
| `src/lib/sprites/device-slots.test.ts` | Add the `imageBox` / placement `image` field tests. | Pure logic. | no |

No file is on a High path (`src/lib/sprites/**`; checked against `.claude/loop.config.md`). The implementer must not touch other files. `paint.ts`, `device-types-state.ts`, the upload validation and `SLOTS` stay as they are.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `desk-devices.test.ts` › "BUG-015 regression: an uploaded image is drawn in its kind's box and stays on the tabletop" (FIRST; for desk.single, desk.pair and the custom desk x s/n/e/w x kinds monitor, laptop, pc, phone, other, with one image device each, and also the full six-device set as images) | Built through `buildDrawList` with `deviceType: { slot, hasImage: true, imageVersion: 1, sprite: null }` and `imageReady = () => true`. Oracle (hard-coded in the test, not imported): box sizes monitor 24, laptop 20, pc 16, phone 12, other 14. Asserts: the image op has `w === h` and `w <= box[kind]`; for non-PC kinds, the base strip (reuse the file's `strip`) is inside the tabletop, as in the BUG-014 test; the strips of image devices do not overlap each other; for the PC, at least half of its box lies outside the drawn desk, and it does not overlap the chair op (as in BUG-014 attempt 3). Fails before the fix (24 px phone / other / pc / laptop). |
| `placement.test.ts` › "BUG-015: the screen rect of an image monitor equals its drawn image box" | Lit seat with an image monitor in s/n/e/w, and two image monitors: each `monitors` rect equals the `image` op box of the same device, `{x, y, w, h}`. Reuse the helper of the BUG-014 test "screen rects equal the drawn monitor rects after the layout". |
| `placement.test.ts` › "catalog image op in its kind's slot box ..." (rewritten from SIM-036.4) | Phone image op is 12x12 in the four directions, base strip inside the declared tabletop (same check as today, with the base strip computed from the 12 px box: strip height 10, inset 0 because the box is under 16 px wide). |
| `placement.test.ts` › "the cap is 4 per kind; the images do not overlap" (adjusted) | The overlap oracle uses the 12 px box (strip = bottom 10 px). |
| `device-slots.test.ts` › "imageBox: every kind has a square box of at most 24 px" and "an image placement carries its box (size, dx, dy) centred on the kind's frame; a sprite placement has none" | The exported table (D68: never above the 24 px minimum upload), and `dx = floor((f.w - size) / 2)` and `dy = floor((f.h - size) / 2)`. The offset test: the box top-left equals frame top-left + `dx`, `dy`. |

## Approach
1. In `device-slots.ts`, define and export the per-kind `IMAGE_BOX`, and use it in `placeDevices` for the layout `box` and `bx`/`by`. Everything after that (strip, ALLOW_UP bound, desk-width bound, PC avoid and fallback zone, stacking) already works from `box`, so it clamps and packs the image like a sprite. Do not change the BUG-014 layout rules.
2. Return the image box (`size`, `dx`, `dy`) on `DevicePlacement`. The offset formula (`offsetOf`) is unchanged because it already subtracts `bx`/`by`.
3. In `placement.ts`, carry that box on `Item.image` and use it for both the draw op and the monitor screen rect, so the two cannot drift. Delete `DEVICE_IMAGE`.
4. Write the failing regression test first, then make the changes, and then fix the old image tests that encoded 24 px.
5. If a case in the new regression test cannot fit (for example a six-image set on desk.single s, as in BUG-014's documented `LAPTOP_STACKS`), reuse the same exemption rule and say so in impl-log. Do not loosen the strip assertion for the single-image cases.
- CLAUDE.md rules: R1 (lib only, no new imports across layers), R4 (stay in the file list), R5 (tests, regression fails before the fix). R2/R3/R6/R7 are not touched.

## Specialist input used
None (no consult-*.md files).

## Assumptions
- Hotspots: BUG-014 (state `DONE`/merged on this branch) edits the same files `device-slots.ts`, `placement.ts`, `desk-devices.test.ts` and `placement.test.ts`. BUG-015 must run on top of the BUG-014 commits. Expect a rebase if BUG-014 is amended after review.
- Per-kind sizes (phone 12, other 14, pc 16, laptop 20, monitor 24) are my choice; the ticket gives phone about 12 and other about 14 as examples and "monitor up to its frame size". The monitor is capped at 24 because the smallest allowed upload is 24 px (D68) and the box must never upscale. If Ming wants other numbers, only the table changes.
- Uploaded images are square (D68), so "aspect ratio" is kept by a square box. If a non-square image were ever allowed, this plan would need a size input from the loader; not needed now.
- The real device image's pixel-crispness is handled by `paint.ts` (`smoothFor`); no change there.
- The new box can be wider than the sprite frame (PC 16 vs 12 wide; laptop 20 within 23-24). The PC layout uses the drawn box for the avoid test, so the 16 px box could change which PC spot is found. The implementer checks the BUG-014 attempt-3 chair test with image PCs (listed above).

## Blocking questions
None.

## Split proposal
None. Estimated change: about 60 product lines and about 150 test lines.
