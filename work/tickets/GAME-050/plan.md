Status: READY

# Plan — GAME-050: Draw the White snake pet

## Scope summary
- Ming, 2026-12-18 (ticket Notes): "vẽ thêm con bạch xà, y như con rắn hiện tại đang có nhưng màu trắng" (draw a
  White snake exactly like the current snake, but white). Ming, 2026-12-18 (`work/batches/2026-12-18-1.md:20`): "Run
  both with defaults". The defaults are White snake, key `snake_white`, 500 cookies, not recolourable, after the Coat boy.
  Only the id, the order and "never recolourable" matter here. The name and price belong to GAME-051.
- Ticket Goal: "exactly the existing Snake (GAME-044) with a white palette. Same shape, the same frames (walk s/e/n/w ×
  4, sit s/e/n, sleep) and the same behaviour."
- Ticket Scope: "`SHAPE.snake_white = "snake"` and a white palette under the same keys as `snake`: O outline, B back:
  white, S spot/shade: light cool grey, H highlight: pure white, L belly: cream, E eye, N red tongue, T blush … section 3
  colours of the style guide, and the result must read as white on both the light and the dark floor." "The script's
  `PET_IDS` gains `snake_white` (lib `PET_IDS` follows in GAME-051 …; the script-vs-lib test becomes a prefix test
  meanwhile, as in GAME-047)." "The other pets' pixels stay unchanged. An atlas-before fixture test guards this."
- D218 (Snake, GAME-044): the snake is one of the bundled VIS-08 pets, "never recolourable", and has the OQ-252 frame
  set (16 frames, no `w` key; the renderer mirrors `e`). D138: Claude draws pixel grids in code and Ming reviews every
  sheet.
- Out of scope (R4): the shop and DB seed, the lib `PET_IDS`, `PET_NAMES` and the UI name (all GAME-051); any new
  behaviour or renderer change; any change to the snake's `SN_*` grids or to any other pet's legend or grid.

Method: GAME-044 drew the snake (`SN_HEAD_S`, `SN_TAIL_S`, `SN_SIT_E`, `SN_SIT_BODY`, `SN_SLEEP`, `snakeWalkE`,
`fullRows` l.1145-1159 of `scripts/sprites/pets.mjs`). `buildFrame` (l.1254-1272) colours a frame's letter grid with
the legend of the key's id. The white snake therefore needs no new grid. Its id resolves to the snake's grids through
`SHAPE`, and it gets its own legend. GAME-047 and GAME-049 set the precedent for the fixture, the prefix test and the
contact sheet.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1a | `pet.snake_white.*` frames exist in the atlas | `pets.test.ts` › "committed atlas: every pet key is an export frame of its cell size and anchor with the export's pixels" (existing, loops `PET_KEYS`); `committed-atlas.test.ts` › "pack --keep-atlas over the committed atlas reproduces office.png and office.json byte for byte" (existing) |
| 1b | Same sizes, anchors and frame count as `pet.snake.*` | `pets.test.ts` › "snake_white in the committed manifest: 16 frames, each with the size, anchor, tiles and head of its pet.snake frame" (new) |
| 1c | Exported by `pnpm sprites:pets` | Run `pnpm sprites:pets`, then `git status --porcelain assets/art/export` is empty. Also `pets.test.ts` › "export PNGs: exactly PET_KEYS, each byte-equal to encodePng(buildFrame(key)), anchor per cell" (existing) |
| 2a | Pixel for pixel, the White snake is the Snake with only the palette changed | `pets.test.ts` › "snake_white is the snake with only the palette changed: same letter grid, same opaque pixels, each coloured by the snake_white legend" (new) |
| 2b | White palette, section 3 colours only, never recolourable | `pets.test.ts` › "PET_LEGENDS.snake_white literal" (new); "snake_white reads white: B, H, L light, S a lighter-than-0xb0 cool grey, darker than B" (new); "every pet pixel is a style guide section 3 colour or the outline/shadow, never an INDEX grey" (existing, loops `PET_KEYS`) |
| 2c | Same behaviour (bands, motion, renderer fallback) | `pets.test.ts` › "PET_BANDS.snake_white equals PET_BANDS.snake" (new); "visible height and bottom row per pet …" and "walk frames 1 and 3 differ from frame 0 in every direction" (existing, loop `PET_IDS`); "candidateKeys resolves every walk/sit pose of every pet … w uses e flipped" (existing, loops script `PET_IDS`); `src/lib/sprites/pet.test.ts` › "isFlyingPet: only pet.butterfly" (list gains `pet.snake_white`) |
| 2d | Reads as white on the light and the dark floor | The reviewer opens both panels of `work/tickets/GAME-050/screenshots/snakes.png` and flags any frame whose body, belly or spots vanish on either panel. Ming judges at the PR (D138) |
| 3 | No other atlas frame changes | `committed-atlas.test.ts` › "every pre-GAME-050 frame is unchanged" (new, fixture of 574 frames). Also `git diff --stat <base> -- assets/art/export` lists nothing, because the 16 new files are untracked additions and no tracked export changes |
| 4 | The review sheet shows both snakes side by side, and the PR shows it | `pets.test.ts` › "the GAME-050 sheet: buildPreview(['snake', 'snake_white']) has 2 rows on light and dark panels and equals the committed screenshot" (new); the orchestrator links `screenshots/snakes.png?raw=true` in the PR body |
| 5 | Tests pin the key list; the lib list is a prefix | `pets.test.ts` › "PET_KEYS is exactly the 161 keys …" (edited); "… lib PET_IDS is a prefix of script PET_IDS; the rest is ['snake_white'] until GAME-051" (edited); keys.json shape test (existing); `src/lib/sprites/registry.test.ts:40` → 161 |
| 6 | Atlas within its size limit | `pets.test.ts` › "atlas is ATLAS_WIDTH wide and fitsCanvas" (existing). The impl-log states the atlas size in px before and after |
| 7 | Style guide lists the pet and its palette | The reviewer reads the diff of the `docs/art/style-guide.md` Pets section (l.420-466) |
| 8 | All checks green | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

## Ming verification after merge
- **Before merge (D138), after REVIEW PASS:** the PR body shows `work/tickets/GAME-050/screenshots/snakes.png` (Snake and
  White snake rows, light and dark panels) and lists Decisions 1-6 below. Ming judges whether it reads as "bạch xà"
  on both panels. His answer goes verbatim and dated under `## Notes / answers from Ming` in `ticket.md`. A palette
  change goes back to IMPLEMENT and touches only the legend: then `pnpm sprites:pets`, `pnpm sprites:pack --keep-atlas`,
  the version constant, the golden snapshot and both sheets.
- After merge: none. No org owns the White snake until GAME-051 seeds it. The shop check is GAME-051's manual step.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/sprites/fixtures/atlas-before-game-050.json` | **New, made first**, from the committed `public/sprites/office.json` and `office.png` (574 frames). Same shape and `frameDigest` method as `atlas-before-game-049.json` | AC 3 | No |
| `scripts/sprites/committed-atlas.test.ts` | Near l.58 add `const GAME_050_KEYS = PET_KEYS.filter((k) => k.startsWith("pet.snake_white."));`. Literal totals and allow-lists gain it: GAME-044 test (l.529-536: total `+ GAME_050_KEYS.length`, regex adds `snake_white`); GAME-047 test (l.561-567: total, regex `/^pet\.(chibi_boy\|coat_boy\|snake_white)\./`); GAME-049 test (l.592-598: total, regex `/^pet\.(coat_boy\|snake_white)\./`); SIM-250 test (l.623-626: total, allow-list adds `...GAME_050_KEYS`); SIM-252 test (l.661-664: same). New test "every pre-GAME-050 frame is unchanged" after the SIM-252 test (see Tests). The tests that already use `PET_KEYS.length` (l.285, 321, 370, 415, 461, 499) follow by themselves | AC 3 | No |
| `scripts/sprites/pets.mjs` | l.1 header adds "GAME-050: the White snake (snake shape, white palette)". l.11 comment: the lib `PET_IDS` "is a prefix of this list until GAME-051 seeds `snake_white`". `PET_IDS` (l.12-22): append `"snake_white"` after `"coat_boy"`. `PET_LEGENDS` (after `coat_boy`, l.151): `snake_white` legend (Approach 2, with a comment giving each colour's §3 row). `SHAPE` (l.155-165): `snake_white: "snake"`. `fullRows` l.1145: `if (id === "snake")` → `if (SHAPE[id] === "snake")`. `gridRows` l.1193-1199: `id === "snake"` → `SHAPE[id] === "snake"`. `PET_BANDS` (after l.1188): `snake_white: { walk: [8, 9], sit: [9, 10], sleep: [6, 6], walkY1: [15, 15] }`. `buildPreview` (l.1317-1355): new parameter `ids = PET_IDS`, used instead of `PET_IDS` at l.1322, 1323, 1325 and 1344 (JSDoc `@param {readonly string[]} [ids]`). **No edit** to any `SN_*` grid, `snakeBodyE`, `snakeWalkE`, `at`, `back`, `tile`, `sheetFrames`, `buildFrame` or any other legend | Ticket scope; AC 4 | No |
| `scripts/sprites/pets.test.ts` | Edits listed under Tests | R5 | No |
| `assets/art/export/pet.snake_white.*.png` | 16 new files from `pnpm sprites:pets` | Pack input | No |
| `src/lib/sprites/keys.json` | 16 `pet.snake_white.*` entries in alphabetical order (`sit.e`, `sit.n`, `sit.s`, `sleep`, `walk.e.0`…`walk.s.3`), inserted after the `pet.snake.*` block and before `"pet.snowman.sit.e"` (l.4935). Fields: `group pet, dir null, layer avatar, tiles null, blocks false, shadow false, optional true` | Pack rejects unknown export keys; keys.json shape test | No |
| `public/sprites/office.png`, `office.json` | Only via `pnpm sprites:pack --keep-atlas` | AC 1a | No |
| `src/ui/announcements/officeScene.ts` | l.8 `OFFICE_ATLAS_VERSION` = new `meta.version`. `SCENE_PROPS` x/y (l.26-) only if the repack moved them (`officeScene.test.ts` will fail if so) | Forced by an existing test | No |
| `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` | `pnpm vitest run src/lib/layout-editor/editor.golden.test.ts -u`. Only `pet.snake_white.*` lines may appear (+48 expected, 3 per key) | The snapshot lists registry keys | No |
| `src/lib/sprites/registry.test.ts` | l.40 `145` → `161` | Forced count | No |
| `src/lib/sprites/pet.test.ts` | l.142-145: add `"pet.snake_white"` to the not-flying list | AC 2c | No |
| `docs/art/style-guide.md` | Pets section: heading l.420 adds GAME-050. l.422 "The 10 pets … Ming 2026-12-18 adds the White snake". l.427 ids list + `snake_white`. After the Snake palette sentence (l.438-439): "White snake (GAME-050): the Snake's grids with back `#e9ecef`, spots and shade `#c6ccd4`, highlight `#ffffff`, belly `#f3e6d0`, outline and eyes `#2a3140`, tongue `#d64a52`, blush `#e8b8a0`". l.449 "The butterfly, snake (and White snake) and snowman have their own full-frame grids". l.466 bands add "White snake = snake" | Ticket scope | No |
| `work/tickets/GAME-047/contact-pets.png` | Replaced by the new 10-row `.cache/sprites/pets-preview.png` | Existing test pins this path to `buildPreview()` | No |
| `work/tickets/GAME-050/screenshots/snakes.png` | **New**, `encodePng(buildPreview(["snake", "snake_white"]))` (Approach 7) | AC 4; CLAUDE.md UI PR rule | No |
| `work/tickets/GAME-050/impl-log.md` | **New** | Workflow | No |

**Not touched (R4):** `src/lib/sprites/wardrobe.ts` and `wardrobe.test.ts`, `src/lib/wardrobe/seed.ts` and its tests,
the DB layer and the schema-check script (all GAME-051), `src/lib/sprites/wardrobe-sheet-frames.test.ts` (the White
snake is 16 x 16 with anchor `[8, 16]`, so the existing filter already covers it), `scripts/sprites/pack.mjs`,
`src/lib/sprites/pet*.ts`, `depth.ts`, `src/ui/portal/**`, `src/app/**`. No High path is touched.

**Expected risk tier: Medium.** Non-test files under `scripts/`, `assets/`, `public/` and `src/` fall to the default
tier. Nothing is High. Under `/run-batch --auto-merge` it merges only if Ming approved it as Medium in the batch round,
and D138 asks for his sheet review anyway.

## Data model / migration
None. The seed is GAME-051.

## API contract
None.

## Tests to write
All tests are in `scripts/sprites/pets.test.ts` unless another file is named. Add a helper near the top:
`const NAMES = PET_KEYS.filter((k) => k.startsWith("pet.snake.")).map((k) => k.slice("pet.snake.".length));` (the 16
frame names).

| Test (file › name) | Covers |
|---|---|
| **New** "snake_white is the snake with only the palette changed: same letter grid, same opaque pixels, each coloured by the snake_white legend". (a) `Object.keys(PET_LEGENDS.snake_white)` equals `Object.keys(PET_LEGENDS.snake)`. (b) `NAMES` has 16 entries, and for each `n`, `keyRows("pet.snake_white." + n)` equals `keyRows("pet.snake." + n)` (`toEqual`). (c) `buildFrame` of both has the same `w`/`h`, and the same alpha at every pixel. At each opaque pixel `(x, y)`, the white frame's colour is `PET_LEGENDS.snake_white[keyRows("pet.snake." + n)[y][x]]` and the snake's colour is `PET_LEGENDS.snake[...]` of the same letter. (d) At least one pixel per frame differs in colour (the palette really changed) | AC 2a |
| **New** "PET_LEGENDS.snake_white literal": `{ O: "#2a3140", B: "#e9ecef", S: "#c6ccd4", H: "#ffffff", L: "#f3e6d0", E: "#2a3140", N: "#d64a52", T: "#e8b8a0" }` | AC 2b (pins Decision 2) |
| **New** "snake_white reads white". Parse the hex. Every channel of `B`, `H` and `L` is ≥ `0xe0`. `S` has blue ≥ red (cool), every channel is ≥ `0xb0`, and its channel sum is lower than `B`'s (shade darker than the back). `B` differs from `H` (the highlight still shows). `B`, `S` and `H` all differ from the snake's | AC 2b, 2d |
| **New** "PET_BANDS.snake_white equals PET_BANDS.snake" (also pins the literal `{ walk: [8, 9], sit: [9, 10], sleep: [6, 6], walkY1: [15, 15] }`) | AC 2c |
| **New** "snake_white in the committed manifest: 16 frames, each with the size, anchor, tiles and head of its pet.snake frame". Read `public/sprites/office.json`. The keys starting with `pet.snake_white.` and those starting with `pet.snake.` both number 16. For each `n` in `NAMES`, `[w, h, anchor, tiles, head]` of the white frame equals that of the snake frame, and `meta.sources` is `"export"` for both | AC 1b |
| **New** "the GAME-050 sheet: buildPreview(['snake', 'snake_white']) has 2 rows on light and dark panels and equals the committed screenshot". `sheet.h` is `2 * (10 + 2 * ((2*32+6) + (32+6) + 8))`, i.e. 2 panels of 10 + 2 rows. Pixel (1, 1) is `#eef1f5`, and pixel (1, h-2) is `#202a3a`. The bytes equal `readFileSync("work/tickets/GAME-050/screenshots/snakes.png")` | AC 4 |
| Edit "PET_KEYS is exactly the 145 keys …" (l.57-78): name → "161 keys in OQ-256/D218/D223/D224/GAME-050 order". The ids list gets `"snake_white"` after `"coat_boy"`; `145` → `161` | AC 5 |
| Edit "PET_KEYS equals PET_IDS.flatMap(itemKeys) + pet.shadow; lib PET_IDS equals script PET_IDS" (l.80-87): rename to "… lib PET_IDS is a prefix of script PET_IDS". Use `expect(PET_IDS.slice(0, LIB_PET_IDS.length)).toEqual([...LIB_PET_IDS]); expect(PET_IDS.slice(LIB_PET_IDS.length)).toEqual(["snake_white"]);` with the comment "GAME-051 seeds snake_white and restores equality". The `itemKeys` and `PET_LEGENDS` key-order lines stay | Decision 1 |
| Edit "the 9 pets differ in every frame" (l.362): rename to "the 10 pets differ …" (body unchanged; the white snake differs from the snake by colour) | AC 2a(d) |
| `committed-atlas.test.ts` › **new** "every pre-GAME-050 frame is unchanged": same body as the GAME-049 test. `before` has 574 entries; every entry keeps its `w, h, anchor, head, tiles, blocks`, source and `frameDigest` (skip `BUG_043_RECUT` like the others). The total is `574 + GAME_050_KEYS.length`, and every key not in `before` is in `GAME_050_KEYS` and matches `/^pet\.snake_white\./`. Also `expect(GAME_050_KEYS).toHaveLength(16)` | AC 3 |
| `committed-atlas.test.ts` › the five literal-total edits listed under Files | AC 3 (forced) |
| `src/lib/sprites/registry.test.ts:40` → 161; `src/lib/sprites/pet.test.ts` › "isFlyingPet: only pet.butterfly" (adds `"pet.snake_white"`) | forced / AC 2c |

These tests loop `PET_KEYS`/`PET_IDS` and stay as they are: palette, cells, grids, visible-height bands, walk frames
differ, export PNGs, committed atlas, `fitsCanvas`, `candidateKeys`, and the "buildPreview() … ticket copy" test, whose
path is kept. The Domain focus items (Vietnamese names, dates, nulls, pagination) do not apply: this is art data.

## Approach
1. **Fixture first, before any art or pack change.** Use a scratchpad script that is not committed, as in GAME-049. It
   reads the committed `public/sprites/office.json` and `office.png`. It writes
   `scripts/sprites/fixtures/atlas-before-game-050.json` with `{ w, h, anchor, head, tiles, blocks, source, sha:
   frameDigest(atlas, f) }` per frame, the same shape as `atlas-before-game-049.json`. Expect 574 frames. Record in
   impl-log the count, the atlas size in px and the base commit (`git rev-parse HEAD` on `ticket/GAME-050` before the
   first change). Add the new committed-atlas test and `GAME_050_KEYS`; the test passes before any change.
2. **Palette (Decision 2).** Only §3 colours (the existing palette test enforces this) and no INDEX grey:
   - `O` `#2a3140` (Outline). Same as the Snake. A white body on the light floor (`#eef1f5` wall face, `#d9dee5`
     carpet) is separated from the floor only by this dark outline. The snowman uses the same rule (style guide l.440:
     "outline `#2a3140` (needed on the light panel)").
   - `B` back `#e9ecef` (Floor seasonal: Gingerbread). A near-white neutral that reads as white on both floors, and a
     clear step below `H` `#ffffff` so the snake's highlight stripe still shows (the B/H pair of the green snake).
     Rejected: `#eef1f5` is the light panel and wall colour, so the body would blend into the light sheet panel.
     `#fbf7f0` and `#f4f6f8` sit too close to `#ffffff`, so the highlight would vanish; `#fbf7f0` is also the snowman's
     body.
   - `S` spot and shade `#c6ccd4` (Keyboard keys). A light cool grey (blue ≥ red, as the ticket asks), about 13% darker
     than `B`, so the back spots and the n-view belly (`back()` maps `L` → `S`) still read. Rejected: `#d2d8e0` (the
     snowman's shade) is too faint on `#e9ecef`; `#bdbdbd` is an INDEX grey.
   - `H` highlight `#ffffff` (Desk top highlight), the only pure white in §3.
   - `L` belly `#f3e6d0` (Gingerbread/Plaid cream). Same as the Snake's belly. A warm cream against the cool `B`, so the
     belly stays a separate band in the s view.
   - `E` eye `#2a3140` (Outline). Same as the Snake ("y như con rắn hiện tại"), and it reads on white. Alternative for
     Ming: albino red eyes `#d64a52` (Decision 3).
   - `N` tongue `#d64a52` (Holly red). Same as the Snake; the red tongue stands out on white.
   - `T` blush `#e8b8a0` (Gingerbread peach). Same as the Snake; it reads better on white than on green.
3. **Plumbing in `pets.mjs`** (Files row): append to `PET_IDS`, add the legend after `coat_boy` (`Object.keys(PET_LEGENDS)`
   must equal `PET_IDS`), add `SHAPE.snake_white = "snake"`, and replace `id === "snake"` with `SHAPE[id] === "snake"` in
   `fullRows` and `gridRows`. These two lines are the only hard-coded snake checks. `buildFrame`, `tile`, `sheetFrames`
   and `cellOf` are generic, and `cellOf` defaults to 16 x 16. Add `PET_BANDS.snake_white` and the `ids` parameter of
   `buildPreview`. Grep `"snake"` in `pets.mjs` afterwards; only the `SHAPE`, `PET_IDS`, legend and bands entries may
   remain.
4. **Registry and tests:** the keys.json entries, the test edits and the new tests.
5. **Run, in this order:** `pnpm sprites:pets` (writes the 16 exports, `.cache/sprites/pets-preview.png`), then
   `pnpm sprites:pack --keep-atlas` (never without the flag). Then set `OFFICE_ATLAS_VERSION` and fix `SCENE_PROPS` if
   `officeScene.test.ts` fails. Then `pnpm vitest run src/lib/layout-editor/editor.golden.test.ts -u` and set
   `registry.test.ts` to 161. Check that `git status --porcelain assets/art/export` lists only the new untracked
   `pet.snake_white.*` files, that `office.json` gains exactly 16 `pet.snake_white.*` frames, and that the pre-GAME-050
   test passes. Grep `145`, `574` and `"the 9 pets"` in `scripts/` and `src/lib/sprites/` for missed literals.
6. **Contact sheet:** `cp .cache/sprites/pets-preview.png work/tickets/GAME-047/contact-pets.png` (now 10 rows).
7. **Side-by-side review sheet (PR screenshot, Decision 5):** run from the repo root:
   `node --input-type=module -e 'import { writeFileSync, mkdirSync } from "node:fs"; import { buildPreview } from "./scripts/sprites/pets.mjs"; import { encodePng } from "./scripts/sprites/png.mjs"; mkdirSync("work/tickets/GAME-050/screenshots", { recursive: true }); writeFileSync("work/tickets/GAME-050/screenshots/snakes.png", encodePng(buildPreview(["snake", "snake_white"])));'`
   It shows the Snake row directly above the White snake row, so every frame (walk s/e/n/w, sit s/e/n/w, sleep) sits in
   the same column, at 2x and 1x, on the light and the dark panel. Record the command in impl-log. The new test pins the
   file. No dev server or Playwright is needed. A map screenshot is optional: the renderer is unchanged and the pet uses
   the snake's cell and anchor.
8. Update the style guide, write the impl-log (atlas px before and after, base commit, commands), and run all Checks.
9. After REVIEW PASS the orchestrator opens the PR with `snakes.png` (and the refreshed contact sheet) and Decisions 1-6,
   and gets Ming's D138 answer. After merge it notes in GAME-051: "add `snake_white` to lib `PET_IDS`,
   `wardrobe.test.ts`, `PET_NAMES` ('White snake'); the parity remainder becomes `[]`".

Rules: R1 holds because only `scripts/`, data, docs and tests change, plus one constant in `src/ui/announcements`.
`pets.test.ts` keeps its existing imports, and nothing imports `src/server`. R2, R3, R6 and R7 do not apply (no
schema, config, org data or route). R4: no seed, lib `PET_IDS`, renderer or other-pet change. R5: the tests above. The
art is Claude-drawn (palette only), so there is no CREDITS row.

## Specialist input used
None. This is the fast lane (Size S, Gate none), so there was no consult. The GAME-044, GAME-047 and GAME-049
plans, impl-logs and review notes were used as precedent instead: fixture first, prefix parity, `--keep-atlas`,
forced literals (registry count, atlas version, `SCENE_PROPS`, golden snapshot) and the test-pinned contact sheet.

## Assumptions
- **Decisions taken as defaults (Ming: "Run both with defaults", 2026-12-18; he can change any of them at the sheet
  review, D138):**
  1. **Id and order:** `snake_white`, appended after `coat_boy` in the script `PET_IDS` (GAME-051 also orders it "after
     the Coat boy"). The lib `PET_IDS` stays at 9 until GAME-051, and the parity test is a prefix test with the
     remainder `["snake_white"]`, as in GAME-047.
  2. **Palette:** `O #2a3140`, `B #e9ecef`, `S #c6ccd4`, `H #ffffff`, `L #f3e6d0`, `E #2a3140`, `N #d64a52`,
     `T #e8b8a0`, all from style guide §3 (reasons in Approach 2).
  3. **Eyes:** dark (`#2a3140`), the same as the Snake. Alternative: red albino eyes `#d64a52`.
  4. **Shape:** exactly the Snake's (`SHAPE.snake_white = "snake"`): the same 16 letter grids, cell 16 x 16, anchor
     `[8, 16]`, bands and motion. No own grid.
  5. **PR screenshot:** a two-row review sheet `buildPreview(["snake", "snake_white"])` committed as
     `work/tickets/GAME-050/screenshots/snakes.png`. The full 10-row sheet stays at the test-pinned
     `work/tickets/GAME-047/contact-pets.png`. Moving it would change a passing test for no gain.
  6. **Recolouring:** never recolourable, like every pet (VIS-08). The `recolourable = false` DB flag is GAME-051's.
- Hotspots: GAME-051 (PLANNING, depends on this ticket) will edit the `pets.test.ts` parity test and lib `PET_IDS`
  after this merges. SIM-253 (DONE) shares no files. Any other ticket that repacks the atlas before this PR merges
  forces Approach 1 and 5 again (binary PNG and fixture conflict).
- The 16 new frames are 16 x 16 and should fit the atlas with at most one more 16 px shelf. The impl-log records the
  size.
- Size: the logic diff is small (about 30 lines in `pets.mjs`, about 120 in tests). keys.json (+144), the snapshot
  (+48), 16 PNGs, the atlas and the fixture make the line count large but mechanical. It stays one S ticket.

## Blocking questions
None.

## Split proposal
None.
