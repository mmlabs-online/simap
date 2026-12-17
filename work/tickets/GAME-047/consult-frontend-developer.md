# Consult — frontend-developer (GAME-047)

## Findings (GAME-047 consult, read-only)

**How GAME-044 added pets (precedent, files to touch)**
- `scripts/sprites/pets.mjs`: `PET_IDS` (l.12-20), `PET_LEGENDS` (l.32-95, role letters per pet), `SHAPE` map (l.98), an own full-frame grid path `fullRows(id, anim, dir, frame)` (l.~381-658; helpers `at(rows, y1)` bottom-aligns any row count into 16 rows, `back(rows, map)` makes the n view from s), `PET_BANDS` (l.664-672), and the dispatch in `gridRows` (l.675: `if (id === "butterfly" || id === "snake" || id === "snowman") return fullRows(...)`). `PET_KEYS`, `keyRows`, the contact sheet (`PH = 10 + PET_IDS.length*...`, l.796) and the exporter loop over `PET_IDS`, so they pick up a new id with no change. The sheet grows by one row.
- Chibi boy should be a 4th full-frame path (`fullRows` branch plus the `gridRows` dispatch). Do NOT touch the cat/shiba/corgi paths (`SHAPES`, `legRows`, `GAIT_*`, `bottomAlign`): that keeps the 7 existing pets byte-identical.
- `src/lib/sprites/keys.json`: 16 new entries `pet.chibi_boy.{walk.{s,e,n}.{0..3},sit.{s,e,n},sleep}` with `{group:"pet", dir:null, layer:"avatar", tiles:null, blocks:false, shadow:false, optional:true}`, sorted alphabetically (after `pet.butterfly`, before `pet.corgi`). The pack rejects unknown export keys.
- Commands: `pnpm sprites:pets` then `pnpm sprites:pack --keep-atlas` (never without `--keep-atlas`). GAME-044: atlas 1024x543 -> 1024x560 for +48 frames, 536 frames. +16 frames ≈ +6 rows (~1024x566). Limit: `fitsCanvas` in `src/lib/sprites/zoom.ts`; width fixed at `ATLAS_WIDTH` 1024. Record before/after in impl-log.
- Golden snapshot `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` lists every registry key at 3 positions, twice. Regenerate with `pnpm vitest run src/lib/layout-editor/editor.golden.test.ts -u`; expect ~16 x 3 x 2 new lines only.

**Tests that pin the pet list or count (must be edited)**
- `scripts/sprites/pets.test.ts`: l.50-57 literal `PET_IDS`; l.65 `PET_KEYS` length `PET_IDS.length*16+1` (113 -> 129); l.70-76 lib-equals-script `PET_IDS` and `PET_LEGENDS` key order; l.176 "the 7 pets differ" (-> 8); the `PET_BANDS` per-pet band test (l.130). Export, atlas, `candidateKeys` and palette tests loop over `PET_KEYS` / `PET_IDS`. The palette test requires every pixel to be a style-guide section 3 colour, `OUTLINE` (`#2a3140`) or the shadow colour, never an INDEX grey.
- `scripts/sprites/committed-atlas.test.ts` l.457-481 ("every pre-GAME-044 frame is unchanged") hard-codes `488 + 48` and `/^pet\.(butterfly|snake|snowman)\./`; it fails after GAME-047. Follow GAME-044: new fixture `scripts/sprites/fixtures/atlas-before-game-047.json` (frameDigest of every frame of the committed atlas on `origin/main`, 536 frames, generated before any art change), a "every pre-GAME-047 frame is unchanged" test (`536 + 16`, new keys `/^pet\.chibi_boy\./` and in `PET_KEYS`), and update the GAME-044 test's totals/regex (allow `chibi_boy`, or "new keys are in PET_KEYS"). `src/lib/validate/sprite-manifest.test.ts` should be fine at 552.
- `src/lib/sprites/wardrobe.test.ts` l.73-80: literal `PET_IDS`.
- "7 existing pets unchanged" is guaranteed by the fixture test plus an empty `git diff --stat main -- assets/art/export/pet.{cat_*,shiba*,corgi*,butterfly*,snake*,snowman*,shadow.png}`.

**BLOCKER-LEVEL conflict: adding `chibi_boy` to lib `PET_IDS` (`src/lib/sprites/wardrobe.ts:60`)**
The lib `PET_IDS` is consumed by seed code owned by GAME-048:
- `src/lib/wardrobe/seed.ts:30` `PET_NAMES: Record<(typeof PET_IDS)[number], string>` fails typecheck without `chibi_boy`; `SEED_PET_ITEMS = PET_IDS.map(...)` gains an 8th item.
- `src/lib/wardrobe/seed.test.ts:40-51` and `src/server/wardrobe/pets.db.test.ts` would disagree with the DB seeded by migrations `20261216120000` / `20261217140000` (7 pets); `scripts/schema-check.mjs` and `character-options-edit.db.test.ts` pin 7 pets.
- So `chibi_boy` in lib `PET_IDS` in GAME-047 turns `pnpm test:db` red until GAME-048 lands, and breaks "Out of scope: seeding" (R4).
- GAME-044 solved this (its plan option b): lib `PET_IDS` stayed, script `PET_IDS` led, the parity test became a prefix test (`PET_IDS.slice(0, LIB.length)` equals LIB; the rest is exactly the new ids), and the seed ticket restored equality. Recommend the same: script `PET_IDS` gets `chibi_boy`; lib `PET_IDS` and `seed.ts` stay at 7 until GAME-048; parity test is a prefix test with `rest == ["chibi_boy"]`; `PET_KEYS equals PET_IDS.flatMap(itemKeys)` iterates over the script ids. The planner should state this conflict with the ticket text explicitly.
- The dev demo (`src/app/dev/roommap-busy/*`) cycles lib `PET_IDS`, so the chibi boy does not appear there. For the in-map screenshot use the contact sheet plus a one-off scratch page/Playwright that sets `pet: "pet.chibi_boy"`, or a local, uncommitted override.

**What breaks because of other ids?**
- `FLYING_PETS` (`src/lib/sprites/pet.ts:35`) is `["pet.butterfly"]`; `pet.chibi_boy` is not flying. Optionally add it to the not-flying assertions (`pet.test.ts:139-141`, `pet-fly.test.ts:135`). No seeds, pickers or other code key on the pet list; picker/preview use `itemKeys`/`sheetFrames` generically; `PET_SHEET_ANCHOR` requires anchor `[8,16]`, which pack gives.
- `candidateKeys` resolves `w` via flipped `e`; check the mirrored badge/arm/cowlick on the contact sheet.

**What a ~14 px humanoid needs**
- Bands: `chibi_boy: { walk: [h,h], sit: [...], sleep: [...], walkY1: [15,15] }`, tightened to real min/max ±1 after drawing. Start: walk [13,14], sit [14,14], sleep [7,9]. Sit/sleep touch row 15; walk `y1` 15. s/n frames centred within 2 px (`|x0 + x1 + 1 - 16| <= 2`), which waving arms must respect.
- Walk: legs alternate in frames 1 and 3 (both differ from frame 0 in every direction); frame 2 a passing pose. 3 rows of legs with white shoes on row 15.
- `sit` = waving both hands (s: both arms up beside the head; e: near arm raised; n: back view, arms up). `sleep` = curled up, eyes closed, ~8-10 x 7-9 px.
- Budget at 14 px: head ~7-8 px, body 4, legs 2; badge 1-2 px. Black hair/trousers lose the edge on the dark panel: use a lighter rim like `cat_black` (`O: "#8b95a7"`) or `#3a4250`/`#262b33` hair with a `#8b95a7` outline. Candidate legend: `O` outline, `H` hair `#3a4250`, `J` hair shade `#262b33`, `W` jacket `#fbf7f0`, `S` jacket shade `#d2d8e0`, `K` sleeves/trousers `#3a4250`, `E` eye brown (check section 3), `T` blush `#e8b8a0`, `L` skin `#f3e6d0` (confirm section 3), `U` badge `#5a7bd6`, shoes `#fbf7f0`.

## Recommendations
1. Stay inside the pets pipeline: new `fullRows` branch for `chibi_boy`; fixture test; no change to the 6 other pets' code paths (AC 5).
2. Fixture first (`atlas-before-game-047.json`, 536 frames, from `origin/main`), then art, `pnpm sprites:pets`, `pnpm sprites:pack --keep-atlas`, golden `-u`. Regenerate the fixture right before the final pack if a rebase brings new atlas frames.
3. Do not add `chibi_boy` to lib `PET_IDS` / `seed.ts` here; update the `pets.mjs` comment and make the parity test a prefix check; GAME-048 does the lib change.
4. New tests: `PET_KEYS` exactly 129 keys with `chibi_boy` after `snowman`, no `.w`; walk legs alternate (frames 1 and 3 differ from 0 in s/e/n, and from each other); `sit.*` differs from walk frame 0 in the arm rows (arms up); sleep `y1` 15 with closed eyes; `PET_BANDS.chibi_boy` literal; old pets' bands unchanged; the contact-sheet copy test points to `work/tickets/GAME-047/contact-pets.png` (8 rows).
5. Style guide l.419-446: heading `(GAME-038, GAME-044, GAME-047)`; 8 pets; ids list; Chibi boy palette; bands; own full-frame grid with legs.
6. PR: contact sheet plus an in-map screenshot under `work/tickets/GAME-047/screenshots/` (`?raw=true` links); Ming's likeness verdict recorded before merge (D138).

## Risks
- Likeness: at 14 px only hair, white jacket, black sleeves and blue badge survive. Waving arms in `sit.s` must stay within 16 px width and the ±2 px centring.
- Dark-background readability of black hair and trousers (needs a light rim).
- Lib `PET_IDS` vs DB seed drift: `test:db` and `schema:check` pin 7 pets.
- Hard-coded totals in `committed-atlas.test.ts` fail until edited.
- Another ticket repacking the atlas forces re-running fixture and pack (binary PNG conflicts).
- Mirroring of asymmetric details in `w`.

## Open questions
1. Confirm the lib `PET_IDS` / `seed.ts` change belongs to GAME-048 (recommended), not GAME-047 as the ticket text says.
2. Chibi boy in the dev busy demo / picker preview for the screenshot? Needs a scratch page or an uncommitted override.
3. Exact section-3 colours for black hair/trousers and skin; may the rim be `#8b95a7` as in `cat_black`?
4. May the humanoid reach 14 px in walk and sit (OQ-251 says about 10-14 px)?
