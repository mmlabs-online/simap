## GAME-016 consult (frontend/art): starter wardrobe art

Read-only. I read the ticket, spec VIS-03/06/07, the style guide (§5, §7, §8b), CREDITS.md, character.ts, registry.ts, the contact-sheet and template scripts, committed-atlas.test.ts, and the three MetroCity v2 sheets. I could not read the D45/D132/D136 text in work/decisions.md: grep on those IDs returned only long lines it omitted. The spec cites them as: D45 licence check, D132 Ming reviews every sheet, D136 the GAME track.

### Findings

**1. Art sources actually in the repo** (`assets/art/sources/metrocity/`, CC0, already in the CREDITS.md row):
- `v1/CharacterModel/Character Model.png`, `v1/Hair/Hairs.png` and `Hair1..7.png`, `v1/Outfits/Outfit1..6.png` (only Outfit5 is used so far).
- `v2/Suit.png`, `v2/Suit1.png` and `v2/Hair.png`. I viewed them, and they are the 2.0 uniform set, 768 px wide (24 columns of 32 px).
  - Each row has 6 frames per direction in the order s, e, n, w. The v1 body layout is also 6 frames per direction (see §8b).
  - Suit.png has 4 rows:
    - Row 0 is the police cap, floating on its own.
    - Row 1 is the red uniform body.
    - Row 2 is the orange baseball cap.
    - Row 3 is the orange uniform body.
  - So the "2.0 hats cut out" are rows 0 and 2 of Suit.png: one brimmed police cap and one brimmed orange cap.
  - Suit1.png has 5 coloured shirt/outfit rows (white, pink, blue, cyan, magenta).
  - v2/Hair.png has 5 more hair rows.
- There are no glasses and no other hats in MetroCity, so glasses must be Claude-drawn.
- The sheets carry no walk/sit/type frames for hats. A hat is a head-box layer: one frame per direction.
- I found no `Outfit*.png` cut and no hat or glasses art in `assets/art/derived/` or `public/sprites/office.json`.

**2. Keys: nothing exists yet.**
- `src/lib/sprites/keys.json` has no `avatar.top.*`, `avatar.outfit.*`, `avatar.pants.*`, `avatar.face.*`, `avatar.headwear.*` or `avatar.hair.N.trim.*` entries.
- keys.json is hand-maintained and read by `pack.mjs` line 33. Every packed key must be registered there as `optional: true`, `layer: "avatar"`, `dir: null`, `group: "avatar"`, as the existing `avatar.shirt.trans.*` entries are.
- `METROCITY_KEYS` in `scripts/sprites/metrocity.mjs` (about line 278) lists the MetroCity-owned keys. The `committed-atlas.test.ts` fixtures use it.

**3. Key naming** (fixed by `src/lib/sprites/character.ts`):
- Top: `avatar.top.<id>.<pose>` via `candidateKeys` with the prefix `avatar.top.<id>`. The pose suffix is `stand.<d>`, `walk.<d>.<0..3>`, `sit.<d>`, or `type.<d>.1`.
- Pants: `avatar.pants.<id>.<pose>`.
- Face: `avatar.face.<id>.<d>`.
- Headwear: `avatar.headwear.<id>.<d>`.
- Hair trim: `avatar.hair.<style>.trim.<d>`.
- There is no `outfit` prefix in `character.ts`. The `top` slot carries the item, and the look's `top` uses `avatar.top.<id>`.
- The spec says outfit = top + pants as one item, covering both layers. The cleanest modelling is the outfit art keyed `avatar.top.<id>.*` with `pants: null`. The body's legs are then hidden by the outfit's own legs.
- The `pants` slot would otherwise draw base pants under it. This is a modelling question for the orchestrator (see Open questions).
- Which keys count as required (VIS-07, enforced by template.mjs lines 43-51):
  - Headwear and face need `s`, `e`, `n`. `w` falls back to a mirrored `e` through `perDir`.
  - Top and outfit need `stand`, `walk.0..3`, `sit` and `type.1` for `s`, `e`, `n`.
  - Trim hair is optional, and `w` is optional everywhere.
- Walk uses `walkKeyFrame`, which treats four-frame art as `walk.<d>.3` existing. So give all 4 walk frames.
- Transition: only body and shirt have `trans` keys (`hasTransition` checks only those). Items need no `trans` frame, because head layers ride the body `head` anchor. A top or outfit has no `trans` key, so the resolver falls back to the item's stand frame (`base0`), then to the base shirt. That is acceptable but looks stale for 150 ms. Optionally add `avatar.top.<id>.trans.<d>` (a limitation I could not confirm in code: `candidateKeys` does not map `trans`).

**3a. Fallbacks (verified in `character.ts`):**
- Pose slots (top, pants) try: the item's pose frame, then the item's stand frame, then the base pose, then base stand (as listed in the `candidateKeys` docstring).
- `type.1` falls back to `sit`.
- `w` falls back to mirrored `e`.
- Headwear and face have no fallback except `w` to `e`. A missing hat frame is reported in `missing`, so frames for `s`, `e`, `n` are truly required.
- Top and outfit fall back to the base shirt (`avatar.shirt.*`) if the item's frame is absent. So "valid fallbacks" for AC1 means walk, sit and type fall back to the item's stand frame, and that is only valid if a mismatch is visually acceptable. A seated top should have its own sit frame, otherwise the stand torso is drawn on a lowered body.

**4. Hair trim and headwear hair mode:**
- `HairMode = "full" | "trim" | "hidden"` and `look.headwear = { item, hairMode }` already exist in `character.ts`.
- Mode `trim` draws only `avatar.hair.<style>.trim.<d>`. If that key is absent, nothing is drawn: hair vanishes with no fallback to full hair. That makes the trim keys effectively required for every style that can be worn with a trim-mode hat. Mode `hidden` draws no hair (full coverage, e.g. a beanie).
- The hair mode is data on the wearable item, not a frame. It must live in the item model (GAME-017 owns the DB and API). GAME-016 should record each hat's mode in a bundled metadata file, for example `assets/art/wardrobe.json` or a constant in `src/lib/sprites/`.
  - Proposed values for the two uniform caps: both `trim` (brimmed, hair sticks out at the back and sides but not the crown).
  - A future beanie or helmet would be `hidden`.
  - A visor, headband or similar would be `full`.
- Trim frames: 7 styles x directions s, e, n, plus optional w, in the head box with the same `[-8, -1]` anchor and size as the full hair frame. Cut from the full hair by clearing the crown region under the cap, then painting any hair that would hang below the brim. This is "Claude-drawn", tooling in `scripts/sprites/derive.mjs`: `clear`, `keepRects` and `paint` steps.
- For the sheet layout, the template (`template.mjs` line 44) already defines hair rows `<d>` and `trim.<d>`. The recommended new derived sheet is `metrocity-hair-trim.png`, or extending `metrocity-hair.png` with a row per style.
  - Extending `metrocity-hair.png` is a risk: existing hair cells could move and the atlas test would show them as changed.
  - Prefer a separate sheet `assets/art/derived/metrocity-hair-trim.png` plus derive JSON, so the existing hair sheet stays byte-identical.

**5. Tooling and pipeline to follow** (GAME-005/006/007 pattern):
- `scripts/sprites/metrocity.mjs` writes `assets/art/derive/metrocity-*.json` and merges entries into `sprite-map.json`. `pnpm sprites:derive` writes the sheets into `assets/art/derived/`. Then `pnpm sprites:pack --keep-atlas`.
- Derive cell steps: `clear`, `keepRects`, `keepColours`, `dropColours`, `map` (strict), `shift`, `paint`. Recolourable parts use the three index greys `#e6e6e6 #bdbdbd #8f8f8f`; the outline is `#2a3140`. Every new item layer must be strictly mapped (`strict: true`) to index colours or fixed colours.
- Source colours per hat (police navy and gold badge, orange cap) are fixed colours, not recolourable, unless the plan decides otherwise (OQ-97). `top` frames are recoloured by the member's shirt colour, so top art has to be mapped to the index greys in the recolourable parts.
- `pnpm sprites:palette <png> --rect ...` lists a source's colours so the map can be written.
- Put the new generator in a new script (for example `scripts/sprites/wardrobe.mjs`) rather than growing `metrocity.mjs`. Its output must be deterministic.

**6. Atlas rules and tests:**
- `pnpm sprites:pack --keep-atlas` is mandatory here, because the Imersa sheets are git-ignored. Packing without it would overwrite the atlas (the guard stops it).
- Add the fixture `scripts/sprites/fixtures/atlas-before-game-016.json`, generated once from the base atlas before the ticket, by running `frameDigest` from `pack.mjs` over every key (as the GAME-011 fixture does, 241 keys at that time; the current count is unknown, probably 249+ after GAME-009.x and GAME-013 changes: check by reading the fixture length).
- Add a test case "every pre-GAME-016 frame is unchanged" in `scripts/sprites/committed-atlas.test.ts`, mirroring lines 193-212 (w, h, anchor, head, tiles, blocks, source and sha equal).
- Also keep the first test (keep-atlas reproduces the committed atlas byte for byte), and note that adding frames shifts the atlas layout, which the pack handles because the digests are per-frame.
- The ticket's Test plan asks for "Unit: key completeness per item". Add a test next to `character.test.ts` or `item-art.test.ts` that loads the wardrobe metadata and the committed `office.json`, and asserts that for every item all required keys exist (headwear and face `s`, `e`, `n`; top and outfit every pose for `s`, `e`, `n`; trim `s`, `e`, `n` for every style 1-7 for every `trim` hat). Reuse `isRequired` from `template.mjs` or the equivalent. Also a no-missing check: `resolveCharacter(...).missing` is empty for each item in every pose and direction.

**7. Contact sheet for Ming (AC3):**
- `pnpm sprites:contact` (`scripts/sprites/contact-sheet.mjs`) writes `.cache/sprites/contact.png` (not committed). It already generates sample looks per `avatar.top.*`, `avatar.face.*` and `avatar.headwear.*` id found in the manifest, at 4x, in all four directions and 8 pose columns (stand, walk.0-3, sit, type.1, blink).
- Gaps to close in the ticket:
  - Headwear samples always use `hairMode: "full"` (line 123). It must use each hat's real mode, otherwise trim and hidden hats never show their effect. Needs a mode lookup (from the wardrobe metadata) added to `sampleLooks`, plus a test (`contact-sheet.test.ts` line 121 tests `sampleLooks`).
  - Items are worn only on look 0 (one hair style, one skin). The ticket's manual plan says "preview each item on several looks". Add each hat x all 7 hair styles (to prove trim frames) and tops on 2-3 skins and shirt colours.
  - `outfit` is not covered (`avatar.outfit.` prefix is never sampled, consistent with the missing prefix in `character.ts`).
  - The sheet has 28+ rows per look x 4 directions; for 7 styles x 2 hats plus tops and glasses it gets large. Consider a compact "wardrobe" mode: one row per look, columns directions x (stand, sit).
- Per D132 Ming approves the contact sheet before it ships. Commit a copy somewhere reviewable (for example under `work/tickets/GAME-016/`) or attach the PNG to the PR; `.cache/` is not committed. This is a process step: it sets AC3 and probably a `Needs Ming` entry in `work/ming-todo.md`.

**8. Licence, docs, in-app credits:**
- The MetroCity row already exists in `assets/art/CREDITS.md`. Its "Sprites derived" cell must be extended with the new keys (`avatar.top.*`, `avatar.headwear.*`, hair trim) and the 2.0 sheets (`v2/Suit.png`, `Suit1.png`). The note under the table says the character layers are cut from `v1`, which must be updated to mention `v2`. The in-app Credits entry is generated from CREDITS.md (§9 step 4). Check that `licences/metrocity.png` covers 2.0: the screenshot is of the pack's itch.io page, and the repo holds both RARs' hashes.
- Claude-drawn glasses and trim frames need no CREDITS row (the guide says in-house sprites need none). Frames derived from MetroCity cuts do (the existing row's convention).
- Update `docs/art/style-guide.md` §7 inventory (avatars row) and add a "Wardrobe (GAME-016)" subsection in §8b, as each earlier GAME ticket did.

### Recommendations (each tied to an acceptance criterion)

1. AC1 (all required frames or valid fallbacks):
   - Choose the starter set explicitly (suggested: 2 hats from Suit.png rows 0 and 2, 2-3 tops/outfits from Suit.png/Suit1.png rows, 1-2 glasses styles).
   - Register every key as `optional` in keys.json.
   - Generate `assets/art/derive/wardrobe-*.json` and the `sprite-map.json` entries from a script, never by hand.
   - Cut hats into the head box with their own anchor; set `head` only on body frames (pack.mjs rejects `head` elsewhere, line 305).
   - Give outfits/tops a real `sit` and `type.1` frame (the stand torso over a lowered body looks wrong), and consider `trans`.
2. AC2 (brimmed hats draw trimmed hair):
   - Record `hairMode: "trim"` per brimmed hat in the bundled item metadata.
   - Draw `avatar.hair.<1..7>.trim.<s|e|n>` (and `w` only where the mirrored `e` is wrong).
   - Add a test: for each trim-mode hat and each style, the resolver output has a hair op whose key contains `.trim.`.
3. AC3 (Ming approves the contact sheet): extend `sampleLooks` as above, produce the sheet with `pnpm sprites:contact`, and stop for Ming's review before the PR is considered final.
4. Keep the atlas immutable for old frames (fixture test plus `--keep-atlas`). Do not touch `HAIR_MAP`, hair styles 1-3 or the existing sheets.
5. Update style guide §7 and §8b, and CREDITS.md.

### Risks
- Trim hair for 7 styles x 3 directions is the main hand-drawing effort (21+ frames). Some styles (long hair) need a judgement call about what a brim hides.
- A hat whose brim is wider than the 16 x 18 head box can be clipped. Size the hat frames to their own box, not to the head box (`character.ts` positions grouped layers by `frame.w` and the head anchor).
- `w` mirroring: a left-facing brimmed cap mirrored from `e` is correct for the symmetric police cap, but the orange baseball cap (brim on the facing side) may need its own `w` (the source sheet's `w` block is a mirrored `e`, so mirroring works).
- Adding frames to `office.json` changes the committed atlas layout, so every consumer of `office.json` reloads. This is expected.
- A one-piece outfit and the pants slot: if both draw, the base jeans show through below the outfit.
- Seeded org items depend on item ids. The key ids chosen here (for example `police`, `cap-orange`) become permanent: GAME-017 and the seed migration reference them, and keys are stable (§8, removing or renaming is a code change). Choose ids carefully and consider a stable `slug` list.
- Contact sheet size and the `.cache` location: the review artifact is not in git.

### Open questions
1. Which and how many items make up the starter set? (Proposal: 2 caps, 3 tops/outfits, 2 glasses; Ming to confirm.)
2. Is an outfit stored as `avatar.top.<id>` with `pants: null`, or does `character.ts` gain an `outfit` slot/prefix (a code change outside this ticket's plan, which touches only art)? The spec's outfit = top + pants wording leaves this open.
3. Should hat hair mode live in the item metadata file (suggested) or in code in `src/lib/sprites/`? GAME-017 will turn it into a DB column. Decide the interim format so GAME-017 can seed from it.
4. Are fixed-colour (non-recolourable) hats and outfits acceptable (police navy, orange cap), or must they take the member colour (OQ-97)?
5. Should the existing sit-state frames for the item tops include `trans`, or is stand-frame fallback during the 150 ms transition accepted?
6. Does the committed MetroCity licence screenshot cover version 2.0 (hats, Suit sheets)? CREDITS.md cites both RAR hashes, but only one page screenshot exists.

Key files: /home/user/simap/work/tickets/GAME-016/ticket.md, /home/user/simap/src/lib/sprites/character.ts, /home/user/simap/src/lib/sprites/keys.json, /home/user/simap/scripts/sprites/metrocity.mjs, /home/user/simap/scripts/sprites/contact-sheet.mjs, /home/user/simap/scripts/sprites/template.mjs, /home/user/simap/scripts/sprites/committed-atlas.test.ts, /home/user/simap/assets/art/sprite-map.json, /home/user/simap/assets/art/CREDITS.md, /home/user/simap/docs/art/style-guide.md, /home/user/simap/assets/art/sources/metrocity/v2/Suit.png.
