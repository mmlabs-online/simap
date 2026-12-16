Status: READY

# Plan — GAME-038: Draw the 4 starter pets

## Scope summary
- Spec VIS-08 *Art* (`docs/spec-v1.md:2554-2558`): "Claude draws every pet in MetroCity style (pixel grids in code, as
  VIS-03); Ming reviews every sheet before it ships (D138); no AI pixel-art generators. Frame set: `walk` 4 directions
  (`w` mirrored from `e` unless overridden, VIS-01), `sit` and `sleep` (OQ-252); cell size and scale: OQ-251. Packed by
  `pnpm sprites:pack` (atlas + manifest); keys follow the VIS-01 pattern (`pet.<key>.walk.e.0`, `pet.<key>.sit.s`,
  `pet.<key>.sleep`). The pet layer has its own shadow. Credits are unchanged (Claude-drawn art needs no new entry)."
- VIS-08 *A pet is one wardrobe item* (`docs/spec-v1.md:2533`): "A pet is never recolourable: no index colours, no
  member colour".
- OQ-251 (`docs/spec-v1.md:4456`), default: "pets are drawn in a 16 × 16 px cell at 1× map scale (the character cell is
  32 × 32), about 10–14 px tall, feet at the bottom centre of their tile".
- OQ-252 (`docs/spec-v1.md:4460`), default: "`walk` with 4 frames per direction for `s`, `e`, `n` (`w` mirrored; frame 0
  doubles as standing), `sit` with 1 frame for `s`, `e`, `n`, and `sleep` with 1 frame (side view, mirrored by facing)
  … so 12 + 3 + 1 = 16 frames per pet."
- OQ-256 (`docs/spec-v1.md:4478`), default: "'Orange cat' (`pet.cat_orange`), 'Black cat' (`pet.cat_black`), 'Shiba'
  (`pet.shiba`), 'Corgi' (`pet.corgi`), in that order".
- D138 (`work/decisions.md:145`): "Claude draws the missing frames … with pixel grids in code … and Ming reviews every
  sheet. AI pixel-art generators are not used". D208 (`work/decisions.md:215`): pets are fixed wardrobe items in slot
  `pet`, Claude draws them.
- Ticket scope: `scripts/sprites/pets.mjs` with pixel grids per pet (like `cookie.mjs`), `pnpm sprites:pets`, export to
  `assets/art/export/pet.*.png`, contact sheet in `.cache/`; keys `pet.<key>.walk.{s,e,n}.{0..3}`,
  `pet.<key>.sit.{s,e,n}`, `pet.<key>.sleep`, plus `pet.shadow`; `keys.json` registry; `itemKeys` for slot `pet`;
  style-guide pet section; CLAUDE.md Commands and loop.config Checks list the new script.

The OQ-251/252/256 defaults are not answered in `work/decisions.md`; this plan uses them (see Assumptions).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1a | 4 pets × 16 frames (+ `pet.shadow`) exist as export PNGs generated from the grids | `pnpm sprites:pets` then `git status --porcelain assets/art/export` is empty (byte-identical regeneration); `pets.test.ts` › "export PNGs: exactly PET_KEYS, each byte-equal to encodePng(buildFrame(key)), anchor [8, 16]" |
| 1b | Packed by `pnpm sprites:pack` | `pets.test.ts` › "committed atlas: every pet key is an export frame 16x16 at anchor [8, 16] with the export's pixels"; `committed-atlas.test.ts` › "pack --keep-atlas over the committed atlas reproduces office.png and office.json byte for byte" (existing, must stay green) and › "every pre-GAME-038 frame is unchanged" (new) |
| 1c | Never recolourable (no index colours) | `pets.test.ts` › "every pet pixel is a style guide section 3 colour or the outline/shadow, never an INDEX grey" |
| 1d | Frame quality rules (cell, height, feet, walk cycle, pets distinct) | `pets.test.ts` › "grids are 16x16 with legend letters only", "visible height and feet on the bottom row", "walk frames 1 and 3 differ from frame 0", "the 4 pets differ in every frame" |
| 2 | Ming reviews the contact sheet before merge (D138); answer recorded in the ticket | Under `## Ming verification` (before merge): reviewer only checks that `work/tickets/GAME-038/contact-pets.png` exists and equals a fresh `buildPreview()` (`pets.test.ts` › "contact sheet copy in the ticket folder equals buildPreview()") |
| 3a | Keys resolve through the renderer fallback (incl. `w` mirroring) | `pets.test.ts` › "candidateKeys resolves every walk/sit pose of every pet in the committed manifest; w uses e flipped, centred" |
| 3b | Atlas size stays within limits | `pets.test.ts` › "atlas is ATLAS_WIDTH wide and fitsCanvas" (limit = `MAX_CANVAS_SIDE` 8192 / `MAX_CANVAS_AREA` 16 777 216, `src/lib/sprites/zoom.ts:5-10`; width = `ATLAS_WIDTH` 1024, `scripts/sprites/pack.mjs:18`); impl-log records atlas height before and after |
| 3c | Tests pin the key list | `pets.test.ts` › "PET_KEYS is exactly the 65 keys in OQ-256 order, no `.w` key"; `registry.test.ts` › optional-keys test extended with `PET_KEYS`; `src/lib/sprites/wardrobe.test.ts` › "itemKeys for slot pet" |
| 4 | `itemKeys` for slot `pet` | `src/lib/sprites/wardrobe.test.ts` › "itemKeys for slot pet: 16 keys, prefix pet.<id>; other slots unchanged" |
| 5 | Pet keys never reach the layout palette, map-item library, device families or map-item art | `src/lib/sprites/registry.test.ts` › "pet keys are not in paletteEntries, LIBRARY_ITEMS, DEVICE_SPRITE_FAMILIES, spriteAllowedFor" |
| 6 | Docs: style-guide pet section; CLAUDE.md Commands; loop.config | Reviewer reads the diff of `docs/art/style-guide.md`, `CLAUDE.md`, `.claude/loop.config.md`, `package.json` |
| 7 | All checks green | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

## Ming verification after merge
- **Before merge (D138, AC 2):** Ming views `work/tickets/GAME-038/contact-pets.png` (in the PR) and answers; the
  orchestrator records his answer verbatim with the date under `## Notes / answers from Ming` in `ticket.md`. The PR is
  not merged without that line. Rework requests go back to IMPLEMENT (grid edits only).
- After merge: none (pets are not drawn anywhere until GAME-039/040/041).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/sprites/pets.mjs` | **New.** `PET_IDS`, `PET_KEYS`, `PET_LEGENDS` (one legend per pet), grids per pet/frame, `SHADOW_ROWS`, `buildFrame(key)`, `buildPreview()`, `main()` (writes 65 exports + `.cache/sprites/pets-preview.png`) | Ticket scope; cookie.mjs pattern (`scripts/sprites/cookie.mjs:1-135`) | No |
| `scripts/sprites/pets.test.ts` | **New.** Tests listed below | R5, AC 1, 3 | No |
| `assets/art/export/pet.<id>.{walk.{s,e,n}.{0..3},sit.{s,e,n},sleep}.png`, `assets/art/export/pet.shadow.png` | **New**, 65 files, generated by `pnpm sprites:pets` only | Export source for the pack (`pack.mjs:72-88`) | No |
| `src/lib/sprites/keys.json` | Add 65 entries `{ "group": "pet", "dir": null, "layer": "avatar", "tiles": null, "blocks": false, "shadow": false, "optional": true }` (append at the end, alphabetical by key within the block) | Pack rejects export PNGs with an unknown key (`pack.mjs:76-78`) | No |
| `src/lib/sprites/wardrobe.ts` | Add `export const PET_IDS = ["cat_orange","cat_black","shiba","corgi"] as const`; `export type ItemSlot = WardrobeSlot \| "pet"`; `itemKeyPrefix`/`itemKeys` take `{ id: string; slot: ItemSlot }`; pet branch: prefix `pet.<id>`, keys `walk.{s,e,n}.{0..3}`, `sit.{s,e,n}`, `sleep` (lines 58-80). `WardrobeSlot` (line 5) and `BUNDLED_ITEMS` are **not** changed. No runtime imports (file is loaded by plain Node, line 98-99). | Ticket "itemKeys for slot pet"; keeps GAME-037's slot widening and the R2 two-release rule out of this ticket | No |
| `src/lib/sprites/wardrobe.test.ts` | Add the `itemKeys` pet test | R5 | No |
| `scripts/sprites/placeholders.mjs` | `SUB` (lines 28-53): add `pet: [16, 16, 16]`; `DRAW` (line 182+): add `pet` drawer (simple section-3 blob, a shadow ellipse for `pet.shadow`, no index greys); `drawPlaceholder` anchor (line 624): pets use the export anchor `[8, 16]`, not `[0, 0]` | `pack.test.ts:166-184` packs the whole registry with placeholders; without a drawer `drawPlaceholder` throws (`placeholders.mjs:626-627`) | No |
| `scripts/sprites/placeholders.test.ts` | Add pet placeholder cases (16x16, anchor `[8, 16]`, palette-only) | R5 | No |
| `scripts/sprites/registry.test.ts` | Optional-keys test (lines 128-156): `want.push(...PET_KEYS)` (import from `./pets.mjs`), title mentions GAME-038 | Test pins the exact optional key set | No |
| `src/lib/sprites/registry.test.ts` | Add "pet keys are not placeable in the editor" test (palette, library, device families, map-item art) | AC 5 | No |
| `scripts/sprites/fixtures/atlas-before-game-038.json` | **New.** `frameDigest` fixture of every frame of the committed atlas **before** any change (expected 423 frames; record the real count) | Same pattern as SIM-090.3 (`work/tickets/SIM-090.3/impl-log.md:6`) | No |
| `scripts/sprites/committed-atlas.test.ts` | Import `PET_KEYS`; add `PET_KEYS.length` to the frame totals and `PET_KEYS` to the "new key" allowlists in the pre-GAME-016 / SIM-135 / SIM-178 / SIM-090.2 / SIM-090.3 tests (lines 259-268, 292-311, 335-346, 370-375, 399-402); add "every pre-GAME-038 frame is unchanged" (same shape as lines 380-403) | Those tests pin the total frame count | No |
| `public/sprites/office.png`, `public/sprites/office.json` | Regenerated by `pnpm sprites:pack --keep-atlas` only | AC 1b | No |
| `package.json` | Add `"sprites:pets": "node scripts/sprites/pets.mjs"` next to `sprites:cookie` (line 23) | Ticket scope | No |
| `CLAUDE.md` | Commands line 25: add `sprites:pets` (writes `assets/art/export/pet.*.png`, preview in `.cache/`; then `pnpm sprites:pack --keep-atlas`) | Ticket scope; CLAUDE.md "Keep loop.config Checks in sync" | No |
| `.claude/loop.config.md` | Under `## Checks`, one line below the table: "Art generators are not Checks: `pnpm sprites:pets` output is pinned by `pnpm test` (`scripts/sprites/pets.test.ts`)." No new table row. | Ticket scope ("loop.config Checks list the new script"); see Assumptions | No |
| `docs/art/style-guide.md` | New `### Pets (GAME-038)` after `### Cookie icon (SIM-189)` (line 394+): cell 16x16, anchor `[8, 16]`, frame set and keys, `w` mirrored by the renderer, palette (section 3 only, outline `#2a3140`, no index greys, never recoloured), shadow, generator + review flow, pack with `--keep-atlas` only. Section 8 (line 187-192): one sentence that `pet.*` exports are generated by `pnpm sprites:pets`, never hand-edited | Ticket scope | No |
| `work/tickets/GAME-038/contact-pets.png` | Copy of `.cache/sprites/pets-preview.png` for Ming's review in the PR | AC 2 (`.cache/` is git-ignored, `.gitignore:20`); precedent `work/tickets/SIM-090.3/contact-sim-090-3.png` | No |
| `work/tickets/GAME-038/impl-log.md` | Implementer log (fixture command, atlas height before/after, colour choices) | Workflow | No |

No High path is touched (checked against `.claude/loop.config.md:55-61`).

## Data model / migration
None. (Seeding pet items and widening the slot list is GAME-037.)

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `scripts/sprites/pets.test.ts` › PET_KEYS is exactly the 65 keys: per id in order cat_orange, cat_black, shiba, corgi: walk.{s,e,n}.{0..3}, sit.{s,e,n}, sleep; then pet.shadow; no key ends in `.w` | AC 3c, OQ-252/256 |
| `pets.test.ts` › PET_KEYS equals `PET_IDS.flatMap(id => itemKeys({ id, slot: "pet" }))` + `pet.shadow`; `Object.keys(PETS)` equals `PET_IDS` (wardrobe.ts) | one list, no drift between pets.mjs and lib |
| `pets.test.ts` › keys.json: every PET_KEY has exactly the pet entry shape; no other registry key starts with `pet.` | registry |
| `pets.test.ts` › grids are 16 rows × 16 chars, only `.` and letters of that pet's legend | drawing data |
| `pets.test.ts` › every pet pixel is a style guide section 3 colour (parsed from `docs/art/style-guide.md` as in `placeholders.test.ts:7-12`) or the outline `#2a3140` / shadow `#202a3a`, and never `INDEX` (`scripts/sprites/palette.mjs:9`) | AC 1c |
| `pets.test.ts` › visible height and feet: walk frames 10–14 px tall, sit 8–14, sleep 5–12; every non-shadow frame has an opaque pixel on row 15; s/n frames horizontally centred within ±2 px | OQ-251 |
| `pets.test.ts` › walk frames 1 and 3 differ from frame 0 in every direction (frame 0 = standing) | OQ-252 |
| `pets.test.ts` › the 4 pets differ in every frame (pairwise not pixel-equal) | readable set |
| `pets.test.ts` › export PNGs: the set of `assets/art/export/pet.*.png` equals PET_KEYS; each is byte-equal to `encodePng(buildFrame(key))`; `exportAnchor(REGISTRY[key], 16, 16)` is `[8, 16]` | AC 1a |
| `pets.test.ts` › committed atlas: every PET_KEY is in `office.json` with source `export`, w = h = 16, anchor `[8, 16]`, and the atlas crop equals `buildFrame(key)` pixels | AC 1b |
| `pets.test.ts` › candidateKeys (`src/lib/sprites/character.ts:122`) with `(pose, id, null, "pet.<id>")` for walk {s,e,n,w}×{0..3} and sit {s,e,n,w}: the first candidate in the committed manifest is `pet.<id>.<anim>.<dir or e>…` with `flip === (dir === "w")`; mirrored x `32 - anchor[0] - w` equals `anchor[0]` (stays centred); `pet.<id>.sleep` exists | AC 3a |
| `pets.test.ts` › atlas is `ATLAS_WIDTH` wide and `fitsCanvas(w, h)` (`src/lib/sprites/zoom.ts:10`) | AC 3b |
| `pets.test.ts` › `buildPreview()` is non-empty, has light and dark panels; `work/tickets/GAME-038/contact-pets.png` equals `encodePng(buildPreview())` | AC 2 support |
| `src/lib/sprites/wardrobe.test.ts` › itemKeys for slot pet: `itemKeyPrefix({ id: "shiba", slot: "pet" })` is `pet.shiba`; `itemKeys` returns the 16 keys in order; outfit/headwear/face results unchanged | AC 4 |
| `src/lib/sprites/registry.test.ts` › pet keys are not in `paletteEntries`, `LIBRARY_ITEMS`, `DEVICE_SPRITE_FAMILIES`, and `spriteAllowedFor({ kind: "fixture" }, k)` is false | AC 5 |
| `scripts/sprites/placeholders.test.ts` › pet placeholder: `pet.cat_orange.walk.s.0` and `pet.shadow` draw a 16x16 canvas at anchor `[8, 16]`, palette-only, non-empty | pack fallback without art |
| `scripts/sprites/registry.test.ts` › optional keys … (extended with PET_KEYS) | AC 3c |
| `scripts/sprites/committed-atlas.test.ts` › every pre-GAME-038 frame is unchanged (+ totals in the older tests) | no regression to existing frames |

Domain focus (`loop.config.md:95-98`): no names, dates, null fields or pagination are involved; not applicable.

## Approach
1. **Fixture first.** Before touching any art: one-off scratchpad script (not committed) runs `frameDigest`
   (`pack.mjs:23`) over every frame of the committed `public/sprites/office.{png,json}` and writes
   `scripts/sprites/fixtures/atlas-before-game-038.json` (same fields as `atlas-before-sim-090-3.json`). Record the
   command, the frame count and the atlas height in impl-log.
2. **Lib.** `wardrobe.ts`: `PET_IDS`, `ItemSlot`, pet branch in `itemKeyPrefix`/`itemKeys` (keep the file free of runtime
   imports). Tests in `wardrobe.test.ts`.
3. **Generator `scripts/sprites/pets.mjs`** (Node built-ins + `raster.mjs`/`png.mjs`/`font.mjs` only, like cookie.mjs):
   - `PET_IDS` literal in the same order as wardrobe.ts (the test checks equality); `PET_KEYS` built from it.
   - Role letters shared by all pets (e.g. `O` outline `#2a3140`, `B` body, `S` shade, `L` light/belly, `E` eye,
     `N` nose, `T` tail tip), one `PET_LEGENDS[id]` per pet mapping letters to **section 3 colours only**. Suggested
     (implementer may adjust within section 3, record choices in impl-log): Orange cat `#c98a4b`/`#a86d36`/`#f3e6d0`;
     Black cat `#4a515d`/`#353b45`/`#262b33` with `#f2c14e` eyes; Shiba `#d29a62`/`#b98450`/`#fbf7f0`; Corgi
     `#c98a4b`/`#a86d36`/`#fbf7f0`; nose `#e8b8a0`.
   - Keep data compact and cheap to rework: the two cats may share geometry (palette swap; distinguished by colour,
     plus a small marking difference if needed to pass the "differ" test — colour alone already makes them differ);
     the dogs have their own shapes (Shiba: upright ears, curled tail; Corgi: long low body, big ears, short legs). A
     walk frame may be built as a per-direction upper-body grid plus per-frame leg rows, provided `buildFrame(key)`
     returns a plain 16x16 image and the grid test covers the composed result.
   - `sleep` is the side view facing `e` (OQ-252: the renderer mirrors it by facing).
   - `pet.shadow`: a soft ellipse about 10x3 px on rows 13-15 of the 16x16 cell, `#202a3a` at the same alpha as the
     committed `avatar.shadow` frame (read it from `office.png` once; write the value into impl-log and the style guide).
     Pet frames themselves contain no shadow (style guide section 8 "no shadow baked in").
   - `buildPreview()`: per pet one row, frames at 2x drawn inside a 32x32 tile box at anchor `[8, 16]` over
     `pet.shadow`: walk s/e/n/w(=e flipped) 0..3, sit s/e/n/w, sleep e/w; plus one row at 1x; on light `#eef1f5` and
     dark `#202a3a` panels, labels via `drawText` (cookie.mjs:89-120 pattern).
   - `main()` guarded as in `cookie.mjs:135`: writes the 65 export PNGs and `.cache/sprites/pets-preview.png`.
4. **Registry.** Add the 65 keys to `keys.json` (shape in the Files table). Group `pet` keeps them out of every editor
   list (FIXTURE_GROUPS, library ALLOWED_GROUPS); layer `avatar` satisfies the optional-key rule
   (`scripts/sprites/registry.test.ts:152-155`).
5. **Placeholders.** `SUB.pet`, `DRAW.pet`, pet anchor `[8, 16]` in `drawPlaceholder`, so `pack.test.ts:166-184`
   (whole registry, placeholders only) keeps passing.
6. **Run** `pnpm sprites:pets`, then `pnpm sprites:pack --keep-atlas` (never without `--keep-atlas`, style guide
   line 346); commit the regenerated `office.png`/`office.json`. Copy `.cache/sprites/pets-preview.png` to
   `work/tickets/GAME-038/contact-pets.png`.
7. **Tests.** Write `pets.test.ts`; update `registry.test.ts` (both), `placeholders.test.ts`, `committed-atlas.test.ts`
   (totals, allowlists, new pre-GAME-038 test).
8. **Docs.** Style guide pet section and section 8 sentence; `package.json` script; CLAUDE.md Commands; loop.config
   note.
9. Run all Checks. The orchestrator then shows the contact sheet to Ming (D138) and records his answer before merge.

CLAUDE.md rules: R1 — only `src/lib` (pure) and `scripts/` change; no import from `src/server`; `check:layers` stays
green. R2/R6/R7 — no schema, query or route change. R3 — no env or secret. R4 — no renderer, picker or seeding work
(GAME-039/040/041/037). R5 — tests listed above. D36 — no UI copy is added. Art is Claude-drawn: no CREDITS row
(spec line 2558).

## Specialist input used
`consult-frontend-developer.md`:
- Adopted: recommendations 1 (pets.mjs structure), 2 (script, CLAUDE.md, style guide), 3 (keys.json entries,
  `optional: true`), 4 (test list; extended), 6 (renderer fallback test via `candidateKeys`, no renderer change),
  7 (`--keep-atlas`, contact sheet in the PR, Ming's answer before merge).
- Adopted with a choice: recommendation 5 — pet branch inside `itemKeys` with a locally widened `ItemSlot`, leaving
  `WardrobeSlot` untouched (the ticket says "`itemKeys` for slot `pet`"; GAME-037 owns the slot widening).
- Adopted: `pet.shadow` is not part of `itemKeys` (shared, not per item); `pet.shadow` has `shadow: false` like
  `avatar.shadow`.
- Resolved open question "atlas height cap": `pack.mjs` has none; the limit used is the canvas limit in
  `src/lib/sprites/zoom.ts:5-10` plus the fixed `ATLAS_WIDTH`.
- Added beyond the consult (found while planning): a placeholder drawer for pets (`pack.test.ts` packs the whole
  registry without art and `drawPlaceholder` throws on an unknown base), the committed-atlas total updates, and a
  "pet keys are not placeable in the editor" guard; group `pet` instead of `avatar` so the human placeholder drawer is
  not used for pets.

## Assumptions
- **Ming to confirm (non-blocking, spec defaults):** OQ-251 16x16 cell, OQ-252 16 frames (4-frame walk), OQ-256 keys
  and order. If Ming picks an alternative later, only grids, `PET_KEYS` and keys.json change.
- **Ming to confirm (non-blocking):** "loop.config Checks list the new script" is met by a note under Checks, not a new
  Checks row: `sprites:pets` writes files, and its output parity is already enforced by `pnpm test`. A row would make
  every ticket rerun an art generator.
- Pet frames are full 16x16 canvases (not trimmed), so every frame shares anchor `[8, 16]` and mirroring stays centred.
- Registry group `pet`, layer `avatar`. GAME-040/041 decide draw order; the layer value can change then without art
  changes.
- `sleep` has no `zzz` (code-drawn overlay, GAME-040).
- Diff size: well over 400 lines, but almost all is pixel-grid data, 65 generated PNGs and a regenerated atlas; the
  logic part (wardrobe.ts branch, placeholder drawer, tests) is small. One review sheet for Ming is cheaper than two.
- **Hotspots:** `src/lib/sprites/wardrobe.ts` (and `wardrobe.test.ts`) — GAME-037 (BACKLOG) widens `WardrobeSlot` /
  `BUNDLED_ITEMS` in the same file; `ItemSlot = WardrobeSlot | "pet"` stays valid after that widening (expect a small
  rebase). `public/sprites/office.{png,json}`, `committed-atlas.test.ts`, `keys.json`, `placeholders.mjs` and the style
  guide — SIM-220 (PLANNING, kiosk art) will also regenerate the atlas and touch these; whichever merges second
  re-runs `pnpm sprites:pack --keep-atlas` and adds the other's keys to the totals.
- Ming's review may ask for redraws; the data-driven grids keep a rework to grid edits plus regenerate/repack.

## Blocking questions
None.

## Split proposal
None. Fallback if review cycles run long: slice A = pipeline + registry + lib + the two cats; slice B = Shiba and Corgi
(adds 32 keys and one more Ming review).
