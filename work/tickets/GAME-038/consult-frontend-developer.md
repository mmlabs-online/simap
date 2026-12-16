# Consult — frontend-developer — GAME-038 (2026-12-16)

GAME-038 consult (read-only; nothing run, nothing edited)

## Findings
- Spec defaults (docs/spec-v1.md VIS-08 at ~2523, OQ-251/252/256 at ~4456-4480):
  - Cell is 16x16 at 1x, pet about 10-14 px tall, feet at bottom centre.
  - Frames per pet are 12 walk (s/e/n x 0..3) + 3 sit (s/e/n) + 1 sleep = 16. `w` is mirrored in the renderer, so no `w` keys are packed.
  - Keys are pet.cat_orange, pet.cat_black, pet.shiba, pet.corgi.
  - The ticket's `pet.<key>.walk.{s,e,n}.{0..3}` matches this, with `<key>` = cat_orange, cat_black, shiba or corgi. Frame keys therefore look like `pet.cat_orange.walk.e.0`, `pet.shiba.sit.s` and `pet.corgi.sleep`.
  - Total is 4 x 16 = 64 pet frames, plus `pet.shadow`.
  - The ticket says "`sleep` (`w` mirrored)". OQ-252 says sleep is one side-view frame mirrored by facing. Draw it facing `e`; the renderer mirrors it for `w`.
- Pack pipeline (scripts/sprites/pack.mjs):
  - Priority per key is `assets/art/export/<key>.png`, then sprite map, then placeholder.
  - An export PNG whose key is not in `src/lib/sprites/keys.json` is a hard error (`unknown key`).
  - `keys.json` is hand-edited; no generator for it exists in scripts/. The pack and derive tests read it.
  - `exportAnchor` for a sub-tile entry (`tiles: null`) requires w and h <= TILE (32). The anchor is `[floor((32-w)/2), 32-h]`. A 16x16 export is therefore accepted, with its feet at the bottom of the 32 tile and centred in x. This matches "feet at bottom centre of tile". `pet.shadow` can be an export PNG too.
  - Existing wardrobe frames use this shape: `group:"avatar"`, `dir:null`, `layer:"avatar"`, `tiles:null`, `blocks:false`, `shadow:false`, `optional:true`. Pet entries can copy it. `optional:true` matters because it lets the atlas build before art exists. Check `selfCheck` for what "optional" does when art is missing.
- Drawing pattern: scripts/sprites/cookie.mjs holds ASCII `ROWS` grids plus a letter-to-hex `LEGEND`, using raster.mjs `create`/`fillRect`/`scaleNearest`/`blit`, png.mjs `encodePng`, and font.mjs `drawText`. It has an `export` builder, a `main()` guarded by `import.meta.url === pathToFileURL(argv[1])`, a preview sheet with light and dark backgrounds, and a script entry in package.json (`"sprites:cookie"`). Pets can follow this directly (`pets.mjs`, `"sprites:pets"`). The contact sheet goes to `.cache/sprites/pets-preview.png`. `contact-sheet.mjs` already exists for character looks and could be reused for layout.
- Palette: use only style-guide section 3 colours, with outline `#2a3140`. The cookie legend shows the discipline. Pets must contain no index greys (the recolour index colours); the "never recolourable" test should check every pixel against the section 3 fixed palette and the index-grey set. Look at palette.mjs and recolour.mjs to find the index-colour list.
- Atlas: ATLAS_WIDTH is 1024 and the packer is shelf-based. 65 extra 16x16 frames add about 17k px^2, which is small. The "atlas size stays within limits" criterion needs the existing limit named. Grep pack.test.ts and selfCheck for the height cap; not read.
- Committed-atlas tests (scripts/sprites/committed-atlas.test.ts) pin byte-for-byte reproduction of `office.png`/`office.json` under `pack --keep-atlas`, plus fixture digests from earlier atlases. Adding frames changes `office.png`/`office.json`, so the committed atlas must be regenerated with `pnpm sprites:pack --keep-atlas` (the style guide says to use only `--keep-atlas`). Shelf packing may also shift existing frame positions. The digest fixtures compare per-key pixels (`frameDigest`), so they should survive, but verify.
- `itemKeys` (src/lib/sprites/wardrobe.ts:69) takes `slot: WardrobeSlot = "top" | "outfit" | "headwear" | "face"`. A `pet` branch needs the slot type widened or a separate function. `WardrobeSlot` is used in about 29 files (validators, server wardrobe, UI). Widening it in lib touches exhaustive switches and validation, which clashes with the spec's two-release rule (VIS-08: first ship a release that tolerates unknown slots, then the migration that allows `pet`). `itemKeyPrefix` and `BundledItem` also serve the existing key names.

## Recommendations
1. Write `scripts/sprites/pets.mjs` with `PETS = { cat_orange, cat_black, shiba, corgi }`. Each pet has `walk[dir][0..3]`, `sit[dir]`, `sleep` as 16x16 grids, plus a shared legend and one `SHADOW` grid. Reuse shapes where honest (the cat pair shares geometry and differs only in palette; likewise the two dogs only partly), but each pet needs its own review. Export builder writes `assets/art/export/pet.<key>.*.png` and `pet.shadow.png`; a `main()` also writes the contact sheet. Covers the AC "16 frames" and "export".
2. Add `"sprites:pets": "node scripts/sprites/pets.mjs"` to package.json. Add it to CLAUDE.md Commands and to `.claude/loop.config.md` Checks (CLAUDE.md says keep these in sync). Add a "Pets (GAME-038)" section to docs/art/style-guide.md covering cell, anchor, frame set, palette, no index colours, and the review flow. Section 8 inventory and file naming (and the 8b note on `--keep-atlas`) should mention the new keys.
3. Add the 65 key entries to `src/lib/sprites/keys.json` (all `optional:true`). Decide whether `pet.shadow` should be `shadow:false`; it IS the shadow, and the "pet layer has its own shadow" statement suggests so.
4. Tests (new `scripts/sprites/pets.test.ts`) cover: the exact key list (4 pets x 16 + shadow, order Orange cat, Black cat, Shiba, Corgi); every grid is 16x16 with only legend letters; no pixel is an index colour; the visible bounding box is within 10-14 px tall with feet on the bottom row; frames within a walk cycle differ and `walk.e.0` is usable as standing; each key exists in `keys.json`, and each exported PNG passes `exportAnchor`; `w` is absent from the registry (mirroring handled by the renderer, per the spec). Extend registry.test.ts and committed-atlas.test.ts as needed. This covers "tests pin the key list".
5. Add a pure `petKeys(key)` in `src/lib/sprites/` rather than widening `WardrobeSlot` and `itemKeys` (that would touch about 29 files and breaks the two-release plan). Alternatively add the `pet` branch to `itemKeys` using a locally widened parameter type (`slot: WardrobeSlot | "pet"`), leaving `WardrobeSlot` unchanged. The ticket scope literally says "`itemKeys` for slot `pet`", so choose one of these and have the planner record that choice. Pets are fixed, so `BundledItem`/`recolourable` stay false and nothing is added to `BUNDLED_ITEMS` here (seeding belongs to the migration ticket). Add a unit test in src/lib/sprites/wardrobe.test.ts.
6. "Keys resolve through the renderer fallback": verify how `registry.ts`/renderer resolve an optional key with no art (placeholder). Add a test that every pet key resolves via that fallback. Don't change the renderer, since GAME-040/041 own the map work.
7. Run `pnpm sprites:pack --keep-atlas`, commit the regenerated `public/sprites/office.png`/`office.json`, and run `pnpm test`. Include the contact sheet PNG in the PR (or its path under `.cache/`, which is probably git-ignored) so Ming can review it. Record his answer in the ticket Handoff before merge (D138). The ticket cannot go to PASS or merge without that.

## Risks
- Pixel art quality is subjective and 16x16 is tiny: a corgi versus Shiba and orange versus black cat must read clearly at 1x and 2x. Expect Ming to ask for rework, so keep the drawing code data-driven (grids and a palette) to make revisions cheap. A review loop of 2 reworks is the limit.
- Regenerating the committed atlas could break the byte-for-byte test if the shelf order changes. Run `pack --keep-atlas` and the test before opening the PR.
- Widening `WardrobeSlot` would breach the two-release rule (R2, spec VIS-08). See recommendation 5.
- Export files with a wrong name fail the whole pack (`unknown key`), so keys.json and pets.mjs must be generated from one list (a shared `PET_KEYS` constant checked by a test).
- The pet frames add many files to `assets/art/export/` (65 PNGs). `export/` currently seems to hold few or none (`.gitkeep` is mentioned in tests). Confirm the directory is tracked and not git-ignored.

## Open questions
- Is the cell 16x16 (OQ-251 default) final, or has Ming chosen the 32x32 alternative? The ticket cites OQ-251 without an answer; assume the default and state it in the plan.
- Does the pack code put a hard cap on atlas height, and where is it? (`selfCheck` in pack.mjs, around line 293.) Name the limit in the plan.
- Should `itemKeys` for `pet` list the 16 frames only, or `pet.shadow` too? The shadow is shared and not per-item, so suggest it is not listed.
- The `pet.shadow` size is unspecified; suggest a 12x4 ellipse in a 16x16 cell, centred.

Key files: scripts/sprites/cookie.mjs (pattern), scripts/sprites/pack.mjs (export rules, lines 41-88), src/lib/sprites/keys.json, src/lib/sprites/wardrobe.ts (itemKeys, line 69), docs/art/style-guide.md (sections 3, 8, 8b), scripts/sprites/committed-atlas.test.ts, docs/spec-v1.md (VIS-08, OQ-251/252/256).
