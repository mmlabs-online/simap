# Consult — frontend-developer (GAME-044, 2026-12-17)

## Findings

**How pets are defined** (`/home/user/simap/scripts/sprites/pets.mjs`)
- `PET_IDS` (l.12) is hard-coded. `PET_LEGENDS` (l.24-62) maps role letters O/B/S/L/E/N/T to hex colours per pet. `SHAPE` (l.65) maps an id to a drawing. Cats share one geometry, which is why `cat_black` only swaps its legend.
- Frames come from `gridRows(id, anim, dir, frame)` (l.341). Walk is `view.top` plus `legRows` driven by `GAIT_E` / `GAIT_FRONT` (two legs, swing or lift). Sit is `headE` or `top[0..6]` plus the shared `SIT_BODY_*`. Sleep is `earsSleep` plus `SLEEP_BODY`.
- All of this is leg-based and bottom-aligned (`bottomAlign`, l.279). A snake, butterfly or snowman does not fit it. Each needs its own full-frame grid path (or hand-written 16x16 grids per key) in `gridRows`. Do not reuse `SHAPES`.
- `PET_KEYS` (l.357) is 16 keys per pet plus `pet.shadow`. `buildFrame` (l.395) draws only the letters in the legend. The frames carry no shadow.
- `buildPreview` (l.455) loops over `PET_IDS`, so adding ids grows the sheet automatically. Panel height `PH` is computed from `PET_IDS.length`.

**Registry and key lists**
- `src/lib/sprites/keys.json` has one entry per key. The shape is `{group:"pet", dir:null, layer:"avatar", tiles:null, blocks:false, shadow:false, optional:true}`. For example `pet.cat_black.sit.e` is at l.3725. The pack rejects unknown export keys, so 48 new entries are needed (3 x 16), sorted alphabetically like the others.
- `src/lib/sprites/wardrobe.ts:60` holds `PET_IDS`. `itemKeys` for slot `pet` is at l.66 and returns `pet.<id>` plus the frame names.
- `scripts/sprites/pets.test.ts` pins:
  - l.48-58: the exact key list and its count of 65.
  - l.60-67: lib `PET_IDS` equal to script `PET_IDS`.
  - l.69-82: the registry shape.
  - l.110-121: height bands and `y1 === 15`.
  - l.123-143: walk frames 1 and 3 differ from frame 0, and the pets differ in every frame.
  - l.147-157: exports are byte-equal to `buildFrame` and the anchor is `[8,16]`.
  - l.162-175: atlas pixels and width.
  - l.177-199: `candidateKeys` resolution, with `w` mirrored and centred.
  - l.203-214: the contact sheet is byte-equal to `work/tickets/GAME-038/contact-pets.png`.
- Other places that hard-code the four pets: `src/lib/sprites/wardrobe.test.ts:73`, `src/lib/wardrobe/seed.ts:30` and its test `seed.test.ts:40` (a `Record` over `PET_IDS`, sort 0..3, price 500), `scripts/schema-check.mjs`, and the dev demos in `src/app/dev/roommap-busy/*`, which cycle through `PET_IDS`.
- The registry golden snapshot `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` lists every registry key. GAME-038 added 520 lines for its 65 keys. Expect about 3 x 8 = 24 lines per key group, so +24 lines per... in short: update with `-u` and review that only `pet.*` lines changed.
- `scripts/sprites/committed-atlas.test.ts` uses `scripts/sprites/fixtures/atlas-before-game-038.json` to check that earlier frames are unchanged. GAME-044 needs a fixture taken from the pre-GAME-044 `main` atlas: 488 frames, plus 48 new ones. GAME-038 hit trouble when a rebase pulled a SIM-220 frame in, so regenerate the fixture from `origin/main` right before the final pack.
- `scripts/sprites/placeholders.mjs:53` has `pet: [16,16,16]`, and the drawer at l.563 is generic over the registry. It should need no change, but run `pack.test.ts` and `placeholders.test.ts`.

**Atlas**
- `ATLAS_WIDTH = 1024` (`pack.mjs:18`). Shelf packing makes the atlas taller. Limits are `MAX_CANVAS_SIDE = 8192` and `MAX_CANVAS_AREA = 16 777 216` (`zoom.ts:5-6`).
- GAME-038 grew the atlas from 521 to 538 rows (65 frames). 48 more 16x16 frames add about 12 rows (64 frames per 1024-wide row), so the size limit is not a concern.
- Run `pnpm sprites:pets`, then `pnpm sprites:pack --keep-atlas`. The pack is deterministic.

**Renderer**
- `src/lib/sprites/pet.ts`:
  - `petOps` (l.142) draws `pet.shadow` first, then the `sit` or `sleep` frame. Both use the frame's own anchor from the manifest (`[8,16]`), so the frame's bottom centre sits at the bottom of the tile.
  - Mirroring: `w` is `e` flipped for sit. Sleep flips toward the owner.
  - `petPoseOps` (l.171) takes `walk.<dir>.<n>`. If it is missing, `w` falls back to `walk.e` flipped, then to `sit.<dir>`.
  - Nothing is per-pet. There is no per-pet offset, scale or shadow, so the art must live entirely inside the 16x16 cell.
- The same shadow ellipse (rows 13-15, alpha 78) is drawn under every pet.

**Black-cat contrast lesson** (`pets.mjs:34-43`, style guide l.431-433)
- The black cat's rim `O` is `#8b95a7` (the wall-top colour), with eyes `#f2c14e`. The shared outline `#2a3140` is nearly identical to the dark panel `#202a3a`, so a dark-bodied pet vanishes on the dark map.
- Same rule applies here, in both directions:
  - Snake: use mid/bright greens (`#4ea56b` `#337a4d` `#7cc893` plant) and a rim lighter than `#2a3140`. If the body is dark, use the cat_black approach. Shading with `#337a4d` against `#2a3140` is weak.
  - Snowman: a white or pale body reads on dark. Its outline reads on light. On the dark panel the `#2a3140` outline disappears, but the pale body carries the silhouette, so that is fine. Check the light/white parts (`#fbf7f0`, `#eef1f5`) against the light panel `#eef1f5`. A dark outline is required there, so keep `#2a3140` for the snowman. Rule 4 of the guide forbids large pure-white areas, so use `#fbf7f0` or `#eef3f8`.
  - Butterfly: thin wings have a lot of outline-to-background boundary. Use bright wing fills (`#38bdf8`, `#f2c14e`, `#e86a5a`, `#7d98e3`) and a rim on the dark panel, or keep the outline dark and rely on saturated fills. Check both panels on the contact sheet.
- The test at pets.test.ts:98-108 allows only section 3 colours, the outline and the shadow. All suggested colours above are in the §3 table (`#4ea56b`, `#337a4d`, `#7cc893`, `#5ee08f`, `#38bdf8`, `#e86a5a`, `#f2c14e`, `#f59e0b`, `#fbf7f0`, `#eef3f8`, `#d64a52`). Carrot orange can use `#e86a5a`/`#f2c14e`/`#f59e0b`. Anything new must be added to the §3 table first (the test reads `## 3. Palette` to `## 4. Drawing rules`).

## Answers to your two questions

**Flying butterfly.** Frame art only. The shadow and anchor stay as they are, so no renderer, registry or manifest change is needed.
- The shadow ellipse stays on the floor at rows 13-15 and the butterfly is drawn higher inside the cell. That reads as hovering, and it is actually a cue for flight.
- The lift should be small and fixed, 2-3 px of empty rows below the lowest wing or body pixel, so the shadow does not overlap the body in a confusing way.
- Frames 1-3 can alternate wings open and closed with the body bobbing by 1 px. All of that stays inside the cell.
- `sit` (perched, wings folded) should touch row 15, which keeps the "feet on the bottom row" convention and places the pet at the tile floor.
- Tests that must change: pets.test.ts:110-121 requires `y1 === 15` for every frame, and the walk height band is 10-14. A lifted butterfly walk fails both. Exempt the butterfly's walk frames (and sleep if lifted) from `y1 === 15`, or set per-pet bands. Do not draw the butterfly's wings down to row 15.

**OQ-251 16x16 cell and the snowman.** It fits, with limits.
- Style guide l.427 says the pet is about 10-14 px tall. A snowman of two or three stacked balls fits in about 12-14 px (a 3-ball version is about 5+4+3 px wide balls, and the hat/carrot/arms must fit in 16 px).
- The hop (squash and stretch) needs the stretch frame to stay at or below 14 px, so the hop apex must be drawn inside the cell. If frames hop by lifting, they lose `y1 === 15`, so keep the base on row 15 and express the hop as stretch (taller) and squash (wider and shorter). Use at most 1 px of lift if needed, and exempt those frames.
- Width: a round body of 8-10 px wide leaves 2-3 px per side for stick arms. That is fine, but arms spread on e/s views need the width. Centring is tested within 2 px for s/n views (l.119).
- Sleep: slumped with closed eyes, about 8-9 px tall. That is inside the sleep band (5-12).
- The OQ-251 cell stays 16x16, with no change.

**Snake** (not asked, but affects the tests): a coiled snake is only about 6-8 px tall and a slithering one 4-6 px, below the walk band (10-14) and sit band (8-14). Per-pet bands are needed. Walk e and s/n need a distinct "wave" per frame. For s/n views a top-down snake is a curve, so make frames 1 and 3 clearly different from 0.

## Recommendations
1. **Do not change the lib `PET_IDS` in GAME-044 without handling the seed.** `wardrobe.ts:60` feeds `seed.ts` (`PET_NAMES` is typed over `PET_IDS`, `seed.test.ts:40` expects sort 0..3), `pets.db.test.ts` and the migration seed, which belong to GAME-045. Two options:
   - (a) Add the 3 ids to `PET_IDS` and fix the type errors and tests minimally. This pulls seed work into this ticket (R4 risk).
   - (b) Keep lib `PET_IDS` at 4 for now, and add the new ids only to `scripts/sprites/pets.mjs` and `keys.json`, and change the parity test (pets.test.ts:60-67) to a prefix check against `PET_IDS`. Then GAME-045 extends `PET_IDS` and re-tightens the test.
   Option (b) matches the ticket's "Out of scope: seeding" and "must merge before GAME-045". Decide and write it in the plan. Either way, update `itemKeys` coverage in `wardrobe.test.ts` for the keys that exist.
2. Add a per-shape drawing path in `gridRows` (butterfly, snake, snowman) with their own legends. Keep cat/shiba/corgi paths untouched so the 4 existing exports stay byte-identical (AC 5). The existing byte-equal export test and the new "before GAME-044" fixture guard that.
3. Generalise the pets.test.ts bands: per-pet `[lo, hi]` for walk/sit/sleep, and `y1 === 15` required only for pets that stand (all except the butterfly walk and any lifted frame). Update the "65 keys" test to 113 (or derive it as `PET_IDS.length * 16 + 1`), `PET_IDS` literal, and "4 pets differ in every frame" to 7.
4. Update the contact sheet test (l.203-214): point it to `work/tickets/GAME-044/contact-pets.png`. `buildPreview` now has 7 rows, so the GAME-038 copy no longer matches, and the 038 copy can stay in place for history without being tested.
5. Add `keys.json` entries (48), run `pnpm sprites:pets`, `pnpm sprites:pack --keep-atlas`, `pnpm vitest run src/lib/layout-editor/editor.golden.test.ts -u`, and create `atlas-before-game-044.json` (or extend the fixture) from `origin/main`.
6. Update `docs/art/style-guide.md` Pets section (l.419-436): ids and order, per-pet colours, the butterfly's lift, and the height bands. Also update CLAUDE.md/loop.config only if the command text changes (it does not).
7. Check the new art at 2x and 1x on both panels, and with `w` mirrored. Directional asymmetry (snowman hat, scarf tail) must read correctly when flipped.

## Risks
- Per-pet test bands and the `y1 === 15` rule are easy to loosen too far. Keep them tight per pet.
- Extending lib `PET_IDS` early breaks `seed.ts`, `seed.test.ts`, `pets.db.test.ts`, `schema-check.mjs` and the dev demo pages (they cycle through `PET_IDS`, so seeded or demo members would get the new pets before they exist in the DB).
- Seasonal §3 colours include `#f4f6f8`, `#eef3f8` etc. A near-white snowman on `#eef1f5` (light panel) relies fully on the dark outline. Check it.
- A snake coiled in sit is wide and low. At 6-8 px tall it may fall under the old bands, and it could be hard to read as a snake at 1x. Use a head with eyes and a tongue pixel (`#d64a52`).
- The golden snapshot and atlas fixture churn is large but mechanical. Review the diff for only `pet.*` lines.
- Ming reviews the contact sheet before merge (D138), so art iteration may add rework cycles. The ticket must record his answer.

## Open questions
1. Option (a) or (b) above for lib `PET_IDS` (touching `seed.ts` or not)?
2. Is the butterfly allowed to leave row 15 empty in walk frames (so the `y1 === 15` rule becomes per-pet), or must at least one pixel (a leg or antenna tip) touch the bottom row? This changes how `petPoseOps` reads on the map: the sprite floats above its shadow.
3. Does the snowman's hop lift off row 15 in the stretch frames, or is the hop pure squash and stretch with the base fixed? (Pure squash and stretch keeps all test rules.)
4. Pet ids and order (OQ-256): `butterfly`, `snake`, `snowman` appended after `corgi`. Confirm that the contact sheet may use 7 rows (sheet height rises from about 4 x 116 to 7 x 116 px per panel).
5. Which colour for the snowman scarf and hat: reuse `#e86a5a` / `#2f8f8a` / `#5a7bd6` from §3, or does Ming want his reference picture's colours (which would mean adding them to the §3 table)?
