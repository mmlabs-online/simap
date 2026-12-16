# Implementation log — GAME-038

## Attempt 1 — 2026-12-16

### Commands
- Fixture BEFORE any change: one-off scratchpad node module (not committed) with `frameDigest` of `scripts/sprites/pack.mjs` over every frame of the committed `public/sprites/office.{png,json}`, writing `scripts/sprites/fixtures/atlas-before-game-038.json`: 423 frames, atlas 1024 x 521.
- Art: `pnpm sprites:pets` ("65 frames"), `pnpm sprites:pack --keep-atlas`: "488 frames (68 export, 331 map, 89 placeholder)" (423 + 65). Atlas height 521 before, 538 after (width 1024, far inside the 8192 / 16 777 216 canvas limits).
- Contact sheet (D138): `.cache/sprites/pets-preview.png`, copied to `work/tickets/GAME-038/contact-pets.png`. Looked at it: all 4 pets read in s/e/n walk, sit and sleep; the black cat is low contrast on the dark panel (outline `#2a3140` against `#353b45` body), which is expected for a black cat.
- `pnpm vitest run src/lib/layout-editor/editor.golden.test.ts -u`: the golden lists every registry key; only the 65 `pet.*` lines (`layout_unknown_sprite`, not placeable) were added.

### Colour choices (all section 3)
Outline `#2a3140`. Orange cat `#c98a4b` / `#a86d36` / `#f3e6d0`; black cat `#353b45` / `#262b33` / `#4a515d`, eyes `#f2c14e`; Shiba `#d29a62` / `#b98450` / `#fbf7f0`; Corgi `#c98a4b` / `#a86d36` / `#fbf7f0`; ear and nose `#e8b8a0` (Shiba/Corgi nose = outline). `pet.shadow`: `#202a3a` at alpha 78, the alpha read from the committed `avatar.shadow`.

### Files touched
| File | Required because |
|---|---|
| `scripts/sprites/pets.mjs` | New generator: grids, `PET_KEYS`, `buildFrame`, `buildPreview`, `main` |
| `scripts/sprites/pets.test.ts` | New tests (AC 1, 2, 3) |
| `assets/art/export/pet.*.png` (65) | Generated exports |
| `src/lib/sprites/keys.json` | 65 registry entries (pack rejects unknown export keys) |
| `src/lib/sprites/wardrobe.ts`, `wardrobe.test.ts` | `PET_IDS`, `ItemSlot`, pet branch of `itemKeys` |
| `scripts/sprites/placeholders.mjs`, `placeholders.test.ts` | Pet drawer so the whole-registry placeholder pack (`pack.test.ts`) keeps working; `pet.shadow` is not outlined |
| `scripts/sprites/registry.test.ts`, `src/lib/sprites/registry.test.ts` | Optional-key set; pets not placeable |
| `scripts/sprites/fixtures/atlas-before-game-038.json` | Pre-change frame digests |
| `scripts/sprites/committed-atlas.test.ts` | Totals, allowlists, new "every pre-GAME-038 frame is unchanged" |
| `public/sprites/office.png`, `office.json` | Repacked with `--keep-atlas` |
| `package.json`, `CLAUDE.md`, `.claude/loop.config.md`, `docs/art/style-guide.md` | Docs and script as in plan |
| `work/tickets/GAME-038/contact-pets.png` | Review sheet for Ming |

### Tests added / changed
- `pets.test.ts`: key list, lib parity, registry shape, grids, palette, height/feet/centring, walk frames differ, pets differ, exports byte-equal, atlas pixels, atlas size, `candidateKeys` incl. `w` mirroring, contact sheet copy.
- `wardrobe.test.ts` itemKeys for slot pet; `registry.test.ts` (both); `placeholders.test.ts` pet placeholders; `committed-atlas.test.ts` pre-GAME-038 frames.

### Checks (actual output summary)
- typecheck: `pnpm typecheck && pnpm check:layers` ok ("check-layers: 2431 files, no violations")
- format:check: ok ("Finished ... on 2550 files")
- test: "Test Files 958 passed | 1 skipped; Tests 9896 passed | 7 skipped"
- build: ok (exit 0)

### Out-of-plan files
- `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` — the golden enumerates every registry key; +520 lines, only the 65 pet keys.

### Follow-ups (noticed, not done)
- Cat and Shiba silhouettes are close at 1x (colour and ears differ); Ming's review may ask for redraws (grid edits only).
- Sleep frame is not centred (it is a side view, mirrored by facing); GAME-040 may need a per-frame offset.

### Scope self-check
- Could the diff be smaller? No: the size is grid data, 65 generated PNGs, the atlas and the golden snapshot.
- Diff size: see `git diff --stat`.

## Attempt 2 — 2026-12-16 (rebase fallout, not a review finding)

SIM-220 (#491) redrew a kiosk frame on main. After rebasing onto origin/main (8afeae3e) and re-running `pnpm sprites:pack --keep-atlas` (488 frames), "every pre-GAME-038 frame is unchanged" failed because the fixture came from the pre-SIM-220 atlas.

- Regenerated `scripts/sprites/fixtures/atlas-before-game-038.json` from `git show origin/main:public/sprites/office.{png,json}` with `frameDigest` of `pack.mjs` (423 frames). Diff: one frame, `source` placeholder -> export and its `sha`.
- No art or other test changed.
- Checks: format:check ok; typecheck ok; check:layers "2463 files, no violations"; test "Test Files 972 passed | 1 skipped; Tests 10020 passed | 7 skipped"; build ok.
- Scope self-check: one fixture file, nothing else.
