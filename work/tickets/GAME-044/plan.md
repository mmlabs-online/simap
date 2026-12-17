Status: READY

# Plan — GAME-044: Draw the Butterfly, Snake and Snowman pets

## Scope summary
- D218 (`work/decisions.md:225`): "Butterfly, Snake and Snowman join the VIS-08 bundled pets for every org … never
  recolourable, after the 4 starter pets in order. Claude draws original MetroCity-style pixel art (D138); the pictures
  are concept references only and are not traced or copied … Same frame set as OQ-252; the butterfly flutters, the
  snake slithers and the snowman hops in place of walking. Tickets GAME-044 (art) and GAME-045 (seed migration)."
- D138: "Claude draws the missing frames … with pixel grids in code … and Ming reviews every sheet. AI pixel-art
  generators are not used".
- OQ-251 (16 x 16 cell, about 10-14 px tall, feet at the bottom centre), OQ-252 (walk 4 frames for s/e/n, sit s/e/n,
  sleep: 16 frames), OQ-256 (keys `pet.<key>.*`). The precedent and pipeline come from GAME-038 (`work/tickets/GAME-038/plan.md`).
- Ticket scope: grids in `scripts/sprites/pets.mjs`; `pnpm sprites:pets` exports `pet.{butterfly,snake,snowman}.*.png`
  plus the review sheet; `pnpm sprites:pack --keep-atlas`; the keys in `keys.json`; the motion for each pet as in the
  ticket's Scope; a readable outline on the dark map; the style-guide pet section.
- Out of scope (R4): seeding (GAME-045), any migration, any change to lib `PET_IDS` (`src/lib/sprites/wardrobe.ts:60`),
  and any change to the renderer or to pet movement (GAME-040/041).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1a | 3 pets x 16 frames exported from the grids | `pnpm sprites:pets` then `git status --porcelain assets/art/export` is empty; `pets.test.ts` › "export PNGs: exactly PET_KEYS, each byte-equal to encodePng(buildFrame(key)), anchor [8, 16]" (existing, now covers 113 keys) |
| 1b | Packed by `pnpm sprites:pack` | `pets.test.ts` › "committed atlas: every pet key is an export frame …" (existing); `committed-atlas.test.ts` › "pack --keep-atlas over the committed atlas reproduces office.png and office.json byte for byte" (existing) |
| 1c | Never recolourable (no index colours) | `pets.test.ts` › "every pet pixel is a style guide section 3 colour or the outline/shadow, never an INDEX grey" (existing, now covers the new pets) |
| 2a | Each pet fits the OQ-251 cell, with tight bands for each pet | `pets.test.ts` › "visible height and bottom row per pet; s/n frames centred within 2 px" (rewritten, see Tests) and "grids are 16 rows x 16 chars …" |
| 2b | Reads on light and dark backgrounds | The contact sheet has light and dark panels, and Ming judges it (AC 3). The reviewer looks at `work/tickets/GAME-044/contact-pets.png` and flags any pet whose silhouette disappears on either panel |
| 3 | Ming reviews the contact sheet before merge; his answer is recorded | Step after review (see Ming verification). The reviewer only checks that `pets.test.ts` › "buildPreview() has light and dark panels; the ticket copy equals it" passes against `work/tickets/GAME-044/contact-pets.png` |
| 4a | Keys resolve through the renderer fallback (`w` mirrored) | `pets.test.ts` › "candidateKeys resolves every walk/sit pose of every pet …" (existing; loops over script `PET_IDS`, so it covers the new pets) |
| 4b | Atlas within the size limit | `pets.test.ts` › "atlas is ATLAS_WIDTH wide and fitsCanvas" (existing); impl-log records the atlas height before and after (about +12 rows expected) |
| 4c | Tests pin the new key list | `pets.test.ts` › "PET_KEYS is exactly the 113 keys in OQ-256/D218 order, no .w key"; `scripts/sprites/registry.test.ts` optional-keys test (already uses `PET_KEYS`) |
| 5 | The 4 existing pets' exported frames are unchanged | `git diff --stat main -- 'assets/art/export/pet.cat_*' 'assets/art/export/pet.shiba*' 'assets/art/export/pet.corgi*' assets/art/export/pet.shadow.png` is empty; `committed-atlas.test.ts` › "every pre-GAME-044 frame is unchanged" (new) |
| 6 | Motion matches the ticket | `pets.test.ts` › "walk frames 1 and 3 differ from frame 0 in every direction" (existing); "butterfly walk frames are lifted 2-3 px, sit and sleep touch row 15"; "snowman walk frames keep the base on row 15" (new); the reviewer views the contact sheet |
| 7 | Style guide lists the new pets | The reviewer reads the diff of `docs/art/style-guide.md` (Pets section, l.419-436) |
| 8 | All checks green | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

## Ming verification after merge
- **Before merge (D138, AC 3). This is a step after REVIEW PASS:** the orchestrator opens the PR with
  `work/tickets/GAME-044/contact-pets.png` and asks Ming to review it on the light and dark panels. His answer goes,
  verbatim and dated, under `## Notes / answers from Ming` in `ticket.md`. Without that line the PR is not merged
  (not with `--auto-merge` either). If Ming asks for redraws, the ticket goes back to IMPLEMENT for grid edits, a
  regenerate and a repack.
- After merge: none. Nothing draws these pets until GAME-045 seeds them.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/sprites/pets.mjs` | `PET_IDS` (l.12) gets `butterfly`, `snake`, `snowman` appended after `corgi`. `PET_LEGENDS` (l.24-62) gets 3 legends. `SHAPE` (l.65) maps the new ids to their own shapes. Add one full-frame grid path for each new shape, used by `gridRows` (l.341): explicit 16-row grids per `walk.{s,e,n}.{0..3}`, `sit.{s,e,n}` and `sleep`, built without `SHAPES`, `legRows`, `GAIT_*` or `bottomAlign`. Export a `PET_BANDS` table (see Approach 3) for the tests. Do not change the existing cat, shiba or corgi code paths. Update the comment at l.11 to say that the lib `PET_IDS` is a prefix until GAME-045 | Ticket scope | No |
| `scripts/sprites/pets.test.ts` | Edits listed under Tests | R5, AC 2, 4c, 6 | No |
| `assets/art/export/pet.{butterfly,snake,snowman}.*.png` | **New**, 48 files written by `pnpm sprites:pets` | Pack input | No |
| `src/lib/sprites/keys.json` | Add 48 entries `{ "group": "pet", "dir": null, "layer": "avatar", "tiles": null, "blocks": false, "shadow": false, "optional": true }`, sorted alphabetically like the existing pet block (e.g. near l.3725) | The pack rejects unknown export keys | No |
| `public/sprites/office.png`, `public/sprites/office.json` | Regenerated only by `pnpm sprites:pack --keep-atlas` | AC 1b | No |
| `scripts/sprites/fixtures/atlas-before-game-044.json` | **New.** A `frameDigest` of every frame in the `origin/main` atlas before any change (about 488 frames; record the real count) | AC 5 | No |
| `scripts/sprites/committed-atlas.test.ts` | Add "every pre-GAME-044 frame is unchanged", shaped like l.428-452: the frame total is `<fixture count> + 48`, and new keys must be in `PET_KEYS` and start with `pet.butterfly.`, `pet.snake.` or `pet.snowman.`. Older totals already add `PET_KEYS.length` (l.279, 312, 355, 391, 421, 449), so they need no edit | AC 5 | No |
| `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` | Regenerate with `pnpm vitest run src/lib/layout-editor/editor.golden.test.ts -u`. Expect only `pet.{butterfly,snake,snowman}.*` lines (about 48 x 8) | The snapshot lists every registry key | No |
| `docs/art/style-guide.md` | Pets section (l.419-436): there are now 7 pets (D218), in order; colours for each new pet; the butterfly's lift and the bands for each pet; the snowman hops by squash and stretch only. Heading becomes `### Pets (GAME-038, GAME-044)` | Ticket scope | No |
| `work/tickets/GAME-044/contact-pets.png` | **New.** Copy of `.cache/sprites/pets-preview.png` (7 rows) | AC 3; `.cache/` is git-ignored | No |
| `work/tickets/GAME-044/impl-log.md` | Implementer log: fixture command and count, atlas height before and after, colour choices | Workflow | No |

**Not touched (R4):** `src/lib/sprites/wardrobe.ts` and its test, `src/lib/wardrobe/seed.ts` and its test,
`db/migrations/**`, `scripts/schema-check.mjs`, `src/app/dev/roommap-busy/*`, `src/lib/sprites/pet.ts`, and
`scripts/sprites/placeholders.mjs`, whose drawer is generic over group `pet`. Leave `work/tickets/GAME-038/contact-pets.png`
in place as history; no test reads it any more. No High path is touched (`.claude/loop.config.md:57-63`).

## Data model / migration
None. The seed is GAME-045.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `pets.test.ts` › "PET_KEYS is exactly the 113 keys in OQ-256/D218 order, no .w key": `PET_IDS` equals `["cat_orange","cat_black","shiba","corgi","butterfly","snake","snowman"]`; the length is `PET_IDS.length * 16 + 1` = 113 (l.48-58) | AC 4c |
| `pets.test.ts` › "PET_KEYS equals PET_IDS.flatMap(itemKeys) + pet.shadow; lib PET_IDS is a prefix of script PET_IDS (until GAME-045)" (l.60-67): `PET_IDS.slice(0, LIB_PET_IDS.length)` equals `LIB_PET_IDS`, and `PET_IDS.slice(LIB_PET_IDS.length)` equals exactly `["butterfly","snake","snowman"]`. Comment: GAME-045 restores the equality | Option (b), no drift |
| `pets.test.ts` › "visible height and bottom row per pet; s/n frames centred within 2 px" (l.110-121): read `[lo, hi]` and the allowed `y1` from `PET_BANDS[id][anim]`. The 4 existing pets keep exactly walk [10,14], sit [8,14], sleep [5,12], `y1 = 15` (asserted as literals, so they cannot drift) | AC 2a |
| `pets.test.ts` › "butterfly walk frames are lifted 2-3 px (y1 is 12 or 13); sit and sleep touch row 15" (new) | AC 6, Ming's choice |
| `pets.test.ts` › "snowman walk frames keep the base on row 15; frames 1-3 differ from frame 0 in height or width (squash/stretch)" (new) | AC 6, Ming's choice |
| `pets.test.ts` › "the 7 pets differ in every frame" (l.132, rename only; it already loops `PET_IDS`) | readable set |
| `pets.test.ts` › contact sheet (l.202-214): the path becomes `work/tickets/GAME-044/contact-pets.png` | AC 3 support |
| `committed-atlas.test.ts` › "every pre-GAME-044 frame is unchanged" | AC 5 |

The existing tests for the export, the atlas, `candidateKeys` and `fitsCanvas`, and the palette and walk-differ tests, cover the new pets without edits, because they loop over `PET_KEYS` / `PET_IDS`.
Domain focus (names, dates, nulls, pagination) does not apply.

## Approach
1. **Fixture first.** Before any art change, on a fresh `origin/main`: run a one-off scratchpad script (not committed)
   that writes `frameDigest` (`pack.mjs:23`) over every frame of `public/sprites/office.{png,json}` into
   `atlas-before-game-044.json`, with the same shape as `atlas-before-game-038.json`. If a rebase pulls in new atlas
   frames, regenerate it from `origin/main` right before the final pack (the GAME-038 lesson).
2. **Legends** use colours from style-guide §3 only, plus the outline `#2a3140`. Defaults, which the implementer may
   adjust within §3 and must record in impl-log:
   - Butterfly: wings `#38bdf8`, wing shade `#7d98e3`, spots `#f2c14e`, body outline `#2a3140`. The fills are saturated so the wings read on dark.
   - Snake: body `#4ea56b`, belly and highlight `#7cc893`, shade `#337a4d` (sparingly), eyes `#f2c14e`, tongue `#d64a52`.
   - Snowman: body `#fbf7f0` (not pure white, rule 4), shade `#d2d8e0`, outline `#2a3140` (needed on the light panel),
     scarf `#e86a5a`, hat `#5a7bd6`/`#4462b5`, carrot `#f59e0b`, arms `#a86d36`, eyes and buttons `#2a3140`.
3. **Bands for each pet** (`PET_BANDS`). Keep them tight. The bands are visible height; `y1` is the lowest opaque row:
   | Pet | walk | sit | sleep | walk y1 |
   |---|---|---|---|---|
   | cat_orange, cat_black, shiba, corgi | [10,14] | [8,14] | [5,12] | 15 |
   | butterfly | [7,11] | [7,11] | [5,9] | 12 or 13 (lifted 2-3 px) |
   | snake | [4,7] | [6,10] | [4,7] | 15 |
   | snowman | [11,14] | [10,14] | [8,11] | 15 |
   In every non-walk frame, `y1` is 15. After drawing, shrink each band to the real min and max of that pet's frames, ±1.
   Note the final numbers in impl-log.
4. **Grids** are original art (D218); do not trace the reference pictures.
   - Butterfly walk: the body bobs by 1 px, and the wings change between open, half and closed over frames 0-3. The lowest pixel is on row 12 or 13. `sit` is perched with the wings folded and touches row 15. `sleep` uses folded wings with closed eyes and touches row 15.
   - Snake walk: the body wave shifts in each frame. In the s and n views it is a curve that changes clearly in frames 1 and 3. `sit` is coiled with the head up. `sleep` is coiled flat with the eyes closed.
   - Snowman walk: squash (wider, shorter) and stretch (taller, ≤ 14 px), with the base always on row 15 and no lift. `sit` is a standing pose with the arms down. `sleep` is slumped with the eyes closed.
   - Check that the asymmetry (scarf tail, carrot, hat tilt) reads when `e` is mirrored to `w`.
5. **Registry:** add the 48 `keys.json` entries.
6. **Run** `pnpm sprites:pets`, then `pnpm sprites:pack --keep-atlas`. Never pack without `--keep-atlas`. Copy
   `.cache/sprites/pets-preview.png` to `work/tickets/GAME-044/contact-pets.png`, then regenerate the golden snapshot
   with `-u`, and check that the snapshot, `office.json` and the exports change only `pet.{butterfly,snake,snowman}`.
7. Write the tests, the style-guide section and impl-log, then run all Checks.
8. After REVIEW PASS, the orchestrator opens the PR and gets Ming's contact-sheet answer (see Ming verification).

Rules: R1 changes only `scripts/` and data, with no import from `src/server`. R2, R6 and R7 do not apply (no schema, query
or route). R3 does not apply (no env). R4 means no seed, no migration and no lib `PET_IDS` change. R5 is covered by the
tests above. The art is drawn by Claude, so no credits row is needed.

## Specialist input used
`consult-frontend-developer.md`:
- Adopted option (b) from recommendation 1 (lib `PET_IDS` stays at 4, the parity test becomes a prefix check, GAME-045 re-tightens it).
- Adopted recommendation 2 (a full-frame path for each new shape; the existing paths stay untouched).
- Adopted recommendation 3, made tighter: a band and `y1` rule for each pet, with literal bands for the 4 existing pets.
- Adopted recommendations 4, 5, 6 and 7 (the contact sheet in GAME-044, the fixture from `origin/main`, the golden `-u` run, the style guide, the mirroring check).
- Wording of open questions 2-5 is answered by the orchestrator's instructions (lift 2-3 px; squash and stretch only;
  order after corgi with a 7-row sheet; §3 colours only).
- Correction: the older totals in `committed-atlas.test.ts` already add `PET_KEYS.length`, so they need no edits.
- Correction: the placeholder drawer needs no change.

## Assumptions
- **Decisions for Ming (defaults, non-blocking; he can change them at the contact-sheet review):**
  1. Lib `PET_IDS` stays at 4 until GAME-045. The default is option (b).
  2. The butterfly's walk frames float 2-3 px above row 15, over the shadow. The default is a lift of 2-3 px.
  3. The snowman hops by squash and stretch only, with its base fixed on row 15. The default is no lift.
  4. The order is butterfly, snake, snowman, after corgi, and the contact sheet has 7 rows. This is the default.
  5. The colours are from §3 only, not the reference pictures. The defaults are those in Approach 2: scarf `#e86a5a`, hat `#5a7bd6`.
- Hotspots: no other open ticket (IN_PROGRESS, REVIEW or DONE) touches these files. GAME-045 (BACKLOG) will edit
  `wardrobe.ts`, `seed.ts` and `pets.test.ts` l.60-67 after this ticket merges. Any ticket that repacks the atlas
  before merge forces a re-run of Approach 1 and 6.
- The diff is well over 400 lines, but it is mostly grid data, 48 PNGs, the atlas and the snapshot. The logic diff is small,
  so there is no split.

## Blocking questions
None.

## Split proposal
None. Fallback if Ming's review cycles run long: slice A = butterfly + snake; slice B = snowman.
