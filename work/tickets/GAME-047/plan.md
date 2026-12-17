Status: READY

# Plan — GAME-047: Draw the Chibi boy pet

## Scope summary
- D222 (`work/decisions.md:229`): "Chibi boy (key `chibi_boy`) joins the VIS-08 bundled pets for every org … never
  recolourable, after the D218 pets. Claude draws original MetroCity-style pixel art in the OQ-251 cell (D138) that keeps
  the picture's readable traits: messy black hair with a cowlick, big brown eyes, blush, white jacket with black sleeves
  and a plain blue round badge (no emblem or text), black trousers, white shoes. The picture is a concept reference only,
  not traced or copied (as D218). Same frame set as OQ-252; walks like a small person; `sit` = standing and waving both
  hands; sleeps after 60 s like the other pets (OQ-254). Tickets GAME-047 (art) and GAME-048 (seed migration)."
- D138: Claude draws the frames as pixel grids in code, Ming reviews every sheet, no AI pixel-art generators.
- OQ-251 (16 x 16 cell, about 10-14 px tall, feet at the bottom centre), OQ-252 (walk 4 frames s/e/n, sit s/e/n, sleep:
  16 frames), OQ-256 (keys `pet.<key>.*`). Precedent and pipeline: GAME-044 (`work/tickets/GAME-044/plan.md`).
- Ticket scope: a grid in `scripts/sprites/pets.mjs`; `pnpm sprites:pets` exports `pet.chibi_boy.*.png` and the review
  sheet; `pnpm sprites:pack --keep-atlas`; keys in `keys.json`; the look and motion of the ticket's Scope; readable on the
  light and dark map; the style-guide pet section.
- Out of scope (R4): seeding (GAME-048), any migration, any change to pet movement/rest/flight (GAME-040/041/046), any
  cell larger than OQ-251.

**Deviation from the ticket text (stated explicitly).** The ticket's Scope says "`PET_IDS` gets `chibi_boy` after
`snowman`" and Technical notes list `src/lib/sprites/wardrobe.ts` (`PET_IDS`) and its tests. The lib `PET_IDS`
(`src/lib/sprites/wardrobe.ts:60-68`) drives the seed owned by GAME-048: `src/lib/wardrobe/seed.ts:30` (`PET_NAMES:
Record<(typeof PET_IDS)[number], string>`, typecheck fails without a name) and `SEED_PET_ITEMS` (l.44), which
`seed.test.ts:40-51`, `src/server/wardrobe/pets.db.test.ts`, `character-options-edit.db.test.ts` and
`scripts/schema-check.mjs` compare with the 7 pets the migrations seed. Adding it here would either turn `pnpm test:db`
red or pull seeding into this ticket (R4). Following the GAME-044 precedent (its option b): **only the script
`PET_IDS` in `scripts/sprites/pets.mjs` gets `chibi_boy`**; the lib `PET_IDS` and `seed.ts` stay at 7; the parity test
becomes a prefix test; GAME-048 adds `chibi_boy` to the lib `PET_IDS` and restores the equality (Decision 1).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1a | 1 pet, 16 frames, exported from the grid | `pnpm sprites:pets` then `git status --porcelain assets/art/export` is empty; `pets.test.ts` › "export PNGs: exactly PET_KEYS, each byte-equal to encodePng(buildFrame(key)), anchor [8, 16]" (existing; now 129 keys) |
| 1b | Packed by `pnpm sprites:pack` | `pets.test.ts` › "committed atlas: every pet key is an export frame 16x16 at anchor [8, 16] with the export's pixels" (existing); `committed-atlas.test.ts` › "pack --keep-atlas over the committed atlas reproduces office.png and office.json byte for byte" (existing) |
| 1c | Never recolourable (no index colours) | `pets.test.ts` › "every pet pixel is a style guide section 3 colour or the outline/shadow, never an INDEX grey" (existing, loops `PET_KEYS`) |
| 2a | Fits the OQ-251 cell | `pets.test.ts` › "grids are 16 rows x 16 chars …" and "visible height and bottom row per pet; s/n frames centred within 2 px" (existing, reads `PET_BANDS.chibi_boy`); new "PET_BANDS literals" test |
| 2b | Reads on light and dark backgrounds | Reviewer opens `work/tickets/GAME-047/contact-pets.png` (light and dark panels) and flags any frame whose hair, trousers or jacket edge disappears on either panel; Ming judges it (AC 3) |
| 3 | Ming reviews the contact sheet before merge; answer recorded | Step after REVIEW PASS (see Ming verification). Reviewer only checks `pets.test.ts` › "buildPreview() has light and dark panels; the ticket copy equals it" passes against `work/tickets/GAME-047/contact-pets.png` |
| 4a | Keys resolve through the renderer fallback (`w` mirrored) | `pets.test.ts` › "candidateKeys resolves every walk/sit pose of every pet …" (existing, loops script `PET_IDS`) |
| 4b | Atlas within its size limit | `pets.test.ts` › "atlas is ATLAS_WIDTH wide and fitsCanvas" (existing); impl-log records atlas height before/after (about +6 rows expected from 1024 x 560) |
| 4c | Tests pin the new key list | `pets.test.ts` › "PET_KEYS is exactly the 129 keys in OQ-256/D218/D222 order, no .w key"; `pets.test.ts` › "keys.json: every PET_KEY has the pet entry shape …" (existing) |
| 5 | The 7 existing pets' exported frames are unchanged | `git diff --stat origin/main -- 'assets/art/export/pet.cat_*' 'assets/art/export/pet.shiba*' 'assets/art/export/pet.corgi*' 'assets/art/export/pet.butterfly*' 'assets/art/export/pet.snake*' 'assets/art/export/pet.snowman*' assets/art/export/pet.shadow.png` is empty; `committed-atlas.test.ts` › "every pre-GAME-047 frame is unchanged" (new) |
| 6 | Motion and look match the ticket | New `pets.test.ts` tests: "chibi_boy walk: legs alternate …", "chibi_boy sit waves both hands …", "chibi_boy sleep: curled, eyes closed …"; reviewer views the contact sheet |
| 7 | Style guide lists the new pet, palette and bands | Reviewer reads the diff of `docs/art/style-guide.md` (Pets section, l.419-448) |
| 8 | UI PR carries screenshots (CLAUDE.md) | PR body links `work/tickets/GAME-047/contact-pets.png` and `work/tickets/GAME-047/screenshots/chibi-map.png` with `?raw=true` blob URLs |
| 9 | All checks green | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

## Ming verification after merge
- **Before merge (D138, AC 3). This is a step after REVIEW PASS:** the orchestrator opens the PR with the contact sheet
  and the in-map screenshot and asks Ming to judge the likeness on the light and dark panels, plus Decisions 2-6 below.
  His answer goes, verbatim and dated, under `## Notes / answers from Ming` in `ticket.md`. Without that line the PR is
  not merged (not with `--auto-merge` either). Redraw requests send the ticket back to IMPLEMENT (grid edits,
  `pnpm sprites:pets`, `pnpm sprites:pack --keep-atlas`, new contact sheet and screenshot).
- After merge: none. No org owns the Chibi boy until GAME-048 seeds it.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/sprites/pets.mjs` | l.1 header comment: add GAME-047 / D222. l.11 comment: "The lib PET_IDS in src/lib/sprites/wardrobe.ts is a prefix of this list until GAME-048 seeds `chibi_boy` (D222)". `PET_IDS` (l.12-20): append `"chibi_boy"` after `"snowman"`. `PET_LEGENDS` (l.32-95): add `chibi_boy` legend (Approach 2). `SHAPE` (l.98-106): `chibi_boy: "chibi_boy"`. New block after the snowman grids (before `fullRows`, l.~608): Chibi boy grids (Approach 4). `fullRows` (l.610): add an explicit `if (id === "chibi_boy") { … }` branch **before** the snowman fall-through at l.645. `PET_BANDS` (l.664-672): add `chibi_boy`. `gridRows` (l.676): add `id === "chibi_boy"` to the full-frame dispatch. Do not touch `SHAPES`, `legRows`, `GAIT_*`, `bottomAlign`, the butterfly/snake/snowman grids or the preview/export code | Ticket scope | No |
| `scripts/sprites/pets.test.ts` | Edits under Tests | R5; AC 2, 4c, 6 | No |
| `assets/art/export/pet.chibi_boy.*.png` | **New**, 16 files written by `pnpm sprites:pets` | Pack input | No |
| `src/lib/sprites/keys.json` | 16 entries `{ "group": "pet", "dir": null, "layer": "avatar", "tiles": null, "blocks": false, "shadow": false, "optional": true }`, alphabetical in the pet block (after `pet.butterfly.*`, before `pet.corgi.*`) | Pack rejects unknown export keys | No |
| `public/sprites/office.png`, `public/sprites/office.json` | Regenerated only by `pnpm sprites:pack --keep-atlas` | AC 1b | No |
| `scripts/sprites/fixtures/atlas-before-game-047.json` | **New.** `frameDigest` of every frame of the `origin/main` atlas before any art change (536 frames expected; record the real count) | AC 5 | No |
| `scripts/sprites/committed-atlas.test.ts` | Add "every pre-GAME-047 frame is unchanged" (shape of l.455-481, total `<fixture count> + 16`, new keys match `/^pet\.chibi_boy\./` and are in `PET_KEYS`). Update the GAME-044 test l.476 to `488 + 48 + 16` and l.478 regex to `/^pet\.(butterfly|snake|snowman|chibi_boy)\./` (comment: GAME-047 adds 16) | AC 5; the GAME-044 test hard-codes its totals | No |
| `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` | Regenerate with `pnpm vitest run src/lib/layout-editor/editor.golden.test.ts -u`; only `pet.chibi_boy.*` lines may appear | Snapshot lists every registry key | No |
| `src/lib/sprites/pet.test.ts` | l.141: add `"pet.chibi_boy"` to the not-flying list | D222 "walks like a small person" | No |
| `docs/art/style-guide.md` | Pets section l.419-448: heading `### Pets (GAME-038, GAME-044, GAME-047)`; "The 8 pets (… D222 adds the Chibi boy)"; ids list adds `chibi_boy`; Chibi boy palette and two-tone outline; "the Chibi boy has its own full-frame grids with legs (walks like a small person), `sit` = standing and waving both hands, `sleep` = curled up with eyes closed"; its bands | Ticket scope | No |
| `work/tickets/GAME-047/contact-pets.png` | **New.** Copy of `.cache/sprites/pets-preview.png` (8 rows) | AC 3; `.cache/` is git-ignored | No |
| `work/tickets/GAME-047/screenshots/chibi-map.png` | **New.** In-map screenshot (Approach 8); optional `chibi-map.gif` for the walk | CLAUDE.md UI PR rule | No |
| `work/tickets/GAME-047/impl-log.md` | Fixture command and count, atlas size before/after, final colours and bands, screenshot method | Workflow | No |

**Not touched (R4):** `src/lib/sprites/wardrobe.ts` and `wardrobe.test.ts` (l.73-80 literal stays at 7),
`src/lib/wardrobe/seed.ts` and its test, `db/migrations/**`, `scripts/schema-check.mjs`, `src/app/dev/roommap-busy/*`
(edited only locally for the screenshot, then reverted; Approach 8), `src/lib/sprites/pet.ts`,
`scripts/sprites/placeholders.mjs`. `work/tickets/GAME-044/contact-pets.png` stays as history (no test reads it after
this ticket). No High path is touched (no file matches the `high:` globs in `.github/risk-tiers.yml`).

## Data model / migration
None. The seed is GAME-048.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `pets.test.ts` › "PET_KEYS is exactly the 129 keys in OQ-256/D218/D222 order, no .w key" (l.49-68): literal `PET_IDS` adds `"chibi_boy"` last; `toHaveLength(129)` | AC 4c |
| `pets.test.ts` › "PET_KEYS equals PET_IDS.flatMap(itemKeys) + pet.shadow; lib PET_IDS is a prefix of script PET_IDS (until GAME-048)" (l.70-77): replace `expect(PET_IDS).toEqual([...LIB_PET_IDS])` with `PET_IDS.slice(0, LIB_PET_IDS.length)` equals `[...LIB_PET_IDS]` and `PET_IDS.slice(LIB_PET_IDS.length)` equals `["chibi_boy"]`; comment "GAME-048 restores the equality". The `PET_KEYS` / `itemKeys` and `PET_LEGENDS` order assertions stay over script `PET_IDS` | Decision 1, no drift |
| `pets.test.ts` › "PET_BANDS of the GAME-044 pets keep their literals" (new, next to l.120): butterfly, snake, snowman equal their current l.669-671 values | AC 5 support |
| `pets.test.ts` › "chibi_boy walk: legs alternate; frames 1 and 3 differ from frame 0 and from each other in the bottom 3 rows; y1 is 15" (new, every direction s/e/n) | AC 6 (walks like a small person) |
| `pets.test.ts` › "chibi_boy sit waves both hands: hand pixels above the jacket" (new): on `keyRows`, the hand letter `P` appears above the first jacket row (first row with `W`) in `sit.s`, `sit.e`, `sit.n`; in `sit.s` and `sit.n` on both halves (a `P` at col ≤ 7 and one at col ≥ 8); in every walk frame no `P` is above the first `W` row | AC 6 (rest pose = wave, D222) |
| `pets.test.ts` › "chibi_boy sleep: eyes closed (no E letter), y1 15, wider than tall" (new) | AC 6 (curled, eyes closed) |
| `pets.test.ts` › "the 8 pets differ in every frame" (l.176, rename only) | readable set |
| `pets.test.ts` › contact sheet (l.247-258): path becomes `work/tickets/GAME-047/contact-pets.png` | AC 3 support |
| `committed-atlas.test.ts` › "every pre-GAME-047 frame is unchanged" (new) and the GAME-044 test's totals/regex | AC 5 |
| `src/lib/sprites/pet.test.ts` › "isFlyingPet: only pet.butterfly" (l.141, add `pet.chibi_boy`) | D222 |

Existing tests for export, atlas, `candidateKeys`, `fitsCanvas`, palette, bands/centring and "walk frames 1 and 3
differ" cover the new pet without edits because they loop over `PET_KEYS` / `PET_IDS`. Domain focus (names, dates,
nulls, pagination) does not apply.

## Approach
1. **Fixture first.** On a fresh `origin/main`, before any art change, run a scratchpad script (not committed) that
   writes `frameDigest` (`scripts/sprites/pack.mjs`) of every frame of `public/sprites/office.{png,json}` into
   `scripts/sprites/fixtures/atlas-before-game-047.json`, same shape as `atlas-before-game-044.json` (the GAME-044
   impl-log l.4-5 describes the method). Expect 536 frames. If a rebase brings new atlas frames, regenerate it from
   `origin/main` right before the final pack.
2. **Legend** (section 3 colours only, outline letters included; the implementer may adjust within §3 and records the
   final choice in impl-log). Default (Decision 3):
   - `O` outline `#2a3140` (face, jacket, shoes, hands); `R` light rim `#8b95a7` used only on the outer edge of hair and
     trousers so they read on the dark panel (the `cat_black` precedent, Ming D138);
   - `H` hair `#262b33`, `J` hair highlight `#3a4250`; `K` sleeves and trousers `#3a4250`;
   - `L` skin `#f3e6d0`, `P` hands `#f3e6d0` (separate letter so the wave is testable), `T` blush `#e8b8a0`;
   - `E` eye `#3a2a20` (dark brown), `Y` iris `#a86d36` (brown; the "big brown eyes" are 1 x 2 px: `E` over `Y`);
   - `W` jacket and shoes `#fbf7f0`, `S` jacket shade `#d2d8e0`, `U` badge `#5a7bd6` (1 px, s view and e view only).
   `Object.keys(PET_LEGENDS)` must keep `PET_IDS` order, so `chibi_boy` is the last legend.
3. **Bands** (`PET_BANDS.chibi_boy`, Decision 4), start values, then tightened to the real min/max ±1 after drawing and
   recorded in impl-log: `walk: [13, 14], sit: [13, 14], sleep: [7, 9], walkY1: [15, 15]`. Sit and sleep touch row 15.
   s/n frames centred within 2 px (`|x0 + x1 + 1 - 16| <= 2`), including the raised hands.
4. **Grids** (original art, D222/D218; look at the reference, do not trace it). Use `at(rows, 15)` and `back(rows, map)`
   (l.384-390) like the GAME-044 pets. Budget at 14 px: hair/head 7 rows (cowlick 1 px on top, messy fringe), body 4
   rows (white jacket, black sleeves, badge), legs 3 rows (black trousers, white shoes on row 15).
   - `walk.{s,e,n}.{0..3}`: frame 0 standing (legs together), frames 1 and 3 the two alternate steps (left leg forward /
     right leg forward; in `e`, front and back leg swap), frame 2 a passing pose with a 1 px body bob or arm swing so it
     differs from 0. Arms down beside the jacket (no `P` above the jacket). `n` = `back(s, { E: "H", Y: "H", T: "H", L: "H", U: "W" })` adjusted so the back of the head is all hair.
   - `sit.{s,e,n}` = standing and waving both hands (Decision 2): `s` both arms up beside the head, hands `P` at head
     height outside the hair; `e` near arm raised in front of the face, far hand visible above the shoulder; `n` back
     view with both hands up. One static frame per direction (OQ-252 has one sit frame; no renderer change).
   - `sleep` (side view facing `e`): curled up lying on the floor, head on the right, eyes closed as an `O` lash line
     (no `E`), knees tucked, about 10-12 wide x 7-9 tall, touching row 15.
   - Mirroring: `w` = flipped `e`; the badge, cowlick and raised arm move to the other side. Check on the contact sheet.
5. **Registry:** add the 16 `keys.json` entries.
6. **Run** `pnpm sprites:pets`, then `pnpm sprites:pack --keep-atlas` (never without `--keep-atlas`). Copy
   `.cache/sprites/pets-preview.png` to `work/tickets/GAME-047/contact-pets.png`. Regenerate the golden snapshot with
   `-u`. Check that `office.json`, the snapshot and the exports change only `pet.chibi_boy.*` (plus atlas size/positions
   of appended frames) and that the AC 5 `git diff --stat` is empty.
7. Write the tests, the style-guide section and impl-log, then run all Checks.
8. **In-map screenshot** (CLAUDE.md UI PR rule; nothing committed but the PNG/GIF). The dev demo
   `/dev/roommap-busy` takes pets from the lib `PET_IDS`, which does not include `chibi_boy` (Decision 1), so:
   - Make a **local, uncommitted** edit: in `src/app/dev/roommap-busy/BusyRoomDemo.tsx` set the pet at l.59 (walkers),
     l.88 (own, standing → wave pose) and l.101 (sofa sitters → sleeping pets) to `"pet.chibi_boy"`, and in
     `busy-fixture.ts` l.65 likewise. This shows walk, the waving rest pose and sleep in one map.
   - `pnpm dev`, then a Playwright script kept in the session scratchpad (install Playwright there with
     `npm i playwright && npx playwright install chromium`; not added to `package.json`) opens
     `http://127.0.0.1:<port>/dev/roommap-busy`, waits for the canvas, and writes
     `work/tickets/GAME-047/screenshots/chibi-map.png` (`deviceScaleFactor: 2`, clipped to the area around the
     own avatar and a walker); optionally a short GIF of the walk as `chibi-map.gif`.
   - Revert: `git checkout -- src/app/dev/roommap-busy` and confirm `git status --porcelain src/` is empty before
     committing. Record the method in impl-log. If the dev server cannot run in the session, the PR says why and shows
     the contact sheet only.
9. After REVIEW PASS the orchestrator opens the PR (contact sheet + in-map screenshot, `?raw=true` blob links, the list
   of Decisions) and gets Ming's answer (Ming verification). After merge, the orchestrator appends to the GAME-048
   ticket: "add `chibi_boy` to the lib `PET_IDS` (`src/lib/sprites/wardrobe.ts`) and `wardrobe.test.ts`, `PET_NAMES`
   'Chibi boy', and restore `pets.test.ts` lib-equals-script `PET_IDS`" (GAME-047 does not edit GAME-048's ticket).

Rules: R1, only `scripts/`, data, docs and tests change; no `src/server` import. R2, R6, R7 do not apply (no schema,
query or route). R3 does not apply (no env). R4: no seed, migration, lib `PET_IDS` or renderer change; the demo edit is
local and reverted. R5 is covered by the tests above. Art is Claude-drawn, so no CREDITS row.

## Specialist input used
`consult-frontend-developer.md`:
- Adopted the GAME-044 option (b) for the lib `PET_IDS` / seed conflict (BLOCKER-level finding, recommendation 3): the
  script leads, prefix parity test, GAME-048 restores equality. Stated above as a deviation from the ticket text.
- Adopted recommendation 1 and 2 (own `fullRows` branch; fixture first from `origin/main`; golden `-u`; no change to
  other pets' code paths). Added: the branch must come before the snowman fall-through in `fullRows` (l.645).
- Adopted recommendation 4, made testable with a separate hand letter `P` (the wave test) and an extra literal-bands test
  for the GAME-044 pets.
- Adopted recommendation 5 and 6 (style guide; PR with contact sheet and in-map screenshot); the screenshot method is
  the open question 2 answer (local uncommitted demo override + scratch Playwright).
- Adopted the `committed-atlas.test.ts` finding: the GAME-044 test hard-codes `488 + 48` and its regex, so it is edited.
- Adopted the optional `isFlyingPet` assertion.
- Open question 3 answered with Decision 3 (two outline letters: dark `O`, light `R` rim only on hair/trousers, instead
  of a full light rim that would weaken the white jacket on the light panel). Open question 4 answered with Decision 4.

## Assumptions
- **Decisions for Ming (defaults, non-blocking; he can change them at the contact-sheet review, D138):**
  1. Lib `PET_IDS` and `seed.ts` stay at 7 pets until GAME-048 (GAME-044 precedent); only the script `PET_IDS` gets
     `chibi_boy` here. The ticket text says otherwise; this is the deliberate deviation.
  2. The wave is one static pose per direction (both hands up), since OQ-252 has one `sit` frame and animating it would
     be a renderer change (out of scope). An animated wave would be a follow-up.
  3. Colours from §3 only: hair `#262b33`/`#3a4250`, sleeves and trousers `#3a4250`, light rim `#8b95a7` on hair and
     trousers only, jacket and shoes `#fbf7f0`, skin `#f3e6d0`, blush `#e8b8a0`, eyes `#3a2a20` over `#a86d36`, badge
     `#5a7bd6`. No new palette rows.
  4. The Chibi boy may be 13-14 px tall in walk and sit (top of OQ-251's 10-14 px), so the head-heavy chibi shape keeps
     the eyes and hair readable.
  5. Order: last, after `snowman`; the contact sheet has 8 rows.
  6. The badge is a single blue pixel (no emblem, no text, D222), shown in the s and e views only.
- Hotspots: no other open ticket (IN_PROGRESS, REVIEW, DONE) edits these files (checked `work/backlog.md`: SIM-225 DONE
  and SIM-229.1 PLANNING do not touch the atlas, `keys.json`, `pets.mjs` or the style guide). GAME-048 (BACKLOG) will
  edit `wardrobe.ts`, `seed.ts` and `pets.test.ts` l.70-77 after this merges. Any ticket that repacks the atlas before
  merge forces a re-run of Approach 1 and 6 (binary PNG conflict).
- `scripts/sprites/fixtures/atlas-before-game-044.json` and the GAME-038 fixture stay valid: their frames are unchanged,
  and the GAME-038 test already counts `PET_KEYS.length`.
- `src/lib/validate/sprite-manifest.test.ts` copes with 552 frames (GAME-044 made it wrap at 500); if not, a minimal fix
  is recorded in impl-log.
- The diff is over 400 lines, but mostly grid data, 16 PNGs, the atlas and the snapshot; the logic diff is small, so no
  split.

## Blocking questions
None.

## Split proposal
None.
