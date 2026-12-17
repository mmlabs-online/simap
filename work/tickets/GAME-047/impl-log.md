## Attempt 1 — 2026-12-17

### Commands
- Fixture: a scratchpad script (not committed) wrote `frameDigest` of every frame of the committed atlas into
  `scripts/sprites/fixtures/atlas-before-game-047.json` before any art change. 536 frames. Atlas before: 1024 x 560.
- `pnpm sprites:pets`, then `pnpm sprites:pack --keep-atlas` (552 frames = 536 + 16). Atlas after: see office.json (rows appended for 16 frames).
- `pnpm vitest run src/lib/layout-editor/editor.golden.test.ts -u`: only `pet.chibi_boy.*` lines added.
- Contact sheet: `.cache/sprites/pets-preview.png` copied to `work/tickets/GAME-047/contact-pets.png` (8 rows).
- In-map screenshot: local, reverted edit of `src/app/dev/roommap-busy/BusyRoomDemo.tsx` and `busy-fixture.ts` (pets set to
  `pet.chibi_boy`), `next dev -p 3124`, Playwright (from /opt/node-tools, scratchpad script) clip of the sofa area at 6x
  -> `work/tickets/GAME-047/screenshots/chibi-map.png` (shows the waving rest pose). Edit reverted, `git status src/app` empty.

### Final art choices
- Legend (all style guide section 3 colours): O `#2a3140`, R rim `#8b95a7` (hair and trousers only), H `#262b33`, J and K `#3a4250`,
  L and P `#f3e6d0`, T `#e8b8a0`, E `#3a2a20`, Y `#a86d36`, W `#fbf7f0`, S `#d2d8e0`, U `#5a7bd6`.
- Eyes are 2 x 2 (E over Y) instead of the planned 1 x 2, because 1 x 2 merged with the hair at 16 px.
- Real heights: walk 13-14, sit 14, sleep 8. `PET_BANDS.chibi_boy` = walk [13,14], sit [13,14], sleep [7,9], walkY1 [15,15] (plan start values kept).

### Files touched
| File | Required because |
|---|---|
| `scripts/sprites/pets.mjs` | id, legend, grids, bands, dispatch |
| `scripts/sprites/pets.test.ts` | new tests, 129 keys, prefix parity, contact sheet path |
| `scripts/sprites/committed-atlas.test.ts` | GAME-047 pre-frame test, GAME-044 totals |
| `scripts/sprites/fixtures/atlas-before-game-047.json` | new fixture |
| `assets/art/export/pet.chibi_boy.*.png` (16) | export |
| `src/lib/sprites/keys.json` | 16 registry keys |
| `public/sprites/office.png`, `office.json` | repack |
| `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` | registry keys listed |
| `src/lib/sprites/pet.test.ts` | not-flying list |
| `docs/art/style-guide.md` | Pets section |
| `work/tickets/GAME-047/contact-pets.png`, `screenshots/chibi-map.png`, `impl-log.md` | review artefacts |

### Tests added / changed
- pets.test.ts: 129-key list, prefix parity, GAME-044 bands literals, chibi_boy walk / sit waves / sleep, "8 pets differ".
- committed-atlas.test.ts: "every pre-GAME-047 frame is unchanged"; GAME-044 test totals.

### Checks (actual output summary)
- format:check: clean (`pnpm format`, no remaining diff)
- typecheck + check:layers: exit 0, "check-layers: 2537 files, no violations"
- test: all green after the two out-of-plan fixes below (first run: 2 failed, both fixed)
- build: exit 0

### Out-of-plan files
- `src/lib/sprites/registry.test.ts` line 40: hard-coded pet key count 113 -> 129.
- `src/ui/announcements/officeScene.ts` line 8: `OFFICE_ATLAS_VERSION` -> `8c1b6e9d2038` (its test requires it to equal the atlas `meta.version`).

### Follow-ups (noticed, not done)
- GAME-048: add `chibi_boy` to lib `PET_IDS`, `wardrobe.test.ts`, `PET_NAMES`, restore lib-equals-script parity test.
- The wave is one static pose; an animated wave would need a renderer change.

### Scope self-check
- Could the diff be smaller? No (grid data, 16 PNGs, atlas, snapshot dominate).

## Attempt 2 — 2026-12-17 (re-plan: standing chibi boy, 32 x 48 cell)

### Commands
- Fixture check: `origin/main` atlas unchanged since attempt 1 (`git diff` of `public/sprites/office.*` against the merge-base is empty), so `atlas-before-game-047.json` (536 frames) is kept.
- `pnpm sprites:pets`, `pnpm sprites:pack --keep-atlas` (552 frames; atlas 1024 x 560 before, 1024 x 587 after), `OFFICE_ATLAS_VERSION` and `SCENE_PROPS` coordinates synced from `office.json`, golden snapshot re-run with `-u` (no diff: it lists keys only).
- Contact sheet copied to `work/tickets/GAME-047/contact-pets.png`; `screenshots/chibi-map.png` (waving boys beside sofas, a character next to them) and `screenshots/chibi-preview.png` (picker stage: standing, sitting, typing = sleep) taken with local dev pages, reverted/deleted (`git status src/` has no dev-page changes).

### Art
- Attempt 1's grids, bands and cell are replaced. Head 24 x 20 rows of 38 (about 52%), big 5 x 6 eyes with a highlight `I` and iris `Y`, blush `T`, open mouth `M` (`#e86a5a`, Accent warm red), messy hair with cowlick and light rim `R`, white jacket with black sleeves, a plus-shaped blue badge, black trousers, white shoes. Own-built from parts (head, torso, arms, legs, composited with `stamp`), original, not traced.
- Walk: 4 frames per direction, legs alternate (one leg lifted per step), arms swing, frame 2 bobs 1 px. `sit` = both hands raised beside the head. `sleep` = lying on his side, eyes closed.
- Real heights: walk 37-38, sit 38, sleep 13. `PET_BANDS.chibi_boy` = walk [36,40], sit [36,42], sleep [13,13], walkY1 [47,47] (pinned by test).

### Deviation from the plan
- Sleep cell is 32 x 16 (anchor `[0, 16]`, registry `tiles: null`), not 32 x 24: the boy is 13 px tall, and with a 24 px cell the "zzz" (placed from the frame box top) would float 11 px above him; with 16 px it is about 3 px above. Test pins it.

### Files touched
| File | Required because |
|---|---|
| `scripts/sprites/pets.mjs` | cells (`PET_CELLS`, `cellOf`, `atCell`), legend `I`/`M`, new grids, bands, preview tile height |
| `scripts/sprites/pets.test.ts` | tests listed below |
| `assets/art/export/pet.chibi_boy.*.png` (16) | export |
| `src/lib/sprites/keys.json` | 15 walk/sit entries `tiles [1, 1]` (pack accepts 32 x 48) |
| `public/sprites/office.png`, `office.json` | repack (every frame moved: the shelf packer sorts by height) |
| `docs/art/style-guide.md` | Pets section |
| `work/tickets/GAME-047/contact-pets.png`, `screenshots/*`, `impl-log.md` | review artefacts |

### Out-of-plan files
- `src/ui/announcements/officeScene.ts`: `OFFICE_ATLAS_VERSION` and the `x`/`y` of the 5 `SCENE_PROPS` (the repack moved the frames; its test compares them with `office.json`).
- `src/lib/sprites/wardrobe-sheet-frames.test.ts`: the "PET_SHEET_ANCHOR equals the anchor of every builtin pet.*" test now skips `pet.chibi_boy.*` (own cell; upload template stays 16 x 16).

### Tests added / changed (pets.test.ts)
cells per key, keys.json `tiles`, grid size per cell, height/bottom row/centring per cell, bands literal, upright, legs alternate (bottom 10 rows, y1 47), wave hands both halves, sleep eyes closed, every chibi pixel outlined, proportions (head 45-55%) and eye highlight, anchor per cell, atlas frame per cell, and a manifest block (taller than any `avatar.*` frame, feet on the tile bottom and centred for sit and walk, zzz just above the sleeping boy, click box 32 x 48, picker box height 48).

### Visual checks (busy room)
Boys beside sofas (waving), next to a character, at desks (head over the desk occluder), walking, in the picker stage. No renderer change was needed. Not checked: map top row with negative `y` (the kiosk precedent already draws such ops), sleeping on the map (covered by the zzz test and the picker shot).

### Checks
- format:check: exit 0 (oxfmt, 2661 files). typecheck: exit 0; check:layers: "2537 files, no violations". test: 1001 files passed, 10569 tests passed, 7 skipped. build: exit 0.

### Follow-ups
- GAME-048: add `chibi_boy` to lib `PET_IDS`, `wardrobe.test.ts`, `PET_NAMES` "Chibi boy", restore the lib-equals-script parity test (then the new `wardrobe-sheet-frames` exclusion stays).
- Click box is the whole 32 x 48 frame; a tighter box and an own wider shadow are renderer follow-ups.
- Resting position: a tall pet overlapping a chair tile is hidden partly behind the owner (OQ-253 unchanged).

### Scope self-check
- No renderer, seed, migration or lib `PET_IDS` change. The diff is dominated by grid data, PNGs and the atlas.

## Attempt 3 — 2026-12-17 (Ming: character a little narrower)

### Change
- Chibi boy about 4 px narrower in every frame; cells 32 x 48 / 32 x 16, height (38 / 13), proportions, outlines and centring kept. Only the Chibi boy grids in `scripts/sprites/pets.mjs` changed (head 24 -> 20 wide by dropping 2 hair columns per side, torso 12 -> 10, legs 6 -> 5 per leg, side torso 10 -> 8, wave arms moved 2 px inward, sleep head 16 -> 14 and body 17 -> 15). Eyes, blush and mouth unchanged, so the face stays readable. `PET_BANDS` and the tests needed no change (the 7 other pets' export PNGs are untouched: `git status` lists only `pet.chibi_boy.*`).

### Widths (bbox, px)
| Frame | Before | After |
|---|---|---|
| standing / walking (s, e, n) | 24 | 20 |
| wave (`sit`) | 30 | 26 |
| sleep | 30 | 26 |

All stay centred (x 6..25 standing, 3..28 wave and sleep).

### Commands
- `pnpm sprites:pets`, `pnpm sprites:pack --keep-atlas` (552 frames), `OFFICE_ATLAS_VERSION` -> `fdde4444d3eb`; `SCENE_PROPS` x/y unchanged (the repack did not move them). Golden snapshot unchanged (keys only).
- `contact-pets.png`, `screenshots/chibi-map.png` redone with the temporary, reverted `roommap-busy` demo edit and `next dev -p 3124` (server stopped, `git status src/app` empty). `screenshots/chibi-preview.png` is now a static pose strip (character body, stand, walk E, back, wave, sleep) from the committed atlas, because the old look-preview dev page no longer exists.

### Checks
- format:check exit 0; typecheck exit 0; check:layers "2539 files, no violations"; test: 1002 files passed, 10600 tests passed, 7 skipped; build: exit 0.

### Out-of-plan files
- `src/ui/announcements/officeScene.ts`: `OFFICE_ATLAS_VERSION` only (its test requires it to equal the atlas version).

### Scope self-check
- Only Chibi boy grids, their exports, the atlas, the version constant and review artefacts changed.
