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
