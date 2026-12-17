Status: READY

# Plan — GAME-047: Draw the Chibi boy pet (re-plan after Ming's size and style change)

## Scope summary
- D223 (`work/decisions.md:229`): "Chibi boy (key `chibi_boy`) joins the VIS-08 bundled pets for every org … never
  recolourable, after the D218 pets. Claude draws original MetroCity-style pixel art in the OQ-251 cell (D138) that keeps
  the picture's readable traits: messy black hair with a cowlick, big brown eyes, blush, white jacket with black sleeves
  and a plain blue round badge (no emblem or text), black trousers, white shoes. The picture is a concept reference only,
  not traced or copied (as D218). Same frame set as OQ-252; walks like a small person; `sit` = standing and waving both
  hands; sleeps after 60 s like the other pets (OQ-254)."
- **D223 amendment (Ming, 2026-12-17, this pet only; the orchestrator records it in `work/decisions.md` and `ticket.md`):**
  - Size: "đây là con người nên đi dạng đứng chứ không có bò, chiều cao sẽ cao hơn character"; answer "Cao hơn
    character". Ticket Scope: "a standing human, taller than the owner's character (character art is a 32 x 32 cell,
    about 32 px tall): about 36-40 px tall in its own larger cell (e.g. 32 x 48, feet at the bottom centre). Its frames,
    rest tile, depth, shadow, click box and picker preview must work with that cell; the 16 x 16 pets are unchanged."
    D134 puts the character at 26-28 px visible in its 32 px cell, so 36-40 px is clearly taller.
  - Style: "tôi muốn vẽ nó theo phong cách chibi giống ảnh tôi gửi": drawn in the chibi style of
    `work/tickets/GAME-047/reference/concept.png`: big head about half the body height, large round eyes with highlights
    and blush, small body with short arms and legs, soft rounded silhouette, the reference's hair, jacket and badge
    traits. Still pixel art, original (not traced), every pixel outlined. This **replaces the MetroCity body proportions
    and the OQ-251 cell for this pet only**.
  - Motion (ticket Scope): "walks upright on two legs like a person, never crawling (legs alternate in the walk
    frames); `sit` = standing and waving both hands (as in the reference); `sleep` = lying down, eyes closed."
- D138: Claude draws the frames as pixel grids in code, Ming reviews every sheet, no AI pixel-art generators.
- OQ-252 (16 frames: walk 4 x s/e/n, sit s/e/n, sleep), OQ-256 (keys `pet.<key>.*`), OQ-253 (rest tile) and OQ-254
  (sleep) are unchanged.
- Attempt 1 (16 x 16 crawling-height art, REWORK for unoutlined hands) is on the branch. This plan **replaces its
  Chibi boy grids, bands, cell and tests**; its id, legend skeleton, registry keys, fixture, prefix-parity test and
  style-guide entry are kept and updated.
- Out of scope (R4): seeding (GAME-048), migrations, any renderer change to how pets move, rest, fly, shadow or hit
  (GAME-040/041/042/046), the upload template (`PET_CELL = 16`, `PET_SHEET_ANCHOR = [8, 16]`, GAME-043).

**Deviation from the ticket text (kept from attempt 1, GAME-044 precedent).** The ticket says "`PET_IDS` gets
`chibi_boy` after `snowman`" and lists `src/lib/sprites/wardrobe.ts`. The lib `PET_IDS`
(`src/lib/sprites/wardrobe.ts:60-68`) drives GAME-048's seed: `src/lib/wardrobe/seed.ts:30` `PET_NAMES:
Record<(typeof PET_IDS)[number], string>` and `SEED_PET_ITEMS` (l.44), compared by `seed.test.ts:40-51`,
`src/server/wardrobe/pets.db.test.ts`, `character-options-edit.db.test.ts` and `scripts/schema-check.mjs` with the 7
seeded pets. Adding it here turns `pnpm test:db` red or pulls seeding in (R4). So **only the script `PET_IDS` in
`scripts/sprites/pets.mjs` has `chibi_boy`**; lib `PET_IDS` and `seed.ts` stay at 7; the parity test is a prefix test;
GAME-048 restores equality (Decision 1).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1a | 1 pet, 16 frames, exported from the grids | `pnpm sprites:pets` then `git status --porcelain assets/art/export` is empty; `pets.test.ts` › "export PNGs: exactly PET_KEYS, each byte-equal to encodePng(buildFrame(key)), anchor per cell" (edited) |
| 1b | Packed by `pnpm sprites:pack` | `pets.test.ts` › "committed atlas: every pet key is an export frame of its cell size and anchor with the export's pixels" (edited); `committed-atlas.test.ts` › "pack --keep-atlas over the committed atlas reproduces office.png and office.json byte for byte" (existing) |
| 1c | Never recolourable | `pets.test.ts` › "every pet pixel is a style guide section 3 colour or the outline/shadow, never an INDEX grey" (existing, loops `PET_KEYS`) |
| 2a | Standing human in its own larger cell, about 36-40 px tall | `pets.test.ts` › "pet cells: chibi_boy walk/sit 32x48, sleep 32x24; every other pet 16x16" (new); "visible height and bottom row per pet; s/n frames centred within 2 px of the cell centre" (edited, reads `PET_BANDS.chibi_boy`: walk 36-40) |
| 2b | Taller than the owner's character | `pets.test.ts` › "chibi_boy is taller than any character frame" (new): every `avatar.*` frame of the committed manifest is at most 32 px high, and every `pet.chibi_boy.walk.*` visible height is ≥ 36; in-map screenshot `screenshots/chibi-map.png` shows it next to a character |
| 2c | Walks upright, legs alternate, never crawls | `pets.test.ts` › "chibi_boy walk: legs alternate …" (rewritten for the 48-row cell, see Tests) and "chibi_boy stands upright: visible height > visible width in every walk and sit frame" (new); contact sheet |
| 2d | Chibi style (Ming 2026-12-17) | `pets.test.ts` › "chibi_boy proportions: the head (rows from the top to the last row with skin `L`) is 45-55% of the visible height in walk.s.0" (new); "eyes have a highlight `I` in s and e views" (new); Ming judges the likeness on the contact sheet (AC 4) |
| 2e | Every sprite pixel outlined (attempt-1 review) | `pets.test.ts` › "chibi_boy: every pixel is outlined" (new): in every `pet.chibi_boy.*` grid, no pixel other than an outline letter (`O`, `R`) has a 4-neighbour that is `.` or outside the grid |
| 2f | Reads on light and dark backgrounds | Reviewer opens `work/tickets/GAME-047/contact-pets.png` (both panels) and flags any frame whose hair, trousers, hands or jacket edge vanishes on either panel |
| 3 | The larger cell works wherever pets are drawn | `pets.test.ts` › "chibi_boy on the map and in previews (committed manifest)" (new, see Tests): `petOps`/`petPoseOps` feet on the tile bottom and centred; `petPainters` sleep "zzz" just above the lying boy; `petTargets` box = the frame rect; `besidePet` box height 48 with both bottoms aligned. Screenshots: `screenshots/chibi-map.png` (follow/rest wave/sleep in the busy room) and `screenshots/chibi-preview.png` (picker stage) |
| 3b | The 16 x 16 pets' output is unchanged | `committed-atlas.test.ts` › "every pre-GAME-047 frame is unchanged" (kept, fixture refreshed); `git diff --stat origin/main -- 'assets/art/export/pet.cat_*' 'assets/art/export/pet.shiba*' 'assets/art/export/pet.corgi*' 'assets/art/export/pet.butterfly*' 'assets/art/export/pet.snake*' 'assets/art/export/pet.snowman*' assets/art/export/pet.shadow.png` is empty; existing band literal tests for the 7 pets |
| 4 | Ming reviews the contact sheet before merge; answer recorded | After REVIEW PASS (see Ming verification). Reviewer checks only `pets.test.ts` › "buildPreview() has light and dark panels; the ticket copy equals it" against `work/tickets/GAME-047/contact-pets.png` |
| 5a | Keys resolve through the renderer fallback (`w` mirrored) | `pets.test.ts` › "candidateKeys resolves every walk/sit pose of every pet …; w uses e flipped, centred" (existing; the centring check `32 - anchor[0] - w === anchor[0]` holds for a 32-wide frame at anchor 0) |
| 5b | Atlas within its size limit | `pets.test.ts` › "atlas is ATLAS_WIDTH wide and fitsCanvas" (existing); impl-log states atlas size before/after in px |
| 5c | Tests pin the key list | `pets.test.ts` › "PET_KEYS is exactly the 129 keys …" (existing); "keys.json: every PET_KEY has the pet entry shape …" (edited for the cell's `tiles`) |
| 6 | The 7 existing pets' exported frames are unchanged | as 3b |
| 7 | Style guide lists the pet, palette, cell and bands | Reviewer reads the `docs/art/style-guide.md` Pets section diff (l.419-453) |
| 8 | UI PR screenshots (CLAUDE.md) | `work/tickets/GAME-047/contact-pets.png`, `screenshots/chibi-map.png`, `screenshots/chibi-preview.png` committed; the PR links them with `?raw=true` blob URLs (orchestrator) |
| 9 | All checks green | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

## Ming verification after merge
- **Before merge (D138, AC 4), a step after REVIEW PASS:** the orchestrator opens the PR with the contact sheet, the
  in-map screenshot and the picker screenshot, and asks Ming to judge the chibi likeness (light and dark panels), the
  height next to a character, and Decisions 3-10 below. His answer goes verbatim and dated under `## Notes / answers
  from Ming` in `ticket.md`. No merge without it (not with `--auto-merge` either). Redraw requests send the ticket back
  to IMPLEMENT (grid edits, `pnpm sprites:pets`, `pnpm sprites:pack --keep-atlas`, new sheet and screenshots).
- After merge: none. No org owns the Chibi boy until GAME-048 seeds it.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/sprites/pets.mjs` | l.1 header: "16 x 16 px cells; the Chibi boy 32 x 48 (sleep 32 x 24), D223 amendment". Legend `chibi_boy` (l.96-112): keep letters, add `I` eye highlight `#fbf7f0` and `M` mouth (Decision 9); comment updated. **Delete attempt 1's grids l.628-744** (`CB_*`, `cbStand`, `chibiRows`) and draw new ones (Approach 3). Add `export const PET_CELLS = { chibi_boy: { walk: [32, 48], sit: [32, 48], sleep: [32, 24] } }` and `export function cellOf(key)` (default `[16, 16]`, also for `pet.shadow`). Add a new helper `atCell(rows, y1, w, h)` next to `at` (l.403); **do not change `at`, `pad`, `bottomAlign`, `SIZE`**, so the other pets stay byte-identical. `buildFrame` (l.870): `create(...cellOf(key))` instead of `SIZE, SIZE` (shadow branch unchanged). `PET_BANDS.chibi_boy` (l.810): new values (Approach 4). Preview (`tile`, `buildPreview`, l.907-964): per-pet tile height `T = max(32, cell h)`, frame at `(16 - w/2, T - h)`, shadow at `(8, T - 16)`; row heights from `T` (rows of the 7 other pets keep their current pixels) | Ticket scope | No |
| `scripts/sprites/pets.test.ts` | Edits under Tests | R5; AC 1-3, 5 | No |
| `assets/art/export/pet.chibi_boy.*.png` | 16 files rewritten by `pnpm sprites:pets` (15 at 32 x 48, sleep 32 x 24) | Pack input | No |
| `src/lib/sprites/keys.json` | The 15 `pet.chibi_boy.walk.*` / `sit.*` entries: `"tiles": [1, 1]` (pack then accepts 32 x 48 as 32 x (32 + HEADROOM), anchor `[0, -16]`, `scripts/sprites/pack.mjs:42-54`); `pet.chibi_boy.sleep` keeps `"tiles": null` (sub-tile 32 x 24, anchor `[0, 8]`). Other fields unchanged | Pack refuses sub-tile canvases over 32 x 32 (`pack.mjs:44`) | No |
| `public/sprites/office.png`, `public/sprites/office.json` | Regenerated only by `pnpm sprites:pack --keep-atlas` | AC 1b | No |
| `src/ui/announcements/officeScene.ts` | l.8 `OFFICE_ATLAS_VERSION` = new `office.json` `meta.version` (its test pins equality; attempt 1 already changed it once) | Forced by existing test | No |
| `scripts/sprites/fixtures/atlas-before-game-047.json` | Re-generate from current `origin/main` only if `origin/main`'s atlas changed since attempt 1 (Approach 1); otherwise unchanged | AC 3b/6 | No |
| `scripts/sprites/committed-atlas.test.ts` | Only if the fixture count changes: totals of "every pre-GAME-047 frame is unchanged" and the GAME-044 test (`488 + 48 + 16`) | AC 6 | No |
| `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` | Regenerate with `pnpm vitest run src/lib/layout-editor/editor.golden.test.ts -u`; only `pet.chibi_boy.*` lines may change | Snapshot lists registry keys | No |
| `docs/art/style-guide.md` | Pets section l.419-453: cell line adds "the Chibi boy (D223 amendment, Ming 2026-12-17): 32 x 48 cell for walk and sit (anchor `[0, -16]`, registry `tiles [1, 1]`), 32 x 24 for sleep (anchor `[0, 8]`), about 36-40 px tall, taller than a character (26-28 px, D134)"; chibi proportions (head about half the height, big round eyes with highlight, short limbs, rounded silhouette); every pixel outlined; palette with `I`/`M`; new bands; wave pose; shared shadow | Ticket scope | No |
| `work/tickets/GAME-047/contact-pets.png` | Replace with the new `.cache/sprites/pets-preview.png` | AC 4 | No |
| `work/tickets/GAME-047/screenshots/chibi-map.png` | Replace (Approach 8); optional `chibi-walk.gif` | CLAUDE.md UI PR rule, AC 2b/3 | No |
| `work/tickets/GAME-047/screenshots/chibi-preview.png` | **New**, picker stage (Approach 8) | CLAUDE.md UI PR rule, AC 3 | No |
| `work/tickets/GAME-047/impl-log.md` | New "Attempt 2" section | Workflow | No |

**Not touched (R4):** `src/lib/sprites/wardrobe.ts`, `wardrobe.test.ts`, `src/lib/wardrobe/seed.ts` and tests,
`db/migrations/**`, `scripts/schema-check.mjs`, `src/lib/sprites/pet.ts`, `pet-follow.ts`, `pet-fly.ts`, `pet-hit.ts`,
`depth.ts`, `src/ui/portal/**`, `src/ui/characters/**`, `scripts/sprites/pack.mjs`, `scripts/sprites/template.mjs`,
`src/lib/sprites/wardrobe-template.ts`, `src/app/dev/**` (local screenshot edits only, reverted/deleted). No High path.

## Data model / migration
None. The seed is GAME-048.

## API contract
None.

## Tests to write
All in `scripts/sprites/pets.test.ts` unless named.

| Test (file › name) | Covers |
|---|---|
| "pet cells: chibi_boy walk/sit 32x48, sleep 32x24; every other pet 16x16" (new): `cellOf(k)` for every `PET_KEYS` entry, and `buildFrame(k)` has that size | AC 2a, 3b |
| "keys.json: every PET_KEY has the pet entry shape …" (l.82, edit): expected `tiles` is `[1, 1]` for `pet.chibi_boy.walk.*`/`sit.*`, `null` otherwise | AC 5c |
| "grids are cell rows x cell chars, only . and letters of that pet's legend" (l.99, edit: use `cellOf`) | AC 2a |
| "visible height and bottom row per pet; s/n frames centred within 2 px of the cell centre" (l.154, edit): bottom row `h - 1` of the cell; centring `abs(x0 + x1 + 1 - w) <= 2` | AC 2a |
| "chibi_boy is taller than any character frame" (new, see AC 2b) | AC 2b |
| "chibi_boy stands upright: visible height > visible width in every walk and sit frame" (new) | AC 2c |
| "chibi_boy walk: legs alternate; frames 1 and 3 differ from frame 0 and from each other in the bottom 10 rows; y1 is 47" (l.200, rewrite) | AC 2c |
| "chibi_boy sit waves both hands: hand pixels above the jacket" (l.211, keep logic; halves split at col 16 instead of 8) | D223 rest pose |
| "chibi_boy: every pixel is outlined" (new, AC 2e) | attempt-1 review Issue 1 |
| "chibi_boy proportions: head is 45-55% of the visible height in walk.s.0" (new); "eyes have a highlight `I` in walk.s.0 and walk.e.0; no `I` in walk.n.*" (new) | AC 2d |
| "chibi_boy sleep: eyes closed (no E or I), y1 is 23, wider than tall" (l.234, edit) | ticket motion |
| "PET_BANDS.chibi_boy literal" (new) | pins Approach 4 values |
| "export PNGs: … anchor per cell" (l.256, edit): `exportAnchor(REGISTRY[k], ...cellOf(k))` equals `[8, 16]` for 16 x 16, `[0, -16]` for 32 x 48, `[0, 8]` for 32 x 24 | AC 1a |
| "committed atlas: every pet key is an export frame of its cell size and anchor …" (l.271, edit: crop with the cell size) | AC 1b |
| "chibi_boy on the map and in previews (committed manifest)" (new, reads `public/sprites/office.json`, imports `petOps`, `petPoseOps` from `@/lib/sprites/pet`, `petPainters` from `@/lib/sprites/depth`, `petTargets` from `@/lib/sprites/pet-hit`, `petOps as previewPetOps`, `besidePet` from `@/ui/portal/pixel-look-preview`): (a) `petOps` sit and `petPoseOps` walk at tile (3, 4): frame op bottom `y + h === 5 * TILE`, horizontal centre `x + w/2 === 3 * TILE + 16`; (b) `petPainters(..., sleeping = true, [], 0)`: the zzz ops' lowest pixel is above the sleep frame's first opaque row and within 12 px of it; (c) `petTargets` of a resting chibi painter equals the sit frame rect; (d) `besidePet({ width: 32, height: 32, ops: [] }, previewPetOps(manifest, "pet.chibi_boy", { anim: "sit", dir: "s" }))` has height 48 | AC 3 |
| "the 8 pets differ in every frame" (l.241): unchanged (different sizes are not `same`) | — |

Existing tests that loop `PET_KEYS`/`PET_IDS` (palette, `candidateKeys`, `fitsCanvas`, walk 1/3 differ, band literals of
the 7 pets) stay unchanged. Domain focus (names, dates, nulls, pagination) does not apply.

## Approach
1. **Fixture check.** `git fetch origin`; decode `origin/main`'s `public/sprites/office.json` and compare its frame set
   with `scripts/sprites/fixtures/atlas-before-game-047.json` (scratchpad script, as attempt 1). If identical keep it;
   otherwise regenerate it from `origin/main` (same method) and update the `committed-atlas.test.ts` totals. Record the
   count in impl-log.
2. **Cell plumbing first** (no art yet): `PET_CELLS`, `cellOf`, `atCell`, `buildFrame` size, preview tile height,
   `keys.json` `tiles`, edited cell/anchor tests. Run `pnpm sprites:pets` with a placeholder chibi grid and confirm
   `git diff --stat` over the 7 pets' exports is empty and the "pre-GAME-047 frames" test passes before drawing.
3. **Grids** (original art from the reference's traits; look, do not trace). Build from parts in `pets.mjs`, like the
   GAME-044 pets, using `atCell(rows, 47, 32, 48)` and `back(rows, map)` for the n view:
   - Budget for about 38 px: head and hair 19-20 rows (messy fringe, cowlick 2-3 px on top, hair wider than the face,
     about 24-26 px wide), body 9-10 rows (white jacket, black sleeves `K`, round 3 x 3 blue badge `U` on the left chest,
     front zip line `S`), legs 6-7 rows (black trousers), shoes 2 rows (white `W`). Short arms ending in `P` hands at
     hip height in walk.
   - Face (s): two large round eyes about 4 x 5 px each, `E` dark with `Y` brown lower half and a 1-2 px `I` highlight,
     `T` blush under each eye, small open mouth `M` (2 x 1 or 2 x 2), skin `L`. e view: one eye, profile, hair at the
     back; n view: all hair, no face.
   - `walk.{s,e,n}.{0..3}` (Decision 6): 0 standing, 1 left leg forward / right arm forward, 2 passing pose with a 1 px
     body bob, 3 right leg forward / left arm forward; in `e` front and back leg swap; feet always on row 47.
   - `sit.{s,e,n}` (Decision 7): standing, both short arms raised beside the head, open hands `P` (3-4 px, a thumb
     pixel) at eye height, as in the reference; `e`: near hand in front of the face, far hand above the shoulder; `n`:
     back view, both hands up. Hands stay inside cols 0-31 with their outline.
   - `sleep` in the 32 x 24 cell (`atCell(rows, 23, 32, 24)`): lying on his side facing `e`, head on the right, closed
     eyes as an `O` lash arc (no `E`/`I`), knees tucked, about 28-30 wide x 14-18 tall.
   - **Outline every pixel** (Decision 8): any non-outline pixel next to `.` or the grid edge gets an outline neighbour:
     `O` `#2a3140` on face, hands, jacket and shoes; `R` `#8b95a7` on the outer edge of hair and trousers (dark-panel
     readability, `cat_black` precedent). Use `I`/`M` letters so the tests can find eyes and mouth.
4. **Bands** (start values, tightened to real min/max ±1 after drawing, recorded in impl-log and pinned by the literal
   test): `chibi_boy: { walk: [36, 40], sit: [36, 42], sleep: [14, 18], walkY1: [47, 47] }`.
5. **Run** `pnpm sprites:pets`, `pnpm sprites:pack --keep-atlas` (never without `--keep-atlas`), update
   `OFFICE_ATLAS_VERSION`, golden snapshot `-u`, copy `.cache/sprites/pets-preview.png` to
   `work/tickets/GAME-047/contact-pets.png`. Check `office.json` changes only `pet.chibi_boy.*` frames (plus atlas
   height/version) and the AC 6 `git diff --stat` is empty. Expected atlas growth: at most one 48 px shelf.
6. Tests, style guide, impl-log; run all Checks.
7. **Visual checks** in the busy room (Approach 8): beside a chair (side tile and overlap case), behind the owner
   (GAME-041.1 standing owner), at a desk (occluder mask), walking, sleeping, map top row (negative `y`). **If any of
   these needs a renderer change, do not make it:** record it in impl-log as a follow-up and tell the orchestrator
   (it would be a split, see Split proposal).
8. **Screenshots** (nothing committed but PNG/GIF; Playwright installed in the session scratchpad, not in
   `package.json`; `pnpm dev`, `deviceScaleFactor: 2`):
   - `screenshots/chibi-map.png`: local, uncommitted edit of `src/app/dev/roommap-busy/BusyRoomDemo.tsx` (l.59 walkers,
     l.88 own, l.101 sofa sitters) and `busy-fixture.ts` l.65, pets set to `"pet.chibi_boy"` (lib `PET_IDS` has no
     chibi, Decision 1); clip showing the boy beside a seated character (wave), walking next to one, and asleep. Optional
     `chibi-walk.gif`.
   - `screenshots/chibi-preview.png`: a local, uncommitted scratch page `src/app/dev/look-preview/page.tsx` (client
     component) rendering `LookStage` (`src/ui/portal/LookStage.tsx`) with `useAtlas()`, a default `CharacterLook` and
     `pet={{ key: "pet.chibi_boy", name: "Chibi boy" }}` for poses stand s, sit s and type (sleep); the Characters page
     uses the same `petOps`/`besidePet`, so the PR notes one shot covers both.
   - Revert: `git checkout -- src/app/dev/roommap-busy`, delete `src/app/dev/look-preview`, confirm
     `git status --porcelain src/` is empty. If the dev server cannot run, the PR says why and shows the contact sheet.
9. After REVIEW PASS the orchestrator opens the PR (three images, Decisions list) and gets Ming's answer. After merge it
   appends to GAME-048: "add `chibi_boy` to lib `PET_IDS`, `wardrobe.test.ts`, `PET_NAMES` 'Chibi boy', restore the
   lib-equals-script parity test in `pets.test.ts`".

Rules: R1, only `scripts/`, data, docs and tests change (the scripts test imports `@/lib` and `@/ui` pure modules, as it
already imports `@/lib`); no `src/server` import. R2, R6, R7, R3 do not apply. R4: no seed, migration, lib `PET_IDS` or
renderer change; dev edits are local and reverted. R5: tests above. Claude-drawn art, no CREDITS row.

## Specialist input used
`consult-frontend-developer.md`:
- Adopted the lib `PET_IDS`/seed conflict resolution (GAME-044 option b), the fixture approach, golden `-u`, own
  full-frame branch, contact-sheet path, not-flying assertion (already in `pet.test.ts`). Its 14 px budget and bands are
  superseded by Ming's size change.
`consult-frontend-developer-2.md`:
- Adopted: per-pet cell in `pets.mjs` with the default 16 x 16 untouched; full redraw; no renderer change unless visual
  checks demand it; upload template stays 16 x 16; tests for cells, atlas version.
- Refined: no pack change needed. The registry's `tiles: [1, 1]` makes `exportAnchor` accept 32 x 48 with anchor
  `[0, -16]` (headroom rule, `pack.mjs:50-53`); the manifest `tiles` is `[1, 1]` either way (`sprite-manifest.ts:143`).
- Added: a smaller 32 x 24 sleep cell, because `zzzOps` is placed from the frame box top (`depth.ts:117`,
  `pet.ts:233`); a 48 px sleep box would float the "zzz" far above a lying boy.
- Open questions answered as Decisions 4 (rest position), 5 (shadow), 6 (frames), 7 (wave).
- Picker stage: `PreviewCanvas` sizes from the box (`besidePet`, `pixel-look-preview.ts:234-244`), no fixed height;
  verified by test (d) and the screenshot.

## Assumptions
- **Decisions for Ming (defaults, non-blocking; he can change them at the contact-sheet review, D138):**
  1. Lib `PET_IDS` and `seed.ts` stay at 7 until GAME-048; only the script `PET_IDS` has `chibi_boy` (deviation from
     the ticket text, GAME-044 precedent).
  2. D223 amendment as quoted in Scope summary: standing human, about 36-40 px, chibi proportions of the reference,
     every pixel outlined; MetroCity proportions and OQ-251 do not apply to this pet.
  3. Cells: walk and sit 32 x 48 (feet at the tile's bottom centre, 16 px above the tile), sleep 32 x 24. No pack or
     renderer change.
  4. **Rest position:** OQ-253 unchanged: a free tile beside the chair (no overlap, the boy stands on the next tile);
     when none is free he overlaps the chair tile by 8 px (`OVERLAP_DX`), and the owner is drawn in front on a tie
     (`depth.ts:195`), so part of the boy is hidden behind the owner. Alternative (follow-up, renderer change): a tall
     pet never overlaps and waits farther away.
  5. **Shadow:** the shared `pet.shadow` (10 x 3 px) under his feet. Alternative (follow-up, renderer change): an own
     wider shadow `pet.chibi_boy.shadow`.
  6. **Frames:** OQ-252 as is: 4 walk frames per direction (stand, step, passing, other step), 1 sit, 1 sleep.
  7. **Wave pose kept:** `sit` = both hands raised, one static frame per direction ("Vẫy hai tay"); an animated wave
     is a follow-up (renderer change).
  8. Outline: dark `#2a3140` on face, hands, jacket, shoes; light rim `#8b95a7` on hair and trousers.
  9. Colours from style guide §3 only (attempt 1's legend), plus eye highlight `I` `#fbf7f0` and mouth `M` (a §3 red/pink,
     e.g. `#e86a5a`; implementer records the choice). No new palette rows.
  10. Click box = the whole drawn frame (32 x 48 incl. transparent margin, `pet-hit.ts:32-38`); he may be easier to hit
      than a small pet. Tightening it is a follow-up.
- The badge stays a plain blue disc (no emblem, no text, D223) even though the reference has a logo.
- Hotspots: SIM-225 (DONE) edits My Portal Profile UI and may touch `src/ui/portal/**`, which this plan only reads; a
  rebase may move `LookStage` lines used by the scratch page. SIM-229.1 (PLANNING) works on map characters; no shared
  files. Any ticket repacking the atlas before merge forces Approach 1 and 5 again (binary PNG conflict).
- Characters are drawn from `avatar.*` frames that the pack caps at 32 x 32 (sub-tile, `pack.mjs:44`), visible 26-28 px
  (D134), so the 36-40 px boy is taller in every case.
- Maps already draw ops with negative `y` (headroom furniture such as the kiosk); the map-top check in Approach 7
  confirms the boy's head is not clipped.
- Size: the logic diff is small (cell lookup, helper, preview layout, tests); the grid data, 16 PNGs, atlas and
  snapshot make the diff exceed 400 lines. With no renderer change this stays one M-L ticket.

## Blocking questions
None.

## Split proposal
None now. If the visual checks (Approach 7) show that the larger cell needs a renderer change (rest offset, shadow, hit
box, clipping), the implementer stops at that point and the orchestrator splits: GAME-047 (art, cell, pack, tests,
screenshots as is) and a follow-up GAME-047.1 for the renderer change, so this ticket does not grow past M-L.
