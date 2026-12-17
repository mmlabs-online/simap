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
