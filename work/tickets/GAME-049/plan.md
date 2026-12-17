Status: READY

# Plan — GAME-049: Draw the Coat boy pet

## Scope summary
- D223 (`work/decisions.md:230`): "Coat boy (key `coat_boy`) joins the VIS-08 bundled pets for every org (existing and
  new), visible, 500 cookies, never recolourable, after the Chibi boy. Drawn like the Chibi boy (D222 as amended): a
  standing human in its own 32 x 48 cell, taller than the character, chibi proportions, original pixel art that keeps the
  picture's readable traits (messy black hair, blue eyes, smile, blush, long beige coat over a dark grey hoodie and
  striped shirt, black cargo trousers, dark shoes); the picture is a concept reference only, not traced. Walks upright;
  `sit` = standing as in the picture (one hand in the pocket, the other holding the coat, smiling); sleeps after 60 s like
  the other pets."
- D222 as amended (`work/decisions.md:229`): standing human, about 36-40 px in its own larger cell, chibi style "big head
  about half the height, large round eyes with highlights, blush, short limbs, soft rounded silhouette".
- Ticket Scope: "about the Chibi boy's final width (standing ~20 px, Ming 2026-12-17) and height; every pixel outlined;
  readable on the light and the dark map background. Distinct from the Chibi boy at a glance (coat colour, blue eyes,
  smile)." Keys `pet.coat_boy.walk.{s,e,n}.{0..3}`, `pet.coat_boy.sit.{s,e,n}`, `pet.coat_boy.sleep`; "script `PET_IDS`
  gets `coat_boy` after `chibi_boy` (the lib `PET_IDS` follows in GAME-048, as in GAME-047)".
- D138: Claude draws pixel grids in code, Ming reviews every sheet. OQ-252 frame set (16 frames, no `w` key).
- Ming 2026-12-17: "vẽ luôn vào PR #528": this ticket runs on `claude/practical-archimedes-h49oet` (GAME-047's branch,
  Chibi boy already there) and ships in PR #528. The GAME-047 dependency is met inside the branch.
- Out of scope (R4): seeding and lib `PET_IDS` (GAME-048); any renderer change; any change to the 8 existing pets'
  frames, including the Chibi boy's `CB_*` grids.

Method: GAME-047 attempts 2-3 (`work/tickets/GAME-047/plan.md`, `impl-log.md`, `review.md`). The per-pet cell support
(`PET_CELLS`, `cellOf`, `atCell`, `stamp`, `mirror`, preview `tileH`, keys.json `tiles [1, 1]`) already exists; this
ticket adds a second human pet on top of it.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1a | 1 pet, 16 frames, exported from the grids | `pnpm sprites:pets` then `git status --porcelain assets/art/export` is empty; `pets.test.ts` › "export PNGs: exactly PET_KEYS, each byte-equal to encodePng(buildFrame(key)), anchor per cell" (existing, generic) |
| 1b | In the D222 cells (walk/sit 32 x 48, sleep 32 x 16) | `pets.test.ts` › "pet cells: human pets walk/sit 32x48, sleep 32x16; every other pet 16x16" (edited); "committed atlas: every pet key is an export frame of its cell size and anchor …" (existing) |
| 1c | Packed by `pnpm sprites:pack` | `committed-atlas.test.ts` › "pack --keep-atlas over the committed atlas reproduces office.png and office.json byte for byte" (existing) |
| 1d | Never recolourable | `pets.test.ts` › "every pet pixel is a style guide section 3 colour or the outline/shadow, never an INDEX grey" (existing, loops `PET_KEYS`) |
| 2a | Stands and walks upright, legs alternate | `pets.test.ts` › "<id> stands upright …" and "<id> walk: legs alternate …; y1 is 47" (parameterised over `HUMAN_PETS`) |
| 2b | Taller than the owner's character | `pets.test.ts` › "human pets in the committed manifest › are taller than any character frame" (parameterised); `screenshots/coat-map.png` |
| 2c | Every pixel outlined | `pets.test.ts` › "<id>: every pixel is outlined" (parameterised) |
| 2d | Chibi proportions, about the Chibi boy's width | "<id> proportions: head is 45-55% …; eye highlight I in s and e, none in n" (parameterised); "coat_boy: standing width 18-22 px, centred" (new) |
| 2e | Look traits and distinct from the Chibi boy | "coat_boy look: blue iris, beige long coat below the waist, closed smile" (new, see Tests); "the 9 pets differ in every frame" (renamed); Ming judges likeness (AC 3) |
| 2f | Rest pose = standing as in the picture | "coat_boy sit: one hand holds the coat at the chest, the other is in the pocket" (new) |
| 2g | Sleep = lying down, eyes closed | "<id> sleep: eyes closed (no E or I), y1 is 15, wider than tall" (parameterised) |
| 2h | Readable on light and dark | Reviewer opens both panels of `work/tickets/GAME-047/contact-pets.png` and `screenshots/coat-map.png`; flags any frame where hair, trousers, shoes, hoodie or coat edge vanish |
| 3 | Ming reviews contact sheet + in-map screenshot before merge; answer recorded | After REVIEW PASS (Ming verification). Reviewer only checks "buildPreview() has light and dark panels; the ticket copy equals it" |
| 4a | Key resolves through the renderer fallback (`w` mirrored) | "candidateKeys resolves every walk/sit pose of every pet …" (existing, loops script `PET_IDS`) |
| 4b | The larger cell works on the map and in previews | "human pets in the committed manifest › feet on the tile bottom, centred; zzz just above; click box is the frame" and "› picker preview box is 48 high" (parameterised) |
| 4c | Atlas within its size limit | "atlas is ATLAS_WIDTH wide and fitsCanvas" (existing); impl-log states atlas px before/after |
| 4d | Tests pin the key list | "PET_KEYS is exactly the 145 keys …" (edited); keys.json shape test (edited); `src/lib/sprites/registry.test.ts:40` → 145 |
| 5 | The 8 existing pets' frames unchanged | `committed-atlas.test.ts` › "every pre-GAME-049 frame is unchanged" (new, 552-frame fixture); `git diff --stat <base> -- assets/art/export` lists only `pet.coat_boy.*`, where `<base>` is the branch commit before GAME-049's first change (impl-log records it) |
| 6 | Style guide lists the pet, palette, bands | Reviewer reads the `docs/art/style-guide.md` Pets section diff (l.419-460) |
| 7 | UI PR screenshots | `work/tickets/GAME-049/screenshots/coat-map.png`, `screenshots/coat-preview.png` and the refreshed `work/tickets/GAME-047/contact-pets.png` committed |
| 8 | All checks green | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

## Ming verification after merge
- **Before merge (D138, AC 3), after REVIEW PASS:** the orchestrator updates PR #528's body with the 9-row contact
  sheet, `coat-map.png` (both boys beside a character) and `coat-preview.png` (pose strip), and asks Ming to judge the
  likeness on both panels plus Decisions 2-11 below. His answer goes verbatim and dated under `## Notes / answers from
  Ming` in `ticket.md`. No merge without it. Redraws go back to IMPLEMENT (grids, `pnpm sprites:pets`,
  `pnpm sprites:pack --keep-atlas`, version constant, new sheet and screenshots).
- After merge: none. No org owns the Coat boy until GAME-048 seeds it.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/sprites/fixtures/atlas-before-game-049.json` | **New**, first step, from the current branch atlas (552 frames incl. `chibi_boy`), same shape and `frameDigest` method as `atlas-before-game-047.json` | AC 5 | No |
| `scripts/sprites/committed-atlas.test.ts` | l.476-481: total `488 + 48 + 32`, regex `/^pet\.(butterfly\|snake\|snowman\|chibi_boy\|coat_boy)\./`; l.484-510: total `536 + 32`, regex `/^pet\.(chibi_boy\|coat_boy)\./`; new test "every pre-GAME-049 frame is unchanged" (`552`, then `552 + 16`, new keys `/^pet\.coat_boy\./`) | AC 5 | No |
| `scripts/sprites/pets.mjs` | l.1 header adds GAME-049/D223; l.11 comment "until GAME-048 seeds `chibi_boy` and `coat_boy`"; `PET_IDS` (l.12-21) + `"coat_boy"`; `PET_CELLS` (l.25) + `coat_boy` same cells; `PET_LEGENDS.coat_boy` (after l.122, Decisions 2-7); `SHAPE` (l.126-135) + `coat_boy`; new `CO_*` parts + `coatStand`/`coatSleep`/`coatRows` after `chibiRows` (l.868-871); `fullRows` (l.875) + `coat_boy` branch; `PET_BANDS.coat_boy` (after l.937); `gridRows` dispatch (l.942) + `coat_boy`. **No edit** to any `CB_*` array, `chibiStand`, `chibiSleep`, `at`, `pad`, `atCell`, `SIZE`, `buildFrame`, `tile`, `buildPreview` | Ticket scope | No |
| `scripts/sprites/pets.test.ts` | Edits under Tests | R5 | No |
| `assets/art/export/pet.coat_boy.*.png` | 16 new files from `pnpm sprites:pets` | Pack input | No |
| `src/lib/sprites/keys.json` | 16 `pet.coat_boy.*` entries inserted alphabetically after the `pet.chibi_boy.*` block, before `"pet.corgi.sit.e"` (l.4301): `group pet, dir null, layer avatar, blocks false, shadow false, optional true`, `tiles [1, 1]` for walk/sit, `null` for sleep | Pack rejects unknown export keys; anchors per cell | No |
| `public/sprites/office.png`, `office.json` | Only via `pnpm sprites:pack --keep-atlas` | AC 1c | No |
| `src/ui/announcements/officeScene.ts` | l.8 `OFFICE_ATLAS_VERSION` = new `meta.version`; `SCENE_PROPS` x/y (l.27-31) only if the repack moved them (`officeScene.test.ts` tells) | Forced by existing test | No |
| `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` | `pnpm vitest run src/lib/layout-editor/editor.golden.test.ts -u`; only `pet.coat_boy.*` lines may appear | Snapshot lists registry keys | No |
| `src/lib/sprites/registry.test.ts` | l.40 `129` → `145` | Forced count | No |
| `src/lib/sprites/pet.test.ts` | l.144 add `"pet.coat_boy"` to the not-flying list | Coverage | No |
| `src/lib/sprites/wardrobe-sheet-frames.test.ts` | l.106 exclusion → `!/^pet\.(chibi_boy\|coat_boy)\./.test(k)` (upload template stays 16 x 16) | Forced by the own cell | No |
| `docs/art/style-guide.md` | Pets section: heading adds GAME-049; l.421 "The 9 pets … D223 adds the Coat boy"; l.426 ids list + `coat_boy`; l.428-431 cell line "The Chibi boy and the Coat boy …"; palette sentence for the Coat boy after l.444; l.451-455 human-pet paragraph covers both (Coat boy rest pose, side-face sleep); l.457 bands | Ticket scope | No |
| `work/tickets/GAME-047/contact-pets.png` | Replaced by the new 9-row `.cache/sprites/pets-preview.png` (Decision 10) | AC 3, test-pinned path | No |
| `work/tickets/GAME-049/screenshots/coat-map.png` | **New** (Approach 8) | CLAUDE.md UI PR rule | No |
| `work/tickets/GAME-049/screenshots/coat-preview.png` | **New** pose strip (Approach 8) | CLAUDE.md UI PR rule | No |
| `work/tickets/GAME-049/impl-log.md` | **New** | Workflow | No |

**Not touched (R4):** `src/lib/sprites/wardrobe.ts`, `src/lib/wardrobe/seed.ts` and their tests, `db/migrations/**`,
`scripts/schema-check.mjs`, `scripts/sprites/pack.mjs`, `src/lib/sprites/pet*.ts`, `depth.ts`, `src/ui/portal/**`,
`src/app/dev/**` (local screenshot edit only, reverted), every `CB_*` grid and every other pet's export. No High path
(`.github/risk-tiers.yml`).

## Data model / migration
None. The seed is GAME-048.

## API contract
None.

## Tests to write
All in `scripts/sprites/pets.test.ts` unless named. Add near the top: `const HUMAN_PETS = ["chibi_boy", "coat_boy"] as const;`
and `const isHuman = (k: string) => /^pet\.(chibi_boy|coat_boy)\./.test(k);`

| Test (file › name) | Covers |
|---|---|
| "PET_KEYS is exactly the 145 keys in OQ-256/D218/D222/D223 order, no .w key" (l.55-75): ids + `"coat_boy"`, `129` → `145` | AC 4d |
| Prefix parity (l.77-86): remainder `["chibi_boy", "coat_boy"]`; comment "GAME-048 seeds both" | Decision 1 |
| keys.json shape (l.88-101): `tiles: /^pet\.(chibi_boy\|coat_boy)\.(walk\|sit)\./` | AC 4d |
| "pet cells: human pets walk/sit 32x48, sleep 32x16; every other pet 16x16" (l.105-116): `isHuman(k)` | AC 1b |
| "PET_BANDS of the human pets keep their literals" (l.221-228): chibi_boy unchanged; `coat_boy` literal (Approach 4 values as measured) | AC 2 |
| `describe.each(HUMAN_PETS)` (or `for (const id of HUMAN_PETS)`) around l.230-312 except the wave test: upright, legs alternate (`slice(38)`, y1 47), sleep (no E/I, y1 15, wider than tall), every pixel outlined, proportions (head 45-55%, `I` in s/e, none in n). Names keep the `<id>` prefix so chibi_boy's existing names stay | AC 2a, 2c, 2d, 2g |
| "chibi_boy sit waves both hands …" (l.251-270): unchanged, chibi only | GAME-047 |
| **New** "coat_boy sit: one hand holds the coat at the chest, the other is in the pocket": in `sit.s` every `P` is at x < 16 and at least one `P` is on a row ≤ 35 (chest; walk hands hang at rows ≥ 36); `sit.e` has a `P` on a row ≤ 35; `sit.n` differs from `walk.n.0`; every `walk.*` frame has no `P` on a row ≤ 35 | AC 2f |
| **New** "coat_boy look: blue iris, long beige coat, closed smile": `PET_LEGENDS.coat_boy` `Y` = `#3b7dd4`, `C` = `#ead9c0`, `M` = `#a86d36`; `walk.s.0` contains `Y`, `I`, `M`, `T`; it has a `C` pixel on a row below the last `G` (hoodie) row (coat hem longer than the hoodie) | AC 2e |
| **New** "coat_boy: standing width 18-22 px": bbox width of every `walk.*` frame in [18, 22] and of every `sit.*` frame ≤ 26 | AC 2d (Ming's width) |
| "the 9 pets differ in every frame" (l.314, rename only) | AC 2e |
| `standingKeys` (l.391) → all `isHuman` non-sleep keys; "human pets in the committed manifest" (l.395-453): loop `rest.prefix` over `pet.chibi_boy` and `pet.coat_boy` (feet on tile bottom, centred; zzz within 12 px above the first sleep row; click box 32 x 48; picker box 48) | AC 2b, 4b |
| `committed-atlas.test.ts` › "every pre-GAME-049 frame is unchanged" (new) and the two total/regex edits | AC 5 |
| `src/lib/sprites/registry.test.ts:40` 145; `pet.test.ts:144` not flying; `wardrobe-sheet-frames.test.ts:106` exclusion | forced |

Contact-sheet test (l.455-467) unchanged (path kept, Decision 10). Palette, `candidateKeys`, export, atlas and
`fitsCanvas` tests loop `PET_KEYS`/`PET_IDS` and stay as they are. Domain focus (names, dates, nulls, pagination) does
not apply.

## Approach
1. **Fixture first, before any art or pack change.** Scratchpad script (not committed, as GAME-047): read the committed
   `public/sprites/office.json`/`office.png`, write `scripts/sprites/fixtures/atlas-before-game-049.json` with
   `{ w, h, anchor, head, tiles, blocks, source, sha: frameDigest(atlas, f) }` per frame (same shape as
   `atlas-before-game-047.json`). Expect 552 frames; record count, atlas size (1024 x 587) and the base commit in
   impl-log. Add the new committed-atlas test; it passes before any change.
2. **Plumbing with a placeholder:** `PET_IDS`, `PET_CELLS.coat_boy = { walk: [32, 48], sit: [32, 48], sleep: [32, 16] }`,
   legend, `SHAPE`, `fullRows`/`gridRows` dispatch (l.875 and l.942: the `gridRows` condition is the only other
   hard-coded id check; `buildFrame`, `tile`, `buildPreview`, `cellOf` are generic), keys.json, test edits. Run
   `pnpm sprites:pets`; `git status --porcelain assets/art/export` must list only new `pet.coat_boy.*` files.
3. **Grids** (original art; look at `reference/concept.webp`, do not trace). Parallel `CO_*` parts in `pets.mjs`, same
   layout constants as `chibiStand` (canvas 32 x 48, head at x 6, `top = 10 + bob`, `ty = top + 20`, leg units at
   x 11/16 in s/n, `CB_E_LEGS` in e, feet on row 47). Reuse unchanged helpers and timing arrays (`stamp`, `mirror`,
   `atCell`, `legUnit`-style units, `CB_E_LEGS`, `CB_S_LEGS`, `CB_S_SWING`) by reference only; new leg units for dark
   trousers/shoes (`legUnit` hard-codes `W` shoes) as `coLeg(n, left)` / `coLegE(n, back)`.
   - **Head (20 x 20, s/e/n):** may start from `CB_HEAD_S` via `.map` substitution, but redraw the hair rows 0-10: no
     single cowlick; 3-4 messy tufts on top and side flicks, a centre parted fringe with one strand down between the eyes
     (the picture's look), still ≤ 20-22 wide. Face rows: eyes 4-5 x 6 with `E` dark lid/pupil, `Y` blue iris, `V`
     lighter lower iris, `I` highlight; `T` blush under each eye; a closed smile `M` (3-5 px shallow curve, no open
     mouth). Keep skin `L` only in the head (the neck/collar uses `G`/stripes), so the proportions test measures the head.
     e view: one eye, profile smile; n view: hair only.
   - **Torso and coat (rows ty..~ty+12):** open beige coat `C` with shade `D` on the far edges and lapels (2-3 px each
     side), dark grey hoodie `G`/`F` between the lapels with a 1 px zip line `F`, a hood rim at the collar, 2-3 rows of
     stripes (`S`/`F`) at the neck. Coat tails 2-3 px wide reach row ~42 outside the legs, so the hem is longer than the
     hoodie. Sleeves `C` with a dark cuff `F`, hands `P`, all outlined `O`.
   - **Legs:** trousers `K` with `R` rim on the outer edge, cargo pocket flap `Q` on his left leg (viewer's right in s),
     dark shoes `X` with `O` outline and an `R` rim on the sole. Legs alternate in frames 1 and 3 like the Chibi boy;
     frame 2 bobs 1 px. The coat tails stay still or shift 1 px; the leg difference must stay visible in rows 38-47.
   - **Walk arms:** hanging sleeves swing with `CB_S_SWING` (s/n) and `[0, 2, 0, -2]` (e); hands at rows ≥ 36.
   - **`sit.{s,e,n}` (Decision 9):** standing, smiling. s: his right arm (viewer's left) bent up, fist `P` holding the
     left lapel at chest height (rows ~31-35, x < 16); his left arm (viewer's right) straight down, the cuff ending in
     the trouser pocket at the hip (no `P` visible). e: near arm = lapel arm (hand in front of the chest), far arm hidden
     behind the body. n: back view, the bent right elbow sticks out on the viewer's right; left arm straight. Bbox centred
     within 2 px, ≤ 26 wide.
   - **`sleep` (Decision 8):** `atCell(rows, 15, 32, 16)`, about 24-28 x 12-14: lying on his side, legs to the left, head
     on the right in profile (one closed eye as an `O` arc, blush, small smile), the coat as a blanket-like layer over the
     body; no `E`/`I`.
   - **Outline every pixel:** `O` `#2a3140` on face, hands, coat, hoodie, shoes; `R` `#8b95a7` on the outer edge of hair,
     trousers and shoe soles (dark-panel readability). The coat edge is light, so `O` reads on dark and light.
4. **Bands** (start; record measured values, keep the start values if the art falls inside, otherwise tighten and record):
   `coat_boy: { walk: [36, 40], sit: [36, 42], sleep: [12, 14], walkY1: [47, 47] }`; pin in the literal test.
5. **Run:** `pnpm sprites:pets`, `pnpm sprites:pack --keep-atlas` (never without the flag), set
   `OFFICE_ATLAS_VERSION`, fix `SCENE_PROPS` if `officeScene.test.ts` fails, golden `-u`. Check: `office.json` gains
   exactly the 16 `pet.coat_boy.*` frames; pre-GAME-049 test green; `git status` over `assets/art/export` lists only
   `pet.coat_boy.*`. Grep `129`, `536`, `552` in `scripts/` and `src/lib/sprites/` for missed count literals.
6. **Contact sheet:** copy `.cache/sprites/pets-preview.png` to `work/tickets/GAME-047/contact-pets.png` (9 rows).
7. Style guide, impl-log, all Checks.
8. **Screenshots** (Playwright from the session scratchpad or `/opt/node-tools`, not `package.json`):
   - `screenshots/coat-map.png`: temporary, uncommitted edit of `src/app/dev/roommap-busy/BusyRoomDemo.tsx` (walkers
     ~l.59, own ~l.88, sofa sitters ~l.101) and `busy-fixture.ts` ~l.65 mixing `"pet.chibi_boy"` and `"pet.coat_boy"`;
     `next dev -p 3124`; `deviceScaleFactor: 2` (or a 6x clip). Clip showing both boys at rest beside a seated character
     (Coat boy in the lapel pose), and if the demo allows, one walking and one asleep.
   - `screenshots/coat-preview.png`: pose strip from the **committed** atlas by a scratchpad script (not committed):
     character `avatar` stand frame, Chibi boy stand, Coat boy walk.s.0, walk.e.1, walk.n.0, sit.s, sit.e, sleep, on a
     light and a dark band, 4x nearest-neighbour. Record the script's steps in impl-log so it can be redone.
   - Revert: `git checkout -- src/app/dev/roommap-busy`; `git status --porcelain src/` empty. If the dev server cannot
     run, the PR says why and shows the contact sheet and the pose strip.
9. After REVIEW PASS the orchestrator updates PR #528 (both pets, Decisions list) and gets Ming's answer; after merge it
   notes in GAME-048: "add `coat_boy` ('Coat boy') to lib `PET_IDS`, `wardrobe.test.ts`, `PET_NAMES`; parity remainder
   becomes `[]`".

Rules: R1, only `scripts/`, data, docs, tests change; tests import `@/lib` and the pure `src/ui/portal/pixel-look-preview`
as today; no `src/server`. R2, R3, R6, R7 do not apply. R4: no seed, lib `PET_IDS`, renderer or Chibi boy change; the
dev edit is local and reverted. R5: tests above. Claude-drawn art, no CREDITS row.

## Specialist input used
`consult-frontend-developer.md`:
- Adopted: parallel `CO_*` parts with no `CB_*` edit; `PET_CELLS`/bands/dispatch; `HUMAN_PETS` parameterisation with the
  wave test chibi-only and an own rest-pose test; all forced literals (145, committed-atlas totals, version,
  `SCENE_PROPS`, wardrobe-sheet exclusion, not-flying); fixture from the current branch atlas first; repack order;
  palette proposals (section 3 only); `sit.e` with the lapel arm near; centring and width limits; screenshot method.
- Open question 5 answered: `pets.mjs:942` is `gridRows`' full-frame dispatch; it needs `coat_boy` so `keyRows` reaches
  `fullRows`. No other hard-coded id (`buildFrame`, `tile`, `buildPreview`, `cellOf` are generic).
- Refined: the legs-alternate test (rows 38-47) is kept and the coat tails may reach row ~42, because the alternating
  legs below row 42 still make the rows differ; no coat-aware variant needed. Shoes need new leg units since `legUnit`
  hard-codes white `W` shoes.
- Open questions 1-4 answered as Decisions 2, 3, 8, 10.

## Assumptions
- **Decisions for Ming (defaults, non-blocking; he can change them at the contact-sheet review, D138):**
  1. Lib `PET_IDS` and `seed.ts` stay at 7; only the script `PET_IDS` gets `coat_boy` (GAME-048 adds both boys).
  2. **Shirt stripes:** alternate rows `#9aa2ad` (Light device dark) and `#353b45` (PC), so they read inside the
     `#4a515d` hoodie. Alternative `#c6ccd4`/`#9aa2ad` (lighter shirt).
  3. **Hoodie:** `#4a515d` with shade/zip `#353b45` (PC light / PC; section 3 has no warm grey).
  4. **Coat:** `#ead9c0` with shade `#cdb995` (Table / dark), not the skin colour `#f3e6d0`.
  5. **Eyes:** pupil/lid `#262b33`, iris `#3b7dd4`, lower iris `#6aa3ee`, highlight `#fbf7f0` (Screen colours), not the
     LED blue `#38bdf8`.
  6. **Smile:** closed curved mouth `#a86d36` (Wood), unlike the Chibi boy's open red mouth; blush `#e8b8a0`, skin
     `#f3e6d0`, hair `#262b33` with highlight `#3a4250`.
  7. **Trousers and shoes:** trousers `#262b33`, cargo pocket flap `#3a4250`, shoes `#3a4250`; `#8b95a7` rim on the outer
     trouser edge and shoe soles, `#2a3140` outline elsewhere.
  8. **Sleep face:** side (profile) face, one closed eye, head on the right, coat over him (answers the GAME-047 review
     nit that a front face on a side body reads like a head on a pillow). Alternative: front face like the Chibi boy.
  9. **Rest pose:** one static frame per direction as in the picture: his right hand holds the coat at the chest, his
     left hand in the trouser pocket. There is no `w` key (OQ-252): facing west the renderer mirrors `e`, so he holds the
     coat with his left hand there. A true west pose needs a `w` key and a renderer change (follow-up).
  10. **Contact sheet path:** keep `work/tickets/GAME-047/contact-pets.png` (test-pinned, one sheet for PR #528, now 9
      rows); the GAME-049 folder holds the screenshots. Moving it would leave GAME-047 without its artefact and change
      a passing test for no gain.
  11. **Size, shadow, click box, rest overlap:** same as the Chibi boy (GAME-047 Decisions 3, 4, 5, 10): cells 32 x 48 /
      32 x 16, about 36-40 px tall, standing about 20 px wide, shared `pet.shadow`, click box = frame, OQ-253 rest
      unchanged; renderer refinements stay follow-ups.
- Hotspots: GAME-047 (DONE) on the same branch owns every file this ticket edits; no rebase, but this ticket refreshes
  its contact sheet, atlas, version constant and edits its tests (regex/totals). GAME-048 (BACKLOG) will edit the
  `pets.test.ts` parity test and lib `PET_IDS`. Any other ticket that repacks the atlas before PR #528 merges forces
  Approach 1 and 5 again (binary PNG conflict).
- The `avatar.*` frames stay ≤ 32 px (pack sub-tile cap), so a 36-40 px Coat boy is taller in every case (existing test).
- Size: logic diff small; grid data (~200-250 lines), 16 PNGs, atlas and snapshot exceed 400 lines, as in GAME-047; one
  M ticket.

## Blocking questions
None.

## Split proposal
None. If a visual check needs a renderer change (rest offset, shadow, hit box), the implementer records it as a
follow-up and does not make it, as in GAME-047.
