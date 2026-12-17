# Impl log — GAME-049

## Attempt 1 — 2026-12-17

Base commit before GAME-049's first change: `68e075e3` (branch `claude/practical-archimedes-h49oet`). Atlas before: 552 frames,
1024 x 587 px. After: 568 frames (the 16 `pet.coat_boy.*`), 1024 x 604 px, `meta.version` `0cd6121653b4`.

### Files touched
| File | Required because |
|---|---|
| `scripts/sprites/fixtures/atlas-before-game-049.json` | New, made first from the committed atlas (552 frames) with the `frameDigest` method of GAME-047's fixture; AC 5 |
| `scripts/sprites/committed-atlas.test.ts` | Totals and regexes now include `coat_boy`; new "every pre-GAME-049 frame is unchanged" |
| `scripts/sprites/pets.mjs` | `coat_boy` in `PET_IDS`, `PET_CELLS`, `PET_LEGENDS`, `SHAPE`, `fullRows`, `PET_BANDS`, `gridRows`; new `CO_*` grids, `coatStand`, `coatSleep`, `coatRows`. No `CB_*` grid, helper or timing array edited |
| `scripts/sprites/pets.test.ts` | Human-pet parameterisation, new coat_boy tests, counts 145 |
| `assets/art/export/pet.coat_boy.*.png` (16) | `pnpm sprites:pets` output |
| `src/lib/sprites/keys.json` | 16 `pet.coat_boy.*` entries (`tiles [1, 1]` walk/sit) |
| `public/sprites/office.png`, `office.json` | `pnpm sprites:pack --keep-atlas` |
| `src/ui/announcements/officeScene.ts` | `OFFICE_ATLAS_VERSION` and `SCENE_PROPS` x of `window.double`, `whiteboard`, `plant.tall` (repack moved them; `officeScene.test.ts` forced it) |
| `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` | `-u`; only `pet.coat_boy.*` lines added (+128) |
| `src/lib/sprites/registry.test.ts`, `pet.test.ts`, `wardrobe-sheet-frames.test.ts` | Forced count 145, not-flying list, own-cell exclusion |
| `docs/art/style-guide.md` | Pets section: Coat boy ids, cell, palette, look, bands |
| `work/tickets/GAME-047/contact-pets.png` | Refreshed 9-row sheet (test-pinned path) |
| `work/tickets/GAME-049/screenshots/coat-map.png`, `coat-preview.png` | UI PR screenshots |
| `work/tickets/GAME-049/impl-log.md` | This file |

Temporary, reverted: `src/app/dev/roommap-busy/BusyRoomDemo.tsx` and `busy-fixture.ts` (mixed both boys for the map
screenshot; `git checkout --`, `git status src/` shows none of them).

### Art notes
Original chibi art after the concept picture, not traced. Head 20 x 20 (half the height), messy black hair with a
parted fringe and a strand between the eyes, big blue eyes (lid, iris, pupil, lower iris, white highlight), blush,
closed smile; beige coat with shade, grey hoodie with zip and ribbed hem, striped shirt, black cargo trousers with a
pocket flap, dark shoes with a light sole rim. `sit` = standing, fist on the lapel (viewer's left in s), the other arm
ends in the pocket; n shows the elbow out. Sleep: side face with a closed eye, coat over the body. Measured heights:
walk 37-38, sit 38, sleep 13; bands keep the planned start values. Redrawn after the first look: eyes (boxed lids
read hollow), fist (merged with the coat colour, now outlined and shaded), e torso top row.

### Tests added / changed
- `pets.test.ts`: "PET_KEYS is exactly the 145 keys ..." (edited), parity remainder, keys.json shape, "pet cells: human pets ..." (edited), "PET_BANDS.coat_boy literal" (new), the upright / legs alternate / sleep / outlined / proportions tests now run for both boys, new "coat_boy sit: one hand holds the coat ...", "coat_boy look: blue iris, long beige coat, closed smile", "coat_boy: standing width 18-22 px, centred", "the 9 pets differ in every frame", manifest block `describe.each(HUMAN_PETS)`.
- `committed-atlas.test.ts` › "every pre-GAME-049 frame is unchanged" (552 frames), the two edited totals.
- `registry.test.ts` 145, `pet.test.ts` not flying, `wardrobe-sheet-frames.test.ts` exclusion.

### Checks (actual output summary)
- format: `pnpm format:check` exit 0 ("Finished ... on 2668 files")
- typecheck: `pnpm typecheck` exit 0; `pnpm check:layers`: "2543 files, no violations"
- test: `pnpm test` exit 0, "Test Files 1003 passed | 1 skipped; Tests 10618 passed | 7 skipped"
- build: `pnpm build` exit 0 (route table printed, no errors)
- `git status --porcelain assets/art/export` after `pnpm sprites:pets`: only new `pet.coat_boy.*` files; the 8 other pets are byte-identical (fixture test green).

### Pose strip (redo)
Scratchpad script: read `public/sprites/office.json`, write an HTML page with one div per frame
(`background: url(office.png) -x*4px -y*4px / 4096px auto; image-rendering: pixelated`, 4x) on a `#eef1f5` and a `#202a3a`
band, frames `avatar.body.stand.s`, `pet.chibi_boy.walk.s.0`, `pet.coat_boy.walk.s.0`, `walk.e.1`, `walk.n.0`, `sit.s`, `sit.e`,
`sit.n`, `sleep`; Playwright screenshot. Map shot: temporary demo edit, `next dev -p 3124`, `deviceScaleFactor: 5` clip.

### Out-of-plan files
None. (`SCENE_PROPS` and the snapshot are plan items.)

### Follow-ups (noticed, not done)
- Facing west the renderer mirrors `e`, so the lapel hand is his left hand there; a true west pose needs a `w` key.
- The pose strip's character frame is the grey placeholder body (`avatar.body.stand.s`), not a dressed character.
- GAME-048: add `coat_boy` ("Coat boy") to lib `PET_IDS`, `wardrobe.test.ts`, `PET_NAMES`; parity remainder becomes `[]`.

### Scope self-check
- Could the diff be smaller? No: grid data, 16 PNGs, atlas and snapshot are the bulk, as in GAME-047.
