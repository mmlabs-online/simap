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
