Status: READY

# Plan — GAME-005: Import the MetroCity base: body, head recut, hair, outfits, shadow

Track: GAME (D142). Branch `ticket/GAME-005` from `origin/feature/change-game-ui`; diff and PR base
`origin/feature/change-game-ui` (GAME-001..004 merged). One PR (orchestrator instruction); see *Split proposal* for
what is deferred.

## Scope summary
- Spec VIS-03 (docs/spec-v1.md:1307-1325):
  - "MetroCity (JIK-A-4, CC0, checked 2026-12-03; sheets in `assets/art/sources/metrocity/`) is the base. Its stand and
    walk frames, hair, outfits and shadow are cut by `assets/art/sprite-map.json` and packed by `pnpm sprites:pack`.
    Recuts: the head is cut out of the body sheet; outfits are split into top and pants, or kept as one `outfit` item
    covering both; the 2.0 uniform hats are cut into the headwear slot. Each layer's colours are mapped to the three
    index colours."
  - "Before the first MetroCity sprite ships: its `assets/art/CREDITS.md` row (moved out of "checked, not used yet")
    and the in-app Credits entry "Character art: MetroCity by JIK-A-4 (jik-a-4.itch.io), CC0" (D45)."
  - "`docs/art/style-guide.md` §5 and §7 are updated to this frame set."
- Spec VIS-02 (docs/spec-v1.md:1290-1293): "`stand` | 4 | 1 | Start and end of walks …"; "`walk` | 4 | 4: stand, left
  step, stand, right step | About 90 ms per frame".
- docs/visual-overhaul/README.md §4 (lines 113-134): sheet layout ("Each row has 24 frames = 4 directions × 6 walk
  frames, in the order front, side, back, other side. **Both sides are drawn**"); "Frames are native 32 × 32"; "The
  first frame of each direction is a neutral pose and can serve as `stand`"; "The head is part of the body sheet, so
  the head/body split (5.1) needs a recut"; "Outfits combine top and pants". §5.1: "Each body frame declares a head
  anchor `(dx, dy)` in the manifest, and the renderer attaches the head"; "Hair is then drawn once per direction".
- Style guide §8b (docs/art/style-guide.md:224-228): "derived sheets live in `assets/art/derived/`, are committed, and
  are cut by a sprite-map source named `derived` (with `head` for body frames)". §9 (252-258): "Add a row to
  `assets/art/CREDITS.md` before using any pixel of the pack."
- D45: "An in-app Credits page lists authors, sources and licences." D138: "MetroCity by JIK-A-4 (CC0 …) is the base;
  … Ming reviews every sheet." D142: GAME branch rules. D143: "OQ-98 (top/outfit take the member's shirt and pants
  colours …)".
- Ticket scope kept here: body (one skin row → index colours), head recut with per-frame `head` anchors, hair (the 3
  existing registry styles), shadow, default dressing from a MetroCity outfit, 6 walk frames → stand + 4-frame walk,
  CREDITS row + `credits.ts`, style guide §5/§7. Deferred: hair styles beyond 1–3, outfit wardrobe items, 2.0 hats
  (*Split proposal*).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Stand and walk frames in 4 directions come from MetroCity, at native 32 × 32. | `scripts/sprites/committed-atlas.test.ts` › "every MetroCity key is a map frame of the derived source at scale 1, at most 32×32" (keys from `METROCITY_KEYS`: body and shirt `stand.{s,e,n,w}`, `walk.{s,e,n,w}.{0,1,2,3}`); `scripts/sprites/metrocity.test.ts` › "cell rects are 32×32 cuts of the MetroCity grid, (dir*6+frame)*32"; `recolour.test.ts` › "pack output equals the committed atlas for every map key whose sheet is present" (now also covers the committed derived sheets); `derive.test.ts` › "committed derived sheets equal a fresh derive". Contact sheet `.cache/sprites/contact.png` (path in impl-log; reviewer may regenerate with `pnpm sprites:contact` and view it) shows `stand`, `walk.0..3` in s/e/n/w. |
| 2 | Recolourable layers use only the three index colours plus fixed colours. | `committed-atlas.test.ts` › "MetroCity layers use only the index colours plus the generator's fixed colours" (body, head, shirt, hair frames: every visible RGB ∈ `INDEX` ∪ `FIXED_COLOURS`, and each of those frames contains at least one index colour; shadow only `#202a3a`). |
| 3 | Head layers attach at the anchors without gaps. | `committed-atlas.test.ts` › "head attaches to every stand/walk body frame without a gap" and › "stand frames recompose the colour-mapped source cell exactly (body + head at body.head)". Contact sheet stand/walk columns. |
| 4 | Credits table, `credits.ts` and the in-app Credits page list MetroCity; `credits.test.ts` passes. | `pnpm test` → `src/lib/credits.test.ts` (both tests; second asserts the MetroCity attribution string) and `src/ui/credits/CreditsPage.test.tsx` › "lists MetroCity". |
| 5 | Contact sheet reviewed by Ming. | Not reviewer-verifiable: stays open (see *Ming verification*). Reviewer checks impl-log names the sheet path and the command that made it. |
| T1 | (tooling, R-1) Pack can take missing map-source frames from the committed atlas byte for byte. | `pack.test.ts` › the four `keepAtlas` tests below; `committed-atlas.test.ts` › "pack --keep-atlas over the committed atlas reproduces office.png and office.json byte for byte". |
| T2 | (orchestrator) Every pre-existing non-MetroCity frame is pixel-identical after the repack. | `committed-atlas.test.ts` › "every pre-GAME-005 frame that GAME-005 does not re-cut is unchanged" (fixture of size, anchor, head, tiles, blocks, source and pixel hash from the base atlas). |
| — | Checks | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` all green. |

## Ming verification after merge
- AC 5: Ming reviews the contact sheet (`pnpm sprites:contact` → `.cache/sprites/contact.png`, not committed; the
  implementer's copy path is in impl-log). The sheet also shows the interim seated look (Assumption A7).
- Ticket test plan "Manual: walk on the check-in map in all directions": Ming walks a character on the check-in map
  (or `/dev/roommap`) in n/e/s/w and checks the 4-frame cycle, the head bob and the shadow.
- Answers to the assumptions marked "for Ming" (A1–A7).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/sprites/pack.mjs` | `resolveSources` (53-153) and `pack` (248-277) take `keepAtlas?: string` (a directory holding `office.png` + `office.json`). In `sheetOf` (89-110) record which files are *missing* (not undecodable). In the map branch (129-149): if the sheet is missing and the kept manifest has `meta.sources[key] === "map"` and a frame for the key, crop that rect from the kept PNG, reuse its `anchor` and `head`, skip `tableFor`/recolour, push `source: "map"`. Error if `keepAtlas` is set and either file is absent, or a kept rect is outside the kept PNG. One summary warning ("kept N map frames from <dir>; missing sheets: …") instead of "using placeholders" for kept keys. Export `frameDigest(img, frame)` (sha256 of the cropped RGBA, hex) for the fixture and its test. Guard (226-243) unchanged. | R-1; T1/T2 | No |
| `scripts/sprites-pack.mjs` | Flag `--keep-atlas`: `keepAtlas = outDir ?? <ROOT>/public/sprites` (read before the write). Update the header comment. | R-1 | No |
| `scripts/sprites/placeholders.mjs` | New keys must not throw and must keep the placeholder-only look: `legacyAvatarKey` (78-93) also maps `stand.w` → `walk.w.0`, `avatar.hair.N.w` → `avatar.hair.N.walk.w.0`, `walk.<d>.2` → `walk.<d>.0`, `walk.<d>.3` → `walk.<d>.1` (body, shirt, hair); add `SUB` entries (near line 40) `"avatar.head": [32, 32, 32]`, `"avatar.shadow": [32, 32, 32]`; `DRAW.avatar` (435-470) draws nothing for `avatar.head.*` and `avatar.shadow` (transparent 32×32, so a `--no-map` build looks as today). | Placeholder-only pack and `useMap:false` tests must cover every registry key | No |
| `scripts/sprites/metrocity.mjs` (new) | Generator and single home of the measured MetroCity constants: `SKIN_ROW`, `DIR_COLUMNS` (source column block per s/e/n/w), `STAND_SRC = 0`, `WALK_SRC` (4 of src 1..5), `HEAD_BOX [bx,by,bw,bh]`, `NECK_Y`, `HEAD_OFFSET[dir][frame]` (bob dx/dy), `HAIR_ROWS` (style 1..3 → Hairs.png row), `OUTFIT` (default dressing sheet), colour maps (`SKIN_MAP`, `HAIR_MAP`, `SHIRT_MAP`, `SHADOW_MAP`), `FIXED_COLOURS`, `METROCITY_KEYS`. Exports `deriveSpecs()` → `{ "<file>": spec }` and `spriteMapEntries()` → `{ source, sprites }`. CLI (`node scripts/sprites/metrocity.mjs`) writes the derive files and merges the `derived` source and the MetroCity `avatar.*` sprites into `sprite-map.json` (other entries untouched). | Consult R-2 (no hand-typed ~60 cells); one frame list for every layer | No |
| `assets/art/derive/metrocity-body.json`, `-head.json`, `-shirt.json`, `-hair.json`, `-shadow.json` (new, generated) | Derive specs: body = 20 cells (4 dirs × stand + walk.0..3) with `clear` of the head region at its per-frame offset, then `map` strict; head = 4 cells (frame 0 per dir, `keepRects` above the neck, `map` strict); shirt = 20 cells from `OUTFIT`; hair = 12 cells (3 styles × 4 dirs, frame 0, `HEAD_BOX`); shadow = 1 cell. | VIS-03 recut + index mapping | No |
| `assets/art/derived/metrocity-{body,head,shirt,hair,shadow}.png` (new, generated by `pnpm sprites:derive`) | Committed derived sheets (style guide §8b). | §8b convention | No |
| `assets/art/sprite-map.json` | Add source `"derived": { "files": { "metrocity-body": …, … }, "tile": 32, "pack": "MetroCity Free Top Down Character Pack, JIK-A-4 (CC0)" }` and 57 sprite entries (generated): body/shirt `stand.{s,e,n,w}` + `walk.{s,e,n,w}.{0..3}` (40), `avatar.head.{s,e,n,w}` (4), `avatar.hair.{1,2,3}.{s,e,n,w}` (12), `avatar.shadow` (1). All `scale: 1`, `tiles: [1,1]`; body entries carry `head: [bx+dx, by+dy]`; head and hair entries carry `anchor: [-bx, -by]` (manifest anchor `[bx, by]`, so they land on the head spot when a body frame has no `head`, A7). Add one `_doc` line for the `derived` source. | VIS-03 "cut by `assets/art/sprite-map.json`" | No |
| `src/lib/sprites/keys.json` | Add 26 keys, all `group/layer "avatar"`, `dir: null`, `tiles: null`, `blocks: false`, `shadow: false`, `optional: true`: `avatar.body.stand.w`, `avatar.body.walk.{n,e,s,w}.{2,3}`, the same 9 for `avatar.shirt`, `avatar.head.{n,e,s,w}`, `avatar.hair.{1,2,3}.w`, `avatar.shadow`. | `character.ts` already requests them (consult §4) | No |
| `public/sprites/office.png`, `public/sprites/office.json` | Rebuilt only by `pnpm sprites:pack --keep-atlas`. | Ship the art | No |
| `scripts/sprites/fixtures/atlas-before-game-005.json` (new) | For every key of the base atlas (`origin/feature/change-game-ui`) not in `METROCITY_KEYS`: `w, h, anchor, head?, tiles, blocks, source, sha` (`frameDigest`). Generated once from the base atlas before the repack; command recorded in impl-log and in the test comment. | T2 | No |
| `scripts/sprites/pack.test.ts` | New keepAtlas tests; update "packs placeholders only when sheets are missing" (166-180) warning count (11 + the 5 derived sheets missing in the temp root, or the summary-warning count the implementation yields); extend "placeholders for the new optional keys equal the legacy pixels" (307-329). | T1, placeholders | No |
| `scripts/sprites/committed-atlas.test.ts` | New tests for AC 1–3, T1, T2 (see *Tests*). | ACs | No |
| `scripts/sprites/metrocity.test.ts` (new) | Generator tests. | R-2 drift guard | No |
| `scripts/sprites/derive.test.ts` | Add "committed derived sheets equal a fresh derive". | AC 1 reproducibility | No |
| `scripts/sprites/registry.test.ts` | "optional keys are exactly the 21 VIS-01 keys" (103-114) → the 21 + 26 keys (rename the test). | Registry change | No |
| `src/lib/credits.ts` | Third `CREDITS` entry: pack "MetroCity Free Top Down Character Pack", author "JIK-A-4", url `https://jik-a-4.itch.io/metrocity-free-topdown-character-pack`, licence "CC0 1.0 Universal (public domain): no attribution required, credited anyway.", attribution "Character art: MetroCity by JIK-A-4 (jik-a-4.itch.io), CC0". | AC 4, D45 | No |
| `src/lib/credits.test.ts` | Second test (34-47): assert the MetroCity attribution string. | AC 4 | No |
| `src/ui/credits/CreditsPage.test.tsx` | Assert the rendered page contains "MetroCity" and "JIK-A-4". | AC 4 "in-app Credits page" | No |
| `assets/art/CREDITS.md` | Add the table row (line 9 onward, above "Rejected") with the same pack, author, URL and attribution as `credits.ts`; Licence: "Creative Commons Zero v1.0 Universal (page "More information" → "Asset license")"; Commercial yes; Modify yes; Screenshot `licences/metrocity.png`; Sprites derived: "every `derived` key in `assets/art/sprite-map.json` (avatar body, shirt, head, hair 1–3, shadow; `assets/art/derive/metrocity-*.json`)". Remove the MetroCity bullet from "Checked, not used yet" (20-28; keep the heading only if another entry remains, else drop it) and change "No sprite in `public/sprites/` uses them yet." (33) to name the use. No `|` inside cells. | AC 4, VIS-03 | No |
| `docs/art/style-guide.md` | §5 (93-103) and §7 Avatars row (141) to the VIS frame set; §8b: a "Keep atlas (GAME-005)" paragraph after Recolour, and a "MetroCity (GAME-005)" paragraph (generator, derived sheets, head box, frame mapping). | VIS-03, consult R-1/R-5 | No |
| `src/lib/sprites/character.test.ts` | "the wrappers return today's keys, tints and positions" (290-313) encodes the 2-step placeholder avatar; update to the new committed ops (shadow, head, `hair.N.<d>`, head-anchored positions, 4-frame walk). | Intended behaviour change | No |
| `src/lib/sprites/walk.test.ts` | "walkerOps with the committed manifest draws today's 2-step walk keys" (379-387) → committed manifest now draws `walk.e.<frame>` for 0..3 (`walkKeyFrame(manifest,"e",3) === 3`). | Intended behaviour change | No |
| `src/lib/sprites/avatar.test.ts` | Expectations at 77-106 (key/tint lists) updated to the new slot list. | Intended behaviour change | No |
| Other tests reading `public/sprites/office.json` (list in Approach step 9) | Update only avatar expectations that encode the old placeholder avatar; never a non-avatar expectation. | Intended behaviour change | No |
| `work/tickets/GAME-005/impl-log.md`, `ticket.md` (Handoff) | Measurements, choices (A2, A4–A6), commands, contact-sheet path, Ming follow-ups. | Workflow | No |

No file matches a High path in `.claude/loop.config.md`.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `scripts/sprites/pack.test.ts` › "keepAtlas: a map frame whose sheet is missing is cropped from the old atlas byte for byte, with anchor and head, after the layout shifts" | T1: pack with sheet → old dir; delete the sheet; add a taller map key from a present sheet so every position moves; pack with `keepAtlas: old` → pixels, `anchor`, `head`, `meta.sources = "map"` equal; a `recolour-map.json` that would change or reject the colour is present and NOT applied to the kept frame. |
| `scripts/sprites/pack.test.ts` › "keepAtlas keeps only old map frames: an old placeholder stays a placeholder, an undecodable sheet is still an error" | T1 edge cases |
| `scripts/sprites/pack.test.ts` › "keepAtlas fails when the old office.png or office.json is missing" | T1 |
| `scripts/sprites/pack.test.ts` › "without keepAtlas a missing sheet still trips the overwrite guard" | T1 (guard kept by default) |
| `scripts/sprites/pack.test.ts` › "placeholders for the new optional keys equal the legacy pixels" (extended) | `stand.w` = `walk.w.0`; `walk.<d>.2` = `walk.<d>.0`; `walk.<d>.3` = `walk.<d>.1` (body, shirt); `hair.N.w` = `hair.N.walk.w.0`; `avatar.head.<d>` and `avatar.shadow` fully transparent |
| `scripts/sprites/committed-atlas.test.ts` › "pack --keep-atlas over the committed atlas reproduces office.png and office.json byte for byte" | T1, reproducibility (calls `pack({ outDir: tmp, keepAtlas: "public/sprites" })`) |
| `scripts/sprites/committed-atlas.test.ts` › "every pre-GAME-005 frame that GAME-005 does not re-cut is unchanged" | T2 (fixture; every Imersa, 2dPig, code-drawn and legacy avatar placeholder key) |
| `scripts/sprites/committed-atlas.test.ts` › "every MetroCity key is a map frame of the derived source at scale 1, at most 32×32" | AC 1 |
| `scripts/sprites/committed-atlas.test.ts` › "MetroCity layers use only the index colours plus the generator's fixed colours" | AC 2 |
| `scripts/sprites/committed-atlas.test.ts` › "head attaches to every stand/walk body frame without a gap" | AC 3: compose body + `avatar.head.<d>` at `body.head` on a 32×32 canvas; for every column where the head's bottom row is opaque, the pixel directly below is opaque (body) or the head continues; no transparent row between head and body inside `HEAD_BOX` columns |
| `scripts/sprites/committed-atlas.test.ts` › "stand frames recompose the colour-mapped source cell exactly (body + head at body.head)" | AC 3 for `stand.{s,e,n,w}`: source cell after the body colour map == composed body + head |
| `scripts/sprites/metrocity.test.ts` › "generator output equals the committed derive files and the sprite-map MetroCity entries" | R-2 drift |
| `scripts/sprites/metrocity.test.ts` › "cell rects are 32×32 cuts of the MetroCity grid, (dir*6+frame)*32" | AC 1 |
| `scripts/sprites/metrocity.test.ts` › "one walk frame list: four distinct source frames from 1..5, used by body and shirt; stand is source frame 0" | VIS-02, consult risk "layers desync" |
| `scripts/sprites/metrocity.test.ts` › "every map target is light/mid/dark or in FIXED_COLOURS; FIXED_COLOURS contains #2a3140 and #202a3a" | AC 2 |
| `scripts/sprites/derive.test.ts` › "committed derived sheets equal a fresh derive" | AC 1 reproducibility (`deriveFile` in memory vs committed PNG bytes) |
| `scripts/sprites/registry.test.ts` › "optional keys are exactly the VIS-01 and GAME-005 keys, dir null, layer avatar" | Registry |
| `src/lib/credits.test.ts` › second test, MetroCity assertion | AC 4 |
| `src/ui/credits/CreditsPage.test.tsx` › "lists MetroCity" | AC 4 |

## Approach
1. **Branch and base snapshot.** On `ticket/GAME-005` from `origin/feature/change-game-ui`. Copy the base atlas:
   `mkdir -p .cache/sprites/base && git show origin/feature/change-game-ui:public/sprites/office.png > .cache/sprites/base/office.png`
   (same for `office.json`). This is the fixture source; never overwrite it.
2. **Pack option (R-1)** in `pack.mjs` + `sprites-pack.mjs` as in the file table, with its `pack.test.ts` tests first.
   Then `frameDigest` and generate `scripts/sprites/fixtures/atlas-before-game-005.json` from `.cache/sprites/base/`
   with a one-off `node --input-type=module -e "…"` that imports `pack.mjs`; record the command in impl-log and in the
   fixture test's comment. Excluded keys = `METROCITY_KEYS` (step 4; write the list first).
3. **Measure MetroCity** (implementer, tools only). `pnpm sprites:palette "assets/art/sources/metrocity/v1/CharacterModel/Character Model.png" --row N` per skin row;
   `--cell N` for single frames; the same for `Hair/Hairs.png` and `Outfits/Outfit1..6.png`, `Shadow.png`. Decide and
   write into `metrocity.mjs`: `SKIN_ROW` and shade map (A2), which side block is `e` vs `w` (a figure facing right
   is `e`), `WALK_SRC` (A5), `HEAD_BOX` = union of the head and the chosen hair styles' bounds over frame 0 of all 4
   directions, `NECK_Y`, `HEAD_OFFSET` per frame (head displacement vs frame 0, from the top/left-most head row/column),
   `HAIR_ROWS` (A6), `OUTFIT` (A4). Use `"strict": true` on every `map` so unmapped colours surface. Outlines →
   `#2a3140` (style guide §3/§5 "they still take the outline colour"); never into the greys.
4. **Generator** `scripts/sprites/metrocity.mjs` → `node scripts/sprites/metrocity.mjs` writes the 5 derive files and
   merges into `sprite-map.json`; then `pnpm sprites:derive`; then `pnpm format` (oxfmt) so the JSON matches the
   formatter (the drift test compares parsed JSON, not bytes).
   - Body cell f of dir d: `src` Character Model.png, `rect [((col(d)+f)*32), SKIN_ROW*32, 32, 32]`, steps
     `clear [bx+dx, by+dy, bw, NECK_Y-by]` then the skin `map`.
   - Head (d): frame 0 cell, `keepRects [[bx, by, bw, NECK_Y-by]]`, skin `map`; the sprite-map rect is the head box
     inside the derived sheet, so the head image is `bw × (NECK_Y-by)` with origin `(bx, by)`.
   - Hair (style s, dir d): `Hairs.png` row `HAIR_ROWS[s]`, frame 0, rect = head box (`bw × bh`), hair `map`. Same origin
     as the head, so `resolveCharacter` places both at `body.anchor + body.head` (character.ts:217-229).
   - Shirt (default dressing): `OUTFIT` sheet, same cells and frame list as the body; shirt colours → light/mid/dark,
     pants/shoes/outline → fixed colours.
   - Shadow: `Shadow.png` `[0,0,32,32]`, map to `#202a3a` (alpha kept by `map`).
   - Body sprite-map entries: `head: [bx+dx, by+dy]`; head/hair entries: `anchor: [-bx, -by]`.
5. **Registry and placeholders**: the 26 keys in `keys.json` (optional); `placeholders.mjs` changes; registry test.
6. **Repack, always with the option**: `pnpm sprites:pack --keep-atlas`. Never run `pnpm sprites:pack` without
   `--keep-atlas` over `public/sprites/*`, never `--force`; if the guard refuses, stop and record it. Expect the log
   to report the Imersa keys as kept and 0 placeholder→map losses.
7. **Tests for AC 1–3, T1, T2** in `committed-atlas.test.ts`, `metrocity.test.ts`, `derive.test.ts`. If the gap test
   fails for a walk frame (MetroCity's head changes shape, not just position), fix by adjusting `HEAD_OFFSET`/`NECK_Y`;
   if no offset fixes it, record the frame in impl-log and pick another source frame (A5) rather than loosening the test.
8. **Credits and docs**: `CREDITS.md` row + bullet removal, `credits.ts`, `credits.test.ts`, `CreditsPage.test.tsx`;
   style guide §5 (MetroCity base, 32×32 cell, ~24 px tall; slots shadow, body, pants, top/outfit, head, face, hair,
   headwear, hand; frames per VIS-02; head anchor per body frame; layers drawn in the three index greys
   `#e6e6e6 #bdbdbd #8f8f8f`, outline `#2a3140` fixed; keep the colour ramps and "no faces that imitate real people"),
   §7 Avatars row (keys `avatar.shadow`, `avatar.body|shirt.{stand.<d>, walk.<d>.{0..3}, sit.<d>, type.<d>.1}`,
   `avatar.head.<d>`, `avatar.head.blink.<d>`, `avatar.hair.<n>.<d>` (+ `trim.<d>`), legacy `front`/`back`/
   `walk.<d>.{0,1}` kept as aliases; source "adapt (MetroCity, VIS-03) + draw"), §8b keep-atlas and MetroCity paragraphs.
9. **Existing tests on the committed manifest**: run `pnpm test`; update only avatar expectations that encoded the
   placeholder avatar (`character.test.ts` 290-313, `walk.test.ts` 379-387, `avatar.test.ts` 77-106, and if they fail:
   `avatar-walk.test.ts`, `small-world-scenes.test.ts`, `signin-scene.test.ts`, `SignInScene.test.ts`,
   `SmallWorld.test.tsx`, `placement.test.ts`, `paint.test.ts`, `SeatOverlay.test.tsx`, `fixture.test.ts`,
   `item-art.test.ts`). List each changed expectation in impl-log. A failing non-avatar expectation is a regression:
   fix the code, not the test.
10. **Contact sheet**: `pnpm sprites:contact` → `.cache/sprites/contact.png`; view it, check e/w orientation, bob, gaps,
    the walk cycle and the seated interim look (A7); record the path for Ming.
11. **Checks**: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 (no src layer changes; scripts import `src/lib` only in tests, as today); R2/R6/R7 n/a; R3 no config; R4
stay in this file list; R5 tests above. CLAUDE.md "UI copy in `src/ui/copy/`": the Credits copy is generic, no change.

## Specialist input used
`consult-frontend-developer.md`:
- §1 + R-1 (keep-atlas pack option, re-layout, guard kept, tests): adopted.
- §3 + R-2 (derived sheets via a `derived` map source, `head` on body keys, one head rect, `clear`, strict map,
  outline fixed, frame list shared, `.w` drawn): adopted; generator script adopted.
- §4 hair note: adapted. Grouped layers are placed at the body's per-frame `head` offset (character.ts:217-229), so
  per-direction hair `avatar.hair.N.<d>` bobs with the head; hair walk keys are not needed (A6).
- R-3 default dressing via `avatar.shirt.*` (keeps `fromAvatarLook`): adopted (A4). New keys optional: adopted.
  Placeholder safety for new keys: adopted.
- R-4 top/pants split: deferred with outfit items (*Split proposal*); default shirt keeps pants in fixed colours.
- R-5 credits/docs: adopted, with the spec attribution form (A3).
- R-6 tests: adopted and extended (fixture, byte-identical repack, gap test).
- R-7 split into 2–3 PRs: rejected per orchestrator instruction (one PR); hats/wardrobe/extra hair deferred.

## Assumptions
- **A1 (for Ming) Scope.** One PR covers the pack option, body, head, shadow, default dressing, hair styles 1–3,
  credits and docs. Hair styles beyond the current registry set, outfit wardrobe items (`avatar.top.*`,
  `avatar.pants.*`, top/pants split) and 2.0 hats (`avatar.headwear.*`, which pair with `trim` hair and `hairMode`)
  are deferred to the follow-up in *Split proposal*. The ticket's scope lines "outfits (top/pants split or one
  `outfit` item), 2.0 hats into headwear" are therefore not done here; the diff exceeds the ~400-line guide (generated
  JSON and PNGs make up most of it).
- **A2 (for Ming) Base skin row and shades.** The implementer uses the row whose skin has exactly three shades
  (default row 0 if several qualify) and maps lightest → light, middle → mid, darkest skin → dark; a fourth skin shade
  merges into the nearest by luminance. Outline → `#2a3140`; eye/mouth pixels → a fixed colour listed in
  `FIXED_COLOURS`. The §5 skin ramp (`#f6d0b1 …`) is not the index source; tones come from `rampFor` of the stored
  colour as today. Choice and colours recorded in impl-log.
- **A3 (for Ming) Attribution.** Spec VIS-03 wins: "Character art: MetroCity by JIK-A-4 (jik-a-4.itch.io), CC0" in
  `CREDITS.md` column 7 and `credits.ts`; the URL column keeps the full `https://…` page (credits.test checks
  `url.startsWith("https://")`, not the attribution), so there is no conflict. The full-URL attribution in today's
  "checked, not used yet" bullet is removed with the bullet.
- **A4 (for Ming) Default dressing.** The existing `avatar.shirt.*` stand/walk keys are cut from one MetroCity outfit
  (default `Outfit1.png`, the implementer may pick the plainest shirt-and-pants outfit from the contact sheet and
  records it): shirt colours → index colours (tinted by the stored shirt colour), pants, shoes and outline → fixed
  colours. `fromAvatarLook` stays unchanged; no `avatar.top.*`/`avatar.pants.*` keys yet. Seated shirt keys stay
  placeholders (GAME-006).
- **A5 (for Ming) Walk frames.** `stand.<d>` = source frame 0. `walk.<d>.0..3` = four of source frames 1..5 in cycle
  order; the implementer drops one, decided from the contact sheet, and records which (and which side block is `e`)
  in impl-log and `WALK_SRC`. VIS-02's "stand, left step, stand, right step" is read as the passing and contact poses
  of the source cycle. The same list applies to body, head offsets and shirt.
- **A6 Hair.** Hair is cut once per direction (`avatar.hair.{1,2,3}.{s,e,n,w}`, `.w` added) from frame 0 at the head
  box, and bobs via the body's `head` offset. Legacy hair keys (`front`, `back`, `walk.<d>.{0,1}`) stay placeholders;
  `hairCandidates` (character.ts:122-133) picks `.<d>` first, so they are unused when art exists. The three
  MetroCity rows for styles 1–3 are the implementer's choice (closest to today's short / medium / long); GAME-007
  owns the ≥ 6 styles and the stored-style mapping.
- **A7 (for Ming) Interim seated look.** `sit`/`type` frames are GAME-006. Until then seated poses use the placeholder
  `front`/`back`/`stand` fallbacks (character.ts:104-118) with the new MetroCity head and hair on top: those frames
  carry a manifest anchor at the natural head spot so they land there when the body frame has no `head`. Off-map
  heads (chat fallback, Online cards, welcome card, POR-06 preview) show the same mix until GAME-006/GAME-008. This
  is on the feature branch only (D142); the contact sheet shows it.
- **A8** Shadow `avatar.shadow` maps to `#202a3a` (style guide §3 Shadow), source alpha kept; drawn under the body by
  the existing `shadow` slot, not tinted.
- **A9** The 26 new keys are `optional: true`, like the VIS-01 keys, so other manifests stay valid; the committed
  atlas has all of them (tested).
- **A10** The fixture test deliberately freezes the non-MetroCity frames; a later art ticket that changes them
  regenerates the fixture (stated in the test comment).
- **A11** Imersa source sheets are absent; their frames come from the committed atlas via `--keep-atlas`. 2dPig and
  MetroCity frames are rebuilt from committed sources. Someone with the Imersa sheets gets the same bytes
  (GAME-004 recolour test).
- **A12** The sprite-map `anchor` for head/hair is negative (`[-bx, -by]`) because mapAnchor negates it
  (pack.mjs:30-32); `_doc` notes it.
- **A13 Hotspots.** No other GAME ticket is IN_PROGRESS/REVIEW/DONE on the feature branch. SIM-107 (DONE, `main`)
  touches the seat-sets UI, not these files. The atlas files and `keys.json` are hotspots for GAME-006/007 later;
  they rebase onto this.

## Blocking questions
None.

## Split proposal
This plan covers all of GAME-005 that the orchestrator kept in one PR (pack option, body, head recut with anchors,
shadow, default dressing, hair styles 1–3, credits, style guide §5/§7/§8b).

Proposed follow-up ticket (not created; for Ming to accept, or fold into GAME-007 and GAME-016, which already cover
parts of it):
- **GAME-0xx "MetroCity wardrobe: more hair, outfit items, 2.0 hats"** (Areas ui; Depends on GAME-005, GAME-007).
  - Hair styles beyond 1–3 from `Hairs.png` and 2.0 `Hair.png` (overlaps GAME-007's "at least 6 built-in hair styles").
  - Outfit items `avatar.top.<item>.*` from `Outfit2–6.png` and 2.0 `Suit1.png`, either split into top and pants by
    colour role (consult R-4: `keepColours`/`dropColours` per outfit) or kept as one outfit item with `pants: null`.
  - 2.0 `Suit.png` hats cut into `avatar.headwear.<item>.<d>`, with `trim` hair variants and `hairMode`, together
    (spec VIS-03 "`trim` hair variants together with the first brimmed hat"; overlaps GAME-016).
  - AC: every item has stand/walk frames in 4 directions or valid fallbacks; brimmed hats draw trimmed hair; Ming
    approved the contact sheet.
