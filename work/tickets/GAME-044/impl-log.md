## Attempt 1 — 2026-12-17

### Commands
- Fixture: a scratchpad script (not committed) wrote `frameDigest` (`pack.mjs`) of every frame of the committed
  `public/sprites/office.{png,json}` into `scripts/sprites/fixtures/atlas-before-game-044.json` before any art change.
  `origin/main` atlas was identical to the working tree atlas. Frame count: 488. Atlas before: 1024 x 543.
- `pnpm sprites:pets`, then `pnpm sprites:pack --keep-atlas` (536 frames = 488 + 48). Atlas after: 1024 x 560 (+17 rows).
- `pnpm vitest run src/lib/layout-editor/editor.golden.test.ts -u`: only `pet.{butterfly,snake,snowman}.*` lines added.
- Contact sheet: `.cache/sprites/pets-preview.png` copied to `work/tickets/GAME-044/contact-pets.png` (7 rows).

### Files touched
| File | Required because |
|---|---|
| `scripts/sprites/pets.mjs` | 3 ids, legends, SHAPE, full-frame grids (`fullRows`), `PET_BANDS` export |
| `scripts/sprites/pets.test.ts` | Plan tests: 113 keys, prefix check, per-pet bands, butterfly lift, snowman squash/stretch, 7 pets differ, ticket copy path |
| `scripts/sprites/committed-atlas.test.ts` | "every pre-GAME-044 frame is unchanged" |
| `scripts/sprites/fixtures/atlas-before-game-044.json` | New fixture (488 frames) |
| `assets/art/export/pet.{butterfly,snake,snowman}.*.png` | 48 new exports |
| `src/lib/sprites/keys.json` | 48 registry entries |
| `public/sprites/office.png`, `office.json` | Repack with `--keep-atlas` |
| `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` | Regenerated, 384 added lines, pet keys only |
| `docs/art/style-guide.md` | Pets section: 7 pets, colours, motion, bands |
| `work/tickets/GAME-044/contact-pets.png` | Review sheet for Ming (D138) |

### Colours (all section 3; recorded as the plan asks)
- Butterfly: wings `#38bdf8`, shade `#7d98e3`, spots `#f2c14e`, body and antennae `#a86d36`, outline `#2a3140`.
- Snake: back `#4ea56b`, spots/shade `#337a4d`, highlight `#7cc893`, belly `#f3e6d0`, blush `#e8b8a0`, tongue `#d64a52`, dark eyes (not yellow: a yellow pixel is lost on the green head).
- Snowman: snow `#fbf7f0`, shade `#d2d8e0`, outline `#2a3140`, scarf and hat band `#e86a5a`, hat `#5a7bd6`, carrot `#f59e0b`, arms `#a86d36`.

### Final bands (visible height; walk y1)
| Pet | walk | sit | sleep | walk y1 |
|---|---|---|---|---|
| cat_orange, cat_black, shiba, corgi | 10-14 | 8-14 | 5-12 | 15 |
| butterfly | 7-8 | 8 | 5 | 12 or 13 |
| snake | 8-9 | 9-10 | 6 | 15 |
| snowman | 12-14 | 12 | 10 | 15 |
The snake walk band is taller than the plan table ([4,7]): a head with a face and a curving body does not read in 7 rows
(first draft read as a flat blob). Sit and sleep are exactly as the table says for sleep, one row over for sit.

### Tests added / changed
- `pets.test.ts` › 113 keys; prefix check; literal bands of the 4 starters; bands per pet; butterfly lift; snowman base on row 15 and squash/stretch; "the 7 pets differ in every frame"; contact sheet path.
- `committed-atlas.test.ts` › "every pre-GAME-044 frame is unchanged".

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0 (`pnpm typecheck`).
- check:layers: 2495 files, no violations.
- test: Test Files 987 passed | 1 skipped; Tests 10385 passed | 7 skipped.
- build: exit 0.
- `git diff --stat` on the 4 starter pets' exports: empty.

### Out-of-plan files
- `src/lib/sprites/registry.test.ts`: a literal `toHaveLength(65)` of pet keys became 113 (full `pnpm test` failed on it).
- `src/lib/validate/sprite-manifest.test.ts`: its fake manifest placed frames at `x = i * 2` on a 1024-wide atlas; with 536 frames this runs off the atlas. Now `x = (i % 500) * 2, y = floor(i / 500) * 2`.
- `src/ui/announcements/officeScene.ts`: `OFFICE_ATLAS_VERSION` must equal the new `office.json` meta.version (`9ce870882dfa`), enforced by two tests.

### Follow-ups (noticed, not done)
- GAME-045 must restore the lib `PET_IDS` equality in `pets.test.ts`.
- Any later repack changes `OFFICE_ATLAS_VERSION` again (already a known coupling).

### Scope self-check
- Could the diff be smaller? No: it is grid data, 48 PNGs, atlas, snapshot and registry entries.
- Diff size: see `git diff --stat`.
