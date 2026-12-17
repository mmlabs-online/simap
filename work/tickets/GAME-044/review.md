## Attempt 1 — 2026-12-17
Verdict: PASS

Reviewed commit f5cda82b (on plan commit 9b204081), branch `claude/keen-ride-a9979z`. `origin/main` (70f59fd8) has moved
only `work/backlog.md` and `work/batches/` since the merge base 5370e49f, so the fixture and atlas base are current.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format." (2618 files)
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, "check-layers: 2495 files, no violations"
- `pnpm test`: exit 0, "Test Files 987 passed | 1 skipped (988)", "Tests 10385 passed | 7 skipped (10392)". This matches impl-log.
- `pnpm build`: exit 0
- Extra: `pnpm sprites:pets` re-run, then `git status --porcelain` is empty (exports and preview are reproducible).

### Acceptance criteria
- [x] 1a 3 pets x 16 frames exported from the grids. Evidence: 48 new `assets/art/export/pet.{butterfly,snake,snowman}.*.png`; a re-run of `sprites:pets` leaves the tree clean; `scripts/sprites/pets.test.ts:193` "export PNGs: exactly PET_KEYS, each byte-equal…" passes.
- [x] 1b Packed with `--keep-atlas`. Evidence: `scripts/sprites/committed-atlas.test.ts` "pack --keep-atlas over the committed atlas reproduces office.png and office.json byte for byte" passes; the atlas has 536 frames (488 + 48).
- [x] 1c Never recolourable. Evidence: `pets.test.ts:110` "never an INDEX grey" passes over all 113 keys; legends in `scripts/sprites/pets.mjs` (butterfly/snake/snowman blocks after l.67) use only section 3 colours plus the outline.
- [x] 2a Each pet has tight bands. Evidence: `PET_BANDS` `scripts/sprites/pets.mjs:664`; `pets.test.ts:122` (literal starter bands) and `pets.test.ts:132` (per-pet band and y1) pass. I measured every frame independently (scratchpad script over `buildFrame`). The real min-max heights are butterfly walk 7-8 / sit 8 / sleep 5, snake walk 8-9 / sit 9-10 / sleep 6, snowman walk 12-14 / sit 12 / sleep 10. `PET_BANDS` equals these exactly, so each band is as tight as it can be (0 px slack).
  - Snake deviation: the walk band is [8,9] where the plan table said [4,7]. impl-log justifies it: a 7-row snake with a face read as a blob. This is acceptable because the plan told the implementer to shrink the bands to the real min-max and record them, which is what was done. Sit [9,10] is inside the plan's [6,10] and sleep 6 is inside [4,7]. The style guide records the final bands (`docs/art/style-guide.md:441`).
- [x] 2b Reads on light and dark. I looked at `work/tickets/GAME-044/contact-pets.png`, including zoomed crops. All three pets stay visible on both panels. The weaker poses are listed below for Ming. None of them disappears.
- [x] 3 Contact sheet support. Evidence: `pets.test.ts:256` compares the ticket copy byte for byte with `buildPreview()` and passes; the sheet has 7 rows. Ming's answer (D138) is collected on the PR, after this review.
- [x] 4a `candidateKeys` fallback (`w` = mirrored `e`). Evidence: `pets.test.ts:223` passes and loops over all 7 pets.
- [x] 4b Atlas size. Evidence: `pets.test.ts:218` "atlas is ATLAS_WIDTH wide and fitsCanvas" passes. The atlas grew from 1024 x 543 to 1024 x 560 (+17 rows, plan estimated about +12). I confirmed both sizes myself.
- [x] 4c Tests pin the key list. Evidence: `pets.test.ts:66` (`toHaveLength(113)` plus the explicit 7-id order) and `src/lib/sprites/registry.test.ts:40`.
- [x] 5 Existing frames unchanged.
  - `git diff --stat origin/main...HEAD` over `pet.cat_*`, `pet.shiba*`, `pet.corgi*` and `pet.shadow.png` is empty, and no export under `assets/` was modified or deleted.
  - I rebuilt the fixture independently: `frameDigest` over every frame of `origin/main:public/sprites/office.{png,json}` gives 488 frames, and all 488 match `scripts/sprites/fixtures/atlas-before-game-044.json`. For every one of those frames, the new atlas has the same digest, w/h/anchor/head/tiles/blocks and source.
  - `committed-atlas.test.ts:457` "every pre-GAME-044 frame is unchanged" passes.
  - 77 old frames moved to new x/y positions in the repack, with identical pixels. The atlas version bump (below) covers the cache.
- [x] 6 Motion.
  - Evidence: `pets.test.ts:169` (walk frames differ), `pets.test.ts:150` (butterfly walk y1 is 12 or 13, sit and sleep are on row 15), `pets.test.ts:158` (snowman base on row 15, squash/stretch). All pass.
  - My measurements agree: butterfly walk y1 is {12, 13}, snowman walk heights are {12, 13, 14} on y1 15, and the snake side wave shifts by phase (`snakeBodyE`).
- [x] 7 Style guide. Evidence: `docs/art/style-guide.md:419-442` gives the 7 ids in D218 order, the colours, the motion and the bands.
- [x] 8 All checks green (above).

### Out-of-plan files (task item 1)
- `src/lib/sprites/registry.test.ts:40`: the literal `65` becomes `113`. Needed because the 48 `keys.json` entries add pet keys. Correct, since 7 x 16 + 1 = 113.
- `src/lib/validate/sprite-manifest.test.ts:11-12`: the fake manifest laid frames out at `x = i * 2`.
  - With the larger `FRAME_KEYS`, that runs past `ATLAS.w = 1024`, and the validator rejects it (`src/lib/validate/sprite-manifest.ts:129`).
  - The fix wraps at 500 per row (max x 999 < 1024, 1 px frames, 2 px pitch). It is a test fixture change only, with no change to validator behaviour. Correct and needed.
- `src/ui/announcements/officeScene.ts:8`: `OFFICE_ATLAS_VERSION` becomes `9ce870882dfa`, which equals `meta.version` of the new `public/sprites/office.json` (I confirmed it). `src/ui/announcements/officeScene.test.ts:25-30` enforces this.
  - Needed because the repack changes the version. This is the known coupling for every repack, and it also busts the cache for the 77 moved frames.
  - The change is a one-line constant, with no renderer or behaviour change.

### R4 (task item 4)
`git diff --stat origin/main...HEAD` over `src/lib/sprites/wardrobe.ts` and its test, `src/lib/wardrobe/**`,
`db/migrations/**`, `scripts/schema-check.mjs`, `src/app/dev/roommap-busy/**`, `src/lib/sprites/pet.ts`,
`scripts/sprites/placeholders.mjs`, `src/server/**` and `src/app/**` is empty.
- Lib `PET_IDS` is untouched. The script `PET_IDS` is a checked superset (`pets.test.ts:70`).
- The only `src/ui` change is the version constant above.
- `keys.json` gains exactly 48 entries with the planned shape (`group: pet`, `layer: avatar`, `optional: true`, …), sorted from l.3725.
- The golden snapshot adds only `pet.{butterfly,snake,snowman}.*` lines.
- The starter pet code paths in `pets.mjs` are untouched: `gridRows` (`scripts/sprites/pets.mjs:675`) dispatches the 3 new ids to `fullRows` before the old path.

### Contact sheet: art findings for Ming (not blocking; Ming decides at the PR, D138)
- Butterfly is the weakest of the three.
  - It is much smaller than the other pets (7-8 px tall walking, 5 px asleep, against 11-12 px for the starters).
  - The `closed` wing frame (walk frame 2, s/n) is a tiny blue dot.
  - In the e/w view the brown body and antennae read as a stick, more than wings, especially on dark, where the `#2a3140` outline is lost.
  - Sleep (flat, wings folded sideways) reads more like a small fish or leaf than a butterfly.
  - The open-wing frames read well on both panels.
- Snake: the side views (walk e/w, sit e) read clearly as a snake on both panels.
  - The s/n walk views read as a green blob ("ghost" or thumb shape). Only the 3-row tail changes between frames, so the slither in s/n is hard to see.
  - The n view has no face and is an even plainer green bell.
  - Sleep is a low mound, readable but generic.
- Snowman reads best of the three on both panels. The outline makes it hold on the light panel. Hat, scarf and carrot survive the `w` mirror, and squash/stretch is visible.
- On the dark panel all three new pets lose their dark outline (as the starters do). They still read because their fills (blue, green, off-white) contrast with the floor.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: only scripts, data and test files plus one `src/ui` constant changed, with no new imports, and `check:layers` is clean.
- R2, R3, R6 and R7 are not applicable.
- R4 holds (above).
- R5: green checks, and the new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- The starter pets' `PET_BANDS` stay at the old wide literals (walk [10,14], sleep [5,12]), while their real heights are walk 11-12 and sleep 6. This is intentional per the plan (pinned literals), so it is not tight for those pets. Tightening is not in scope.
- The atlas grew by 17 rows against the plan's estimate of about 12. It is still within `fitsCanvas`.

### Follow-ups (out of scope)
- GAME-045: restore the lib/script `PET_IDS` equality in `scripts/sprites/pets.test.ts:70` when seeding the 3 pets.
- If Ming asks for butterfly or snake redraws, the work is grid edits, a regenerate, a repack and a new `OFFICE_ATLAS_VERSION`. The fixture stays valid because it covers only pre-GAME-044 frames.
