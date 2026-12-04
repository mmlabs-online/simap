# Implementation log — GAME-016

## Attempt 1 — 2026-12-04 (STOPPED at a plan stop point, step 5)

### Commands
- Fixture BEFORE any art change: `mkdir -p .cache/sprites/base-016`, `git show origin/feature/change-game-ui:public/sprites/office.{png,json}` into it (identical to the working copy), then a one-off node script (in `.cache/`, not committed) using `frameDigest` from `scripts/sprites/pack.mjs` over every key, writing `scripts/sprites/fixtures/atlas-before-game-016.json` (`{w,h,anchor,head?,tiles,blocks,source,sha}`): **249 keys** (base atlas). Use 249 in the T1 test.
- Source inspection (one-off, `.cache/`): per 32 px band of `v2/Suit.png` (4 rows) and `v2/Suit1.png` (5 rows), colour histogram and per-direction row/column occupancy of frame 0 of each direction block.

### Measurements (step 2)
- `Suit.png` bands (cell 32x32, hat and outfit share one cell; hat = rows 1-16, outfit body = rows 17/18-30):
  - band 0: navy peaked cap (hat y1-15) + navy uniform. Colours `#111528 #343d5a #49557e #23294d #fac14d #ffd683 #161f4f ...`.
  - band 1: red helmet-like hat covering the head (y3-16; e/w block also draws a flap down to y16) + red uniform. Colours `#c02126 #38080a #e12329 #881519 #ffbb0f ...`.
  - band 2: blue uniform ONLY, no hat (rows 18-30). Colours `#114978 #071c2e #0f406a #1164a9 #ffffff ...`.
  - band 3: orange baseball-style cap (y3-14; visor to the side in e/w) + orange/red uniform with dark trousers.
  - This differs from the plan's reading (rows 0 cap / 1 red uniform / 2 orange cap / 3 orange uniform): the orange cap and the orange uniform are both band 3; band 2 is a blue uniform without hat. Ids by content: `peaked-cap` = band 0 hat, `baseball-cap` = band 3 hat, `uniform-red` = band 1 outfit, `uniform-orange` = band 3 outfit (a blue uniform from band 2 is available as an extra outfit if Ming wants it).
- `Suit1.png`: 5 bands, one grey/white outfit recoloured 5 times (white/black, pink, blue, cyan, magenta); band 0 is white+black, 4+ colour variants, so `casual` = band 0 (shirt to light/mid/dark) is viable as planned.
- Hat `e`/`w` extents (frame 0): peaked cap e x8-26 (visor beyond HEAD_BOX x8-23), w **x5**-23; baseball cap e x9-26, w **x5**-22; y within HEAD_BOX (1-18).

### STOP (plan step 5, "pixels left of BX ... if a cap has any, stop and record")
Both caps' own `w` blocks have opaque pixels left of `BX = 8` (visor at x5-7, rows 8-12). Grouped layers (headwear) are placed at the head origin and the frame anchor is ignored (`character.ts` resolveCharacter, `grouped && headAt`), so such pixels cannot be placed: the plan's own `w` frames (A8) are not possible without a `character.ts` change. The `e` side only needs the box widened to the right (x up to 26), which the plan allows.

Nothing beyond the fixture was implemented. Options for the orchestrator (all need a plan decision):
1. Hats ship `s`, `e`, `n` only and `w` uses the existing `e`-mirrored fallback (`perDir` flips: `dx = tile - headAt.x - frame.w`, so a 19-wide e frame lands at x5-22 when mirrored, which is exactly MetroCity's own w drawing; verified by occupancy: e 8-26 mirrors to 5-23). This is within VIS-07 (w mirrored; own w optional) but changes `itemKeys` (headwear: 3 dirs), the A8 assumption and the "flip === false" test for hats.
2. Allow own `w` frames and change `character.ts` to honour the frame anchor for grouped layers (outside this plan's file list).

### Files touched
| File | Required because |
|---|---|
| `scripts/sprites/fixtures/atlas-before-game-016.json` (new) | Pixel-identity fixture of the 249 base frames (T1) |
| `work/tickets/GAME-016/impl-log.md` | This log |

### Tests added / changed
- None yet (fixture only).

### Checks (actual output summary)
- format:check: ran after the fixture; no errors (`Finished ... 1474 files`).
- typecheck, test, build: not run (no code changed).

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- If option 1 is chosen: plan's `itemKeys` for headwear should be s/e/n and the e frame box widened (peaked cap 19 wide, baseball cap 18 wide).

### Scope self-check
- Could the diff be smaller? No (fixture + log).
- Diff size: +fixture (generated), +log.

## Attempt 1 (continued after plan Revision 1) — STOPPED before any art change (plan step 5, hats `w`)

### What was done
- Re-measured the sources (one-off scripts in the session scratchpad, nothing committed). Confirmed the corrected Suit mapping: every 32 px band has a hat in rows 1-16 and the outfit body from row 17 (walk frames) or 18 (stand), with an empty row between them in every direction and frame, so one clear rect `[0, 0, 32, 17]` removes the hat part and keeps the whole body (Suit bands 1, 3 and Suit1 band 0, all 4 directions, stand and walk.0..3). Hat extents (frame 0, rows 0-16): peaked cap s x8-23 y1-15, e x8-26 y3-13, n x8-23 y2-13, w x5-23 y3-13; baseball cap s x9-22 y3-14, e x9-26 y4-12, n x9-22 y3-14, w x5-22 y4-12. All y inside `HEAD_BOX`; only the e visors (x24-26) need the box widened to the right.
- Looked at the hat and outfit cells composited on the base body (6x preview): hats and the three outfits are clean, full outfits (shirt, legs, shoes), as the plan expects.
- Checked the plan's Revision 1 premise for `w` against the real renderer (throwaway vitest file using `resolveCharacter` over the committed manifest plus a fake 19 px wide `avatar.headwear.x.e`; file removed again).

### STOP: the `w` fallback does not mirror a wide hat into x5-23 (Revision 1 premise is wrong)
Output of the probe (`[slot, key, dx, dy, w, flip]`):
```
e [head avatar.head.e 8 1 16 false] [headwear avatar.headwear.x.e 8 1 19 false]
w [head avatar.head.w 8 1 16 false] [headwear avatar.headwear.x.e 8 1 19 true]
```
In `w` the hat is drawn flipped but at `dx = 8`, i.e. over x8-26, not at `dx = 5` (x5-23). Cause (`src/lib/sprites/character.ts`, grouped branch): `dx = headAt.flipped ? tile - headAt.x - frame.w : headAt.x`. `headAt.flipped` is the flip of the **body** frame; MetroCity has its own `avatar.body.*.w` frames, so the body is not flipped and a flipped grouped layer is placed at the head origin (the existing test `character.test.ts` "a w override wins" pins this: flipped hair `e` at `dx = headAt.x`). That is exact for layers as wide as the head box (16 px), which is all hair and heads so far, but not for a 19 px hat: the flipped dome lands 3 px to the right of the head and the visor sits on the left edge of the head instead of in front of it. The impl-log claim in Attempt 1 ("e 8-26 mirrors to 5-23") assumed the mirror about the cell centre; the code mirrors about the head box only when the body is also flipped.

Consequences: with plan Revision 1 as written, both caps look wrong in every `w` pose (and the `w` pixel tests of the plan, "composited mirrored at its dx/dy", would pass only on the wrong placement). Nothing in the tree was changed; no art, derive file, sprite-map, atlas or test was written beyond the fixture of Attempt 1.

### Options (all need a plan decision; none done)
1. **Clip the hats to the head box** (x8-23, 16 wide, every direction): `e` loses its 3 px visor (peaked x24-26 rows 6-10, baseball x24-26 rows 8-10, the red visor), `w` is the mirrored `e` at `dx = 8`, which is then exact. No `character.ts` change, plan file list unchanged; the baseball cap loses its red visor in side view, so it reads as a skull cap there. Smallest and fully within the file list, but a visible art loss.
2. **One-line `character.ts` change** (outside the plan's file list, so needs approval): in the grouped branch place a flipped layer by the mirror rule too, `dx = headAt.flipped || flip ? tile - headAt.x - frame.w : headAt.x`. Then the 19 px `e` hat lands at x5-23 in `w` (as the plan assumed) and 16 px layers are unaffected (`32 - 8 - 16 = 8`). It changes only the one case "flipped layer of a body that is not flipped"; the existing test "a w override wins" (hair `e` w=12, flipped, body `w` head at x3+4=7, expects `dx: 7`) would have to change to `32 - 7 - 12 = 13`, so it is a behaviour change of the renderer that GAME-001 pinned. A `character.test.ts` case for a wide flipped headwear would be added. Risk: any other flipped, narrower-than-head layer later (none exists in the atlas today) moves.
3. **Own `w` hat frames**: not possible: the visor lies left of the head origin (x5-7) and a grouped frame cannot start left of `dx = headAt.x` without a `character.ts` anchor change (the Attempt 1 finding); that is option 2 plus anchors, larger than option 2.

Recommendation: option 2 if Ming wants the visors (the baseball cap is the first brimmed hat and the visor is its identity); option 1 if the renderer must stay untouched in this PR. Either way the trim cut (`TRIM_CUT`), the hat box, `itemKeys` (headwear s/e/n) and the `w` test expectations depend on the choice, so no art was built before the decision.

### Files touched
| File | Required because |
|---|---|
| `work/tickets/GAME-016/impl-log.md` | This section |

### Tests added / changed
- None (the throwaway probe was deleted).

### Checks
- Not run; no code or art changed since the previous commit (`git status` clean except this log).

### Out-of-plan files
None changed. Option 2 would need `src/lib/sprites/character.ts` and `src/lib/sprites/character.test.ts`.

### Follow-ups (noticed, not done)
- `docs/art/style-guide.md` §5 should state that a grouped layer wider than the head box must be flipped only with the option-2 rule (if chosen).

### Scope self-check
- Could the diff be smaller? Yes: this attempt changes only the log.

## Attempt 1 (continued after plan Revision 2) — 2026-12-04

### Commands
- Step 2a: `character.ts` grouped branch `dx = headAt.flipped || flip ? tile - headAt.x - frame.w : headAt.x` (plus a one-line comment); `character.test.ts`: "a w override wins" hair dx 7 -> 13, new "a flipped wide head layer on an unflipped body mirrors by its own width". `pnpm test src/lib/sprites`: 30 files, 418 tests green; no other test changed expectation.
- Art: `node scripts/sprites/wardrobe.mjs && pnpm sprites:derive assets/art/derive/wardrobe-*.json && pnpm format` (138 sprites, 4 derive files, 4 sheets).
- Keys: one-off script (scratchpad, not committed): import `WARDROBE_KEYS` from `wardrobe.mjs`, add each to `src/lib/sprites/keys.json` as `{ group: "avatar", dir: null, layer: "avatar", tiles: null, blocks: false, shadow: false, optional: true }`, re-sort the keys, write, `pnpm format`.
- Pack: `pnpm sprites:pack --keep-atlas` only (never `--force`, never plain pack): `387 frames (3 export, 323 map, 61 placeholder)` = 249 + 138.
- Sheets: `pnpm sprites:contact --looks top-,hat-,face- --scale 2 --out work/tickets/GAME-016/contact-wardrobe.png` (706x9232) and `--scale 1 ... contact-wardrobe-1x.png` (450x4624), rendered from the committed atlas.

### Measurements and results
- Mapping as in plan Revision 2: `uniform-red` = Suit band 1 body, `uniform-orange` = band 3 body, `casual` = Suit1 band 0 body (white shirt, black trousers: shirt `#ededed/#c2c2c2/#676767` -> light/mid/dark, legs and shoes fixed), `peaked-cap` = band 0 hat, `baseball-cap` = band 3 hat. One hat clear rect `[0, 0, 32, 17]` (outfits) and `[0, 17, 32, 15]` (hats) for every band, direction and frame; strict maps passed on all frames. Near-black edge colours of the fixed outfits map to the outline `#2a3140`; casual's `#000000` and `#595959` map to the outline.
- Hat boxes: `s`/`n` = HEAD_BOX, `e` = x8-26 (19 wide) for both caps. No pixel left of x8 or above y1 in s/e/n (the test "hat cuts are not clipped" checks every source pixel of rows 0-16).
- Composited `w` hat (mirrored `e` at dx 5, resolver value): peaked x5-23, baseball x5-22, equal to the source `w` blocks (test "the mirrored e hat in w covers the columns of the source w block").
- `top_d(x)` (x = 8..23 in cell coordinates, the lower of the two caps' top rows; a cap without a pixel in a column counts with its overall top; `w` from the mirrored `e` frame):
  - s: 4,7,5,4,4,3,3,3,3,3,3,4,4,5,7,4
  - e: 6,8,6,5,5,4,4,4,4,4,4,5,5,6,8,9
  - n: 5,7,5,4,4,3,3,3,3,3,3,4,4,5,7,5
  - w: 9,8,6,5,5,4,4,4,4,4,4,5,5,6,8,6
  (per cap overall tops: peaked s1 e3 n2 w3; baseball s3 e4 n3 w4). `TRIM_CUT[d]` stores these as merged one-row-start rects `[x, 1, run, top - 1]`; the test recomputes them from the derived hat sheet.
- Hair above the caps (cleared pixels / full hair pixels per style, s | e | n | w): style 1: 2/128 | 16/134 | 2/156 | 16/134; style 2: 30/166 | 37/164 | 30/190 | 37/164; style 3: 1/151 | 15/155 | 1/176 | 15/155; style 4: 12/147 | 8/124 | 12/186 | 8/124; style 5: 0/179 | 14/174 | 0/206 | 14/174; style 6: 0/173 | 11/165 | 0/202 | 11/165; style 7: 1/123 | 15/136 | 1/169 | 15/136. Findings as in the orchestrator note: for most styles the hair top rows equal the baseball cap's top, so little is cleared in s/n; styles 2 (medium bob) and 4 (spiky short) poke above the caps and lose the most; bare scalp (cleared pixel neither under nor above a cap) is 0 everywhere, so `TRIM_GRIDS` stays empty. No frame came out empty (A4 not needed). Side hair of style 2 below the cap tops is kept (viewed on the 2x sheet).
- Glasses: first design (5-row lens frames over the whole face) read as a dark mask, redrawn as 3-row half rims on rows 14-16 (top bar on the eye outline row, sides around each eye; `FACE_PALETTE` frame `#3a4258`, dark lens `#1c2230`, glint `#7f8fb0`).

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/character.ts`, `character.test.ts` | Step 2a, A13 (Ming option 2) |
| `src/lib/sprites/wardrobe.ts`, `wardrobe.test.ts` (new) | `BUNDLED_ITEMS`, `itemKeys`, `hairModeOf` |
| `scripts/sprites/wardrobe.mjs`, `wardrobe.test.ts` (new) | generator and atlas/pixel tests |
| `assets/art/derive/wardrobe-*.json`, `assets/art/derived/wardrobe-*.png`, `assets/art/sprite-map.json` | generated art, `wardrobe` source |
| `src/lib/sprites/keys.json` | 138 registry keys |
| `public/sprites/office.png`, `office.json` | repacked with `--keep-atlas` (387 frames) |
| `scripts/sprites/committed-atlas.test.ts`, `registry.test.ts`, `pack.test.ts` | T1 test (249 fixture keys, + 138 frames), registry list, warning count 18 -> 22 |
| `scripts/sprites/contact-sheet.mjs`, `contact-sheet.test.ts` | hair modes, extra looks, `--looks`, `--scale`, LABEL_CHARS 24 |
| `docs/art/style-guide.md`, `assets/art/CREDITS.md` | §5, §7, §8b, credits |
| `work/tickets/GAME-016/contact-wardrobe.png`, `contact-wardrobe-1x.png` | review sheets for Ming |

### Tests added / changed
- New: `src/lib/sprites/wardrobe.test.ts` (4), `scripts/sprites/wardrobe.test.ts` (15: keys, resolution in every pose/direction incl. hats in `w`, outfit anchors, trim draws, no poke-out, no bare scalp, TRIM_CUT rule, `w` hat columns, hat cuts, colours, glasses, drift), `character.test.ts` wide-layer case, `committed-atlas.test.ts` "every pre-GAME-016 frame is unchanged" (+ frame count 249 + 138), `contact-sheet.test.ts` (items/hair modes, `looks` and `scale`).
- Updated: `character.test.ts` "a w override wins" (dx 7 -> 13); `registry.test.ts` optional list + WARDROBE_KEYS; `pack.test.ts` warnings 18 -> 22; `contact-sheet.test.ts` committed sampleLooks (filter `hair*` names), sheet width 98 -> 194 (LABEL_CHARS 24); `avatar-walk.test.ts` (an avatar expectation enumerating all `.walk.` registry keys: excludes `avatar.top.` item keys).

### Checks (actual output)
- `pnpm format:check`: `All matched files use the correct format. Finished in 89ms on 1482 files`.
- `pnpm typecheck`: green. `pnpm check:layers`: `1385 files, no violations`.
- `pnpm test`: `Test Files 547 passed | 1 skipped (548)`, `Tests 5463 passed | 7 skipped (5470)`.
- `pnpm build`: exit 0.
- DB checks n/a.

### Deviations from the plan
- `scripts/sprites/placeholders.mjs` (out of plan file list): `drawPlaceholder` threw on the new `avatar.top/headwear/face` keys in `--no-map`/missing-sheet packs (no `SUB` entry), which broke 17 `pack.test.ts` tests. Added three `SUB` lines (`avatar.top`, `avatar.headwear`, `avatar.face` = 32x32). Items get the generic grey placeholder as A9 expected; A9's "placeholders.mjs not changed" was wrong.
- `src/lib/sprites/avatar-walk.test.ts` (out of plan file list, an avatar expectation enumerating all `.walk.` keys of the registry): excludes `avatar.top.` keys (candidate list in the plan named other tests).
- `TRIM_CUT` rects are merged runs of equal columns (allowed by the plan), `TRIM_GRIDS` empty.
- Plain glasses carry no lens glint, so the glasses test checks opaque pixels in the eye rect grown by 1 px (the rim) instead of inside the rect.

### Follow-ups (noticed, not done)
- Walk frames of `uniform-*` and `casual` in e/w show MetroCity's own limb poses; nothing to fix, noted for Ming's review.
- Own `w` hat frames need anchor support for grouped layers in `character.ts` (A8).
- A body with head x != 8 would shift a flipped grouped layer (A13); none exists.
- Extras from A1 (navy uniform, red helmet, blue uniform) remain out of scope.

### Scope self-check
- Could the diff be smaller? The two out-of-plan test/placeholder lines are the minimum needed to keep existing checks green; the rest is plan scope (generated art dominates the diff, A12).
- AC 3 (Ming approves the contact sheets) stays open.
