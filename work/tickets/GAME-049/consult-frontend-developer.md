# Consult — frontend-developer (GAME-049)

## Findings

**State of the branch.** `chibi_boy` is wired end to end: script `PET_IDS`, `PET_CELLS`/`cellOf`, `atCell`, `mirror`, `stamp`, `legUnit`/`legUnitE`, `CB_E_LEGS`/`CB_S_LEGS`, the `CB_HEAD_*`/`CB_TORSO_*` parts, `fullRows` dispatch, `SHAPE`, `PET_BANDS`, `PET_LEGENDS`, `tileH` in the preview, keys.json `tiles`, manifest tests. Final chibi dims after Ming's narrowing: walk 20 wide x 37-38 tall (x 6..25), wave 26 wide, sleep 26 x 13 in a 32x16 cell, feet on row 47.

**Reuse vs new for coat_boy**
- Reuse as-is (no chibi_boy edit): `stamp`, `mirror`, `atCell`, `legUnit`, `legUnitE`, `CB_E_LEGS`/`CB_S_LEGS`/`CB_S_SWING`, layout constants (head x=6, top 10, torso x=11/12, `ty = top + 20`, legs 11/16 (s) and 13/14 (e)).
- Do not edit `CB_*` arrays: copy into `CO_*` parts (head, torso, arms change: blue eyes, smile, coat), so chibi_boy stays byte-identical (pre-GAME-047 frame test and export diff check this).
- `CO_HEAD_S` can derive from `CB_HEAD_S` by `.map` letter substitution (eye rows, smile row), same silhouette (head 45-55% of height); make the hair messier with a different cowlick/fringe so the boys are not clones.
- Add `coatStand(anim, dir, frame)` / `coatSleep()` next to `chibiStand`, a `coat_boy` branch in `fullRows`; extend `SHAPE`, the `PET_IDS` literal; `PET_CELLS.coat_boy = { walk: [32, 48], sit: [32, 48], sleep: [32, 16] }`.
- Generalise hard-coded `"chibi_boy"`: `buildFrame` uses `cellOf`; `PET_BANDS` needs `coat_boy`; the ~l.942 `id === … "chibi_boy"` dispatch needs `coat_boy` (check what it does); `tileH` is generic.

**Tests that pin lists or counts (`pets.test.ts` unless noted)**
- l.55-73: key list and the `129` literal → 9 ids * 16 + 1 = **145**; add `"coat_boy"`.
- l.77-80 prefix parity: remainder `["chibi_boy", "coat_boy"]`.
- l.94, l.105-107: regex/cell tests → `/^pet\.(chibi_boy|coat_boy)\./` or a `HUMAN_PETS` list (walk/sit `[1,1]`, sleep `null`).
- l.230-312 `chibiKeys`/`standing` block and l.391 `standingKeys`: loop over both ids (upright, outline, bottom row 47, sleep y1 15, no E/I).
- l.251 "sit waves both hands" is chibi-only; coat_boy gets its own rest-pose test (one raised hand holding the lapel, one in the pocket); do not assert hands on both halves.
- l.301 proportions: parameterise by id; coat_boy's blue iris letter plus highlight `I`.
- l.314 "8 pets differ": generic; rename, check the 9-way comparison.
- Band literal: add `PET_BANDS.coat_boy` (start walk [36,40], sit [36,42], sleep [13,13], walkY1 [47,47]; pin real values).
- `src/lib/sprites/registry.test.ts:40` 129 → 145; `src/lib/sprites/pet.test.ts:144` add `"pet.coat_boy"` to not-flying; `src/lib/sprites/wardrobe-sheet-frames.test.ts:106` exclusion regex covers both humans (upload template stays 16x16).
- Manifest block (l.395-453) is chibi-only: loop over both prefixes (feet on tile bottom, taller than avatars, sleep zzz).
- Palette test (l.131): section 3 plus outline/shadow only.

**Fixture and atlas test (`committed-atlas.test.ts`)**
- Pre-GAME-047 test (`536 + 16`, `^pet\.chibi_boy\.`) → `536 + 32`, `/^pet\.(chibi_boy|coat_boy)\./`; GAME-044 totals → `488 + 48 + 32`.
- New fixture `scripts/sprites/fixtures/atlas-before-game-049.json` from the **current branch atlas** (552 frames incl. chibi_boy), generated BEFORE the first pack with the same `frameDigest` method; test "every pre-GAME-049 frame is unchanged" (`552 + 16`, new keys `/^pet\.coat_boy\./`). This proves the 8 existing pets are untouched. Keep older fixtures.

**keys.json.** 16 `pet.coat_boy.*` entries beside chibi_boy's (`group pet, dir null, layer avatar, blocks false, shadow false, optional true`, `tiles [1,1]` walk/sit, `null` sleep). Golden snapshot `pnpm vitest run src/lib/layout-editor/editor.golden.test.ts -u` adds the coat_boy lines.

**Repack effects.** `pnpm sprites:pets` then `pnpm sprites:pack --keep-atlas`; atlas grows ~1-2 48 px shelves (was 1024 x 587), check `fitsCanvas`. `OFFICE_ATLAS_VERSION` (officeScene.ts:8, `fdde4444d3eb`) must equal `meta.version`; recheck `SCENE_PROPS` x/y (l.27-31) against `office.json` (run `officeScene.test.ts`).

**Palette (style guide section 3 only).**
- Beige coat `#ead9c0` (Table), shade `#cdb995` (Table dark) or `#d8c9ae`; not `#f3e6d0` (skin).
- Dark grey hoodie `#4a515d`, shade `#353b45`; trousers `#262b33` or `#3a4250` with the `#8b95a7` rim on outer trouser and hood edges.
- Striped shirt: `#9aa2ad`/`#4a515d` (or `#c6ccd4`/`#9aa2ad`) alternate rows; not `#5a7bd6`.
- Blue eyes: iris `#3b7dd4` with `#6aa3ee` lower half (or `#5a7bd6`/`#7d98e3`), pupil `#2a3140`/`#262b33`, highlight `#fbf7f0`; not `#38bdf8`.
- Smile `O`/`#a86d36`, blush `#e8b8a0`, skin `#f3e6d0`, hair `#262b33` + `#3a4250` highlight.
- Dark shoes `#262b33`, outline `#2a3140`, `#8b95a7` rim on the sole.
- Style guide Pets section (l.421-457): 9 pets, id order, palette sentence, cell line, bands.
- Pocket hand and cuff need the `O` outline.

**Asymmetric rest pose and `w` mirroring**
- `sit.s`/`sit.n` have their own frames; `w` is `sit.e` flipped. Draw `sit.e` with the pocket arm as the far arm and the lapel arm as the near arm, so the mirror cannot contradict.
- `sit.n`: keep the same character side for the raised hand as in `s` (his right hand: viewer's left in `s`, viewer's right in `n`).
- Centring: `s`/`n` within 2 px of the cell centre; keep the sit bbox centred, ~26-30 wide.
- Coat width: keep the standing bbox ~20-22 px; coat tails inside the torso width (1-2 px hem flaps).

**Walk frames.** Reuse the leg timing; the coat hem is a separate 10-12 wide part stamped after the legs and before the arms; keep the hem at rows <= 38 (the legs-alternate test checks rows 38-47) or make that test coat-aware. Bob on frame 2; arm swing from `CB_S_SWING` (pocketed arm still, optional).

**Sleep.** Reuse the `CB_SLEEP_*` structure (26 x 13, 32x16, y1 15, no E/I, wider than tall); closed eyes as an `O` arc; consider a side face (review nit on chibi's sleep).

**Screenshots.** GAME-047 method: temporary uncommitted edit of `src/app/dev/roommap-busy/BusyRoomDemo.tsx` (l.~59, ~88, ~101) and `busy-fixture.ts` l.~65 mixing `"pet.chibi_boy"` and `"pet.coat_boy"`; `next dev -p 3124`; Playwright `deviceScaleFactor: 2` (or 6x clip); clip the sofa area with both boys beside a seated character, plus one walking and one asleep. Save `coat-map.png` and a pose strip `coat-preview.png` (built from the committed atlas). Contact sheet: copy `.cache/sprites/pets-preview.png` to `work/tickets/GAME-047/contact-pets.png` (the test pins that path, l.456) or move the path; `buildPreview()` rows to 9 pets. Revert the dev edit; `git status --porcelain src/` empty.

## Recommendations
1. Pre-GAME-049 fixture first, from the current branch atlas (552 frames), before any art or pack change.
2. `coat_boy` as parallel `CO_*` parts; no change to any `CB_*` array or to `at`/`pad`/`SIZE`.
3. Parameterise the chibi tests by `HUMAN_PETS`; wave-only tests stay chibi-only; a pocket-hand test for coat_boy.
4. Forced literals: 129 → 145 (pets.test.ts, registry.test.ts:40), committed-atlas totals (+16), `OFFICE_ATLAS_VERSION`, `SCENE_PROPS`, wardrobe-sheet-frames exclusion, pet.test.ts not-flying.
5. Order: fixture, grids, `pnpm sprites:pets`, `pnpm sprites:pack --keep-atlas`, version constant, golden `-u`, style guide, contact sheet, screenshots, all checks; the 8 other pets' exports unchanged.
6. Make the boys differ at a glance (coat colour, blue eyes, smile, hair silhouette); "9 pets differ" passes.

## Risks
- Coat width vs "narrow" (standing past 20-22 px).
- Dark readability of trousers, shoes, hoodie (needs the `#8b95a7` rim).
- Overlap at rest (OQ-253): same renderer follow-up as GAME-047.
- Pocket-hand asymmetry under the `w` flip reads as left-handed (name it to Ming).
- Whole-atlas repack moves every frame: pack byte-for-byte test, `SCENE_PROPS`, `OFFICE_ATLAS_VERSION` fail until updated; a parallel repack forces a binary conflict.
- Count literals hide in more places: grep for `129`, `536`, `552` after the pack.
- PR #528 now carries two pets; the PR body shows both in-map screenshots.

## Open questions
1. Shirt stripe colours `#9aa2ad`/`#4a515d` acceptable?
2. Coat_boy sleep: front face or side face?
3. Hoodie `#4a515d`/`#353b45` (no warm grey in section 3)?
4. Contact sheet stays at `work/tickets/GAME-047/contact-pets.png` (test-pinned) or moves to GAME-049?
5. Does `pets.mjs` ~l.942 dispatch need `coat_boy` beyond full-frame grids?
