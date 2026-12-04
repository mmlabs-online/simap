Status: READY

# Plan — GAME-016: Starter wardrobe art

Track: GAME (D136). Branch `ticket/GAME-016` from `origin/feature/change-game-ui`; diff and PR base
`origin/feature/change-game-ui` (GAME-001..015 merged). One PR.

## Scope summary
- Spec VIS-03 (docs/spec-v1.md:1308-1312): "outfits are split into top and pants, or kept as one `outfit` item covering
  both; the 2.0 uniform hats are cut into the headwear slot. Each layer's colours are mapped to the three index colours."
  1313-1317: "Claude draws the missing frames in MetroCity's style: … seated frames per outfit, and `trim` hair variants
  together with the first brimmed hat. Default tool: pixel grids in code … Ming reviews every sheet before it ships
  (D132)."
- Spec VIS-06 (1361-1364): "Slots: top, outfit (top + pants), headwear (with its hair mode) and face (glasses and other
  face accessories). A starter set of bundled items (licence-checked, D45, or drawn by Claude) is seeded per org …
  Hand-slot items come only with SIM-089. Which member colour recolours an item: OQ-97."
- Spec VIS-07 (1385-1387), the frame set every item must meet: "Required: headwear and face, one frame per direction
  `s`, `e`, `n` (`w` mirrored), plus the headwear's hair mode; top and outfit, every P1 body pose (stand, walk steps,
  sit, type) for `s`, `e`, `n`. Optional: `w` overrides and P2 frames."
- OQ-97 (1754-1756, answered, D137): "a recolourable top or outfit takes the member's shirt colour (and an outfit's pants
  part their pants colour); headwear and face items are not recolourable in this feature".
- D45: only CC0 / CC-BY / explicit-commercial packs, `CREDITS.md` in `assets/art/`. D132: "Claude draws the missing
  frames … with pixel grids in code … and Ming reviews every sheet. AI pixel-art generators are not used."
- Ticket: outfits and hats from MetroCity (2.0 hats cut out) and Claude-drawn items; `trim` variants for every hair
  style with the first brimmed hat; headwear hair modes set. Out: hand-slot items (SIM-089); the items DB/API and seed
  (GAME-017); the member picker (GAME-018).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Each item has all required frames or valid fallbacks. | `scripts/sprites/wardrobe.test.ts` › "every bundled item has all its keys in the committed atlas and the registry" (ticket unit test: key completeness per item, via `itemKeys` from `@/lib/sprites/wardrobe`); › "every item resolves to its own frame in every pose and direction, nothing missing" (resolveCharacter over stand, walk.0..3, sit, type.0/1, trans, blink × s/e/n/w × several looks: `missing` is `[]` and the item slot's op key is the item's own key, unflipped); › "outfit seated/trans frames have the size and anchor of the base shirt frame of the same pose" (so the fallback-free seated art lines up with the lowered body). |
| 2 | Brimmed hats draw trimmed hair. | `wardrobe.test.ts` › "every trim-mode hat draws `avatar.hair.<s>.trim.<d>` for every hair style, pose and direction"; › "no hair pokes out above a trim hat" and › "trim clears hair only under or above the hat (no bare scalp)" (pixel tests on the composited ops); `src/lib/sprites/wardrobe.test.ts` › "both brimmed caps have hairMode trim". |
| 3 | Ming approved the contact sheet. | Not reviewer-verifiable (D132). Reviewer checks that `work/tickets/GAME-016/contact-wardrobe.png` and `contact-wardrobe-1x.png` exist, were rendered from the committed atlas with the commands in impl-log, and show every item (hats on all 7 hair styles). Ming approves them on the PR before merge (see *Ming verification*). |
| T1 | (orchestrator) Every pre-existing frame is unchanged; atlas packed only with `--keep-atlas`. | `committed-atlas.test.ts` › "every pre-GAME-016 frame is unchanged" (new fixture `atlas-before-game-016.json`, all base keys) and › "pack --keep-atlas over the committed atlas reproduces office.png and office.json byte for byte" (existing). |
| — | Checks | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` green. DB checks n/a (no schema change). |

## Ming verification after merge
- **Before merge, on the PR (AC 3):** Ming opens `work/tickets/GAME-016/contact-wardrobe.png` (2x; rows = look ×
  direction, columns stand | walk.0..3 | sit | type.1 | blink) and `contact-wardrobe-1x.png` (same at 1x, map zoom), and
  approves or asks for changes. The implementer cannot tick AC 3; the PR stays open for this.
- Ticket test plan "Manual: preview each item on several looks": covered by the sheets (each outfit and glasses on two
  skins/shirt colours, each hat on all 7 hair styles). No item is wearable in the app until GAME-018, so there is no in-app
  check here.
- Answers to the assumptions marked "for Ming" (A1–A7).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/wardrobe.ts` (new, pure lib) | Bundled item metadata, the interim format GAME-017 seeds from: `type WardrobeSlot = "top" \| "outfit" \| "headwear" \| "face"`; `type BundledItem = { id; slot; name; recolourable: boolean; hairMode?: HairMode; source: "metrocity" \| "in-house" }` (`HairMode` type-imported from `./character`); `BUNDLED_ITEMS` (A1 set); `itemKeyPrefix(item)` (`top`/`outfit` → `avatar.top.<id>`, `headwear` → `avatar.headwear.<id>`, `face` → `avatar.face.<id>`); `itemKeys(item)` (outfit/top: `stand.<d>`, `walk.<d>.0..3`, `sit.<d>`, `type.<d>.1`, `trans.<d>` for s/e/n/w; headwear/face: `<d>` for s/e/n/w); `hairModeOf(id)`. No `src/server` import (R1). | VIS-06 "headwear (with its hair mode)", ticket "headwear hair modes set"; one source for tests, the contact sheet and GAME-017 | No |
| `src/lib/sprites/wardrobe.test.ts` (new) | Metadata invariants (tests below). | R5 | No (low: `*.test.ts`) |
| `scripts/sprites/wardrobe.mjs` (new generator, Node built-ins only, JSDoc-typed like `metrocity.mjs`) | Single home of the wardrobe art constants. Imports (never edits) the exported MetroCity constants: `DIRS`, `DIR_COLUMNS`, `STAND_SRC`, `WALK_SRC`, `HEAD_BOX`, `NECK_Y`, `HEAD_OFFSET`, `LEG_CUT`, `SIT_DROP`, `SIT_DX`, `SIT_LIFT`, `SIT_GRIDS`, `TYPE_GRIDS`, `TRANS_CUT`, `TRANS_DROP`, `TRANS_LIFT`, `PAINT_PALETTE`, `mirrorPaint`, `BLINK_GRIDS`, `HAIR_STYLE_IDS`, `deriveSpecs`. Exports: `V2_SOURCES` (`assets/art/sources/metrocity/v2/Suit.png`, `Suit1.png`); `OUTFITS` `{ id: { src, row, map, paint } }` (strict colour map per outfit; `paint` = per-item override of the `PAINT_PALETTE` letters `1-4`, `a-c` and, for fixed-colour outfits, `l/m/d`, so the GAME-006 sit/type grids paint that outfit's own leg, shoe and sleeve colours); `HATS` `{ id: { src, row, map, box } }` (`box` defaults to `HEAD_BOX`); `GLASSES` `{ id: { s, e, n } }` paint grids in head-box coordinates (`w = mirrorPaint(e)`), letters from a `FACE_PALETTE` of fixed colours; `TRIM_CUT[d]` (rects cleared from each style's full hair cell) and optional `TRIM_GRIDS[style]?.[d]`; `ITEM_COLOURS[id]` (allowed fixed colours); `WARDROBE_KEYS` (sorted); `deriveSpecs()` and `spriteMapEntries()` like `metrocity.mjs`. `main()` writes `assets/art/derive/wardrobe-*.json` and merges a separate `wardrobe` source + entries into `sprite-map.json` (never touches `sources.derived`, which `metrocity.mjs` main overwrites, metrocity.mjs:491). | AC 1, AC 2; art "never by hand" (consult rec. 1), deterministic | No |
| `scripts/sprites/wardrobe.test.ts` (new) | Atlas, resolver, pixel and generator tests below. | AC 1, AC 2, drift | No (low) |
| `assets/art/derive/wardrobe-outfits.json`, `wardrobe-headwear.json`, `wardrobe-face.json`, `wardrobe-hair-trim.json` (generated) | Output of `node scripts/sprites/wardrobe.mjs`. | AC 1, AC 2 | No |
| `assets/art/derived/wardrobe-outfits.png`, `wardrobe-headwear.png`, `wardrobe-face.png`, `wardrobe-hair-trim.png` (generated by `pnpm sprites:derive`) | Outfits: columns stand, walk.0..3, sit, type.1, trans; rows = item × direction. Headwear/face: 4 direction columns × item rows. Hair trim: 4 direction columns × `HAIR_STYLE_IDS` rows. Existing `metrocity-*.png` untouched. | AC 1, AC 2 | No |
| `assets/art/sprite-map.json` (generated) | New `wardrobe` source and the wardrobe entries; MetroCity entries unchanged. | VIS-03 "cut by sprite-map.json" | No |
| `src/lib/sprites/keys.json` | Register every `WARDROBE_KEYS` key with the shape of `avatar.shirt.trans.e` (keys.json:959-967): `group`/`layer` `avatar`, `dir: null`, `tiles: null`, `blocks: false`, `shadow: false`, `optional: true`. Added with a one-off script (command in impl-log); the registry test asserts the exact set. | Manifest keys must be registry keys (pack.mjs:123-127) | No |
| `public/sprites/office.png`, `office.json` | Rebuilt only by `pnpm sprites:pack --keep-atlas` (never plain pack over `public/sprites`, never `--force`). | Ship the art | No |
| `scripts/sprites/fixtures/atlas-before-game-016.json` (new) | `frameDigest` record (`w, h, anchor, head?, tiles, blocks, source, sha`) of every key of the base atlas (`origin/feature/change-game-ui:public/sprites/office.{png,json}`), none excluded. Generated once; command in impl-log and the test comment. | T1 | No |
| `scripts/sprites/committed-atlas.test.ts` | New test "every pre-GAME-016 frame is unchanged" mirroring 193-212 with the fixture's key count. | T1 | No (low) |
| `scripts/sprites/registry.test.ts` | Optional-key list (104-129): add `WARDROBE_KEYS` (import from `./wardrobe.mjs`); title gains GAME-016. | Registry change | No (low) |
| `scripts/sprites/pack.test.ts` | 174: warning count 18 → 18 + 4 (the four new `wardrobe-*` sheets are missing in the temp root); record in impl-log if it differs. | New map sheets | No (low) |
| `scripts/sprites/contact-sheet.mjs` | (a) `sampleLooks(manifest, items = [])`: `items` = `{ id, slot, hairMode? }[]`; a headwear look uses `hairMode` from `items` (default `"full"` for ids not in `items`, so the fixture behaviour stays); for a hat whose mode is not `full`, extra looks `hat-<id>-h<s>` on every other hair style (look `n` colours); for every top/outfit and face id a second look `<name>-b` on `base(1)` (other skin, hair and shirt colour). (b) `contactSheet({ …, items, looks, scale })`: `looks` = optional list of name prefixes; only matching looks are drawn. (c) `LABEL_CHARS` 12 → 24 (look names such as `hat-baseball-cap-h7.w` must not be cut). (d) CLI: `--looks <prefix,…>`, `--scale <1..8>` (default 4); `main()` imports `src/lib/sprites/wardrobe.ts` by the same computed URL as `character.ts` (193-197) and passes `BUNDLED_ITEMS`. | AC 2 visible on the sheet (consult §7: hats were always shown with `full` hair), AC 3 artefact, "several looks" | No |
| `scripts/sprites/contact-sheet.test.ts` | 121-140: hair-mode lookup, extra looks, prefix filter; 156: width with `LABEL_CHARS` 24. | Contact-sheet change | No (low) |
| Other tests reading `public/sprites/office.json` | Only if they fail on an avatar expectation that enumerates all `avatar.*` keys or hair keys (candidates: `hair-blink.test.ts`, `src/lib/sprites/character.test.ts`, `item-art.test.ts`). Never a non-avatar expectation. Each change listed in impl-log. | Intended atlas growth | No (low) |
| `docs/art/style-guide.md` | §5 (95-112): items ride the head anchor (headwear, face) or the body cell (outfits); hair modes. §7 Avatars row (150): add `avatar.top.<id>.{stand.<d>, walk.<d>.{0..3}, sit.<d>, type.<d>.1, trans.<d>}`, `avatar.headwear.<id>.<d>`, `avatar.face.<id>.<d>`; trim now shipped for every style. §8b: new subsection "Wardrobe (GAME-016)" after "Heads, blink and hair (GAME-007)": sources and rows, sheets, `TRIM_CUT` rule, per-item paint palette, colour rules (OQ-97), review commands. | VIS-03 "style guide §5 and §7 updated" | No (low) |
| `assets/art/CREDITS.md` | MetroCity row "Sprites derived": add the outfits (`v2/Suit.png` rows …, `v2/Suit1.png` row 0), the two caps (`v2/Suit.png` rows …) and "hair trim frames and glasses drawn in-house (GAME-016)". The note at 21-23: say the 2.0 sheets (`v2/`) are now used too. No `|` in cells (`credits.test.ts` parses the table; pack/author/URL/attribution unchanged). | D45 licence record | No |
| `work/tickets/GAME-016/contact-wardrobe.png`, `contact-wardrobe-1x.png` (new, committed) | Review copies of the contact sheet for Ming (`.cache/` is git-ignored). | AC 3, D132 | No (low) |
| `work/tickets/GAME-016/impl-log.md`, `ticket.md` (Handoff) | Measurements (row contents, hat boxes, brim rows, colours), commands, review image paths. | Workflow | No (low) |

Not changed (deliberately): `scripts/sprites/metrocity.mjs` and every `metrocity-*` derive file and sheet (no re-cut; the
GAME-005..011 fixtures keep passing), `src/lib/sprites/character.ts` (already resolves `avatar.top.<id>.<pose>`
including `trans` via `poseSuffix`, `avatar.headwear.<id>.<d>`, `avatar.face.<id>.<d>` and `avatar.hair.<s>.trim.<d>`;
character.ts:85-145, 185-204), `avatar.ts`, `pixel-look.ts`, `placeholders.mjs` (A9), `template.mjs`, `derive.mjs`,
`pack.mjs`, `db/**`, `src/server/**`, `src/app/**`.

No file matches a High path in `.github/risk-tiers.yml` / `.claude/loop.config.md` (no migration, no `**/config.*`, no
auth, proxy, Docker or deploy file). Gate stays `none`.

## Data model / migration
None. The item rows, hair-mode and recolourable columns and the seed are GAME-017; it seeds from `BUNDLED_ITEMS` (A2).

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/sprites/wardrobe.test.ts` › "ids are unique slugs `^[a-z][a-z0-9-]{1,31}$`; names are non-empty and at most 40 characters" | Stable ids for GAME-017 (A2) |
| `wardrobe.test.ts` (lib) › "every headwear item has a hairMode, no other slot has one; both brimmed caps are `trim`" | Ticket "headwear hair modes set", AC 2 |
| `wardrobe.test.ts` (lib) › "headwear and face items are not recolourable; the starter set has ≥ 1 recolourable outfit" | OQ-97 |
| `wardrobe.test.ts` (lib) › "itemKeyPrefix / itemKeys: outfit and top → `avatar.top.<id>` with 8 pose suffixes × 4 dirs; headwear and face → 4 dirs" | Key naming matches character.ts |
| `scripts/sprites/wardrobe.test.ts` › "generator ids equal BUNDLED_ITEMS ids per slot (OUTFITS = outfit/top, HATS = headwear, GLASSES = face)" | Metadata ↔ art drift |
| `wardrobe.test.ts` › "WARDROBE_KEYS = ∪ itemKeys(BUNDLED_ITEMS) + `avatar.hair.<s>.trim.<d>` for every HAIR_STYLE_IDS style and dir" | Drift |
| `wardrobe.test.ts` › "every bundled item has all its keys in the committed atlas and the registry (optional, layer avatar, map source `wardrobe`, scale 1, ≤ 32×32)" | AC 1 (ticket unit test) |
| `wardrobe.test.ts` › "every item resolves to its own frame in every pose and direction, nothing missing" — looks: style 1..7 × 2 skins; poses stand, walk.0..3 (via `walkKeyFrame`), sit, type.0, type.1, trans, sit+blink; dirs s/e/n/w; outfit worn as `top: { item: id, colour }`, headwear with its `hairModeOf`, face; asserts `missing === []`, the slot's op key is `${itemKeyPrefix}.<pose suffix>` (type.0 → sit), `flip === false` | AC 1 |
| `wardrobe.test.ts` › "outfit stand/walk frames are 32×32 with the base shirt anchor; sit, type.1 and trans frames have the w/h/anchor of `avatar.shirt.<same pose>`" | AC 1 seated art lines up with the lowered body |
| `wardrobe.test.ts` › "every trim-mode hat draws `avatar.hair.<s>.trim.<d>` for every hair style, pose and direction (unflipped), and a `headwear` op above it" | AC 2 |
| `wardrobe.test.ts` › "no hair pokes out above a trim hat": for every trim hat × style × dir, composite the hair and headwear ops at their `dx/dy`; for every column, no opaque trim-hair pixel lies above the hat's topmost opaque pixel in that column, and in columns without hat pixels none lies above the hat's top row | AC 2 (the visual defect trim exists for) |
| `wardrobe.test.ts` › "trim clears hair only under or above the hat (no bare scalp)": every pixel opaque in `avatar.hair.<s>.<d>` but transparent in `.trim.<d>` is covered by an opaque pixel of every trim hat or lies above that hat's top in its column; pixels painted by `TRIM_GRIDS` are inside their grid rect | AC 2 (no gap), trim ⊆ full hair |
| `wardrobe.test.ts` › "hat cuts are not clipped: every opaque source pixel of the hat cell lies inside the hat's rect; the rect starts at HEAD_BOX x/y" (grouped layers are placed at the head origin, character.ts:239-241) | Hat art complete |
| `wardrobe.test.ts` › "colours: recolourable outfits hold ≥ 2 index tones plus only their ITEM_COLOURS and the outline; fixed-colour outfits, hats and glasses hold no index colour; trim frames hold only index colours and the outline" | OQ-97, VIS-03 index mapping |
| `wardrobe.test.ts` › "glasses: the s and e frames have opaque pixels inside the BLINK_GRIDS eye rect of their direction; the n frame is non-empty; w equals e mirrored" | Face art placement (A5) |
| `wardrobe.test.ts` › "generator output equals the committed wardrobe derive files and the sprite-map `wardrobe` source and entries" | Drift |
| `committed-atlas.test.ts` › "every pre-GAME-016 frame is unchanged" | T1 |
| `registry.test.ts` › optional-key list (extended with WARDROBE_KEYS) | Registry |
| `contact-sheet.test.ts` › sampleLooks: "a headwear id in items uses its hairMode and gets one look per hair style when not full; top and face ids get a second `-b` look; ids not in items keep hairMode full" | AC 2/3 review sheet |
| `contact-sheet.test.ts` › "contactSheet with `looks` prefixes draws only matching looks; `scale` sets the cell size"; width test with LABEL_CHARS 24 | Contact-sheet change |
| `pack.test.ts` › placeholders-only warning count updated | Pack |

## Approach
1. **Base snapshot and fixture.** `mkdir -p .cache/sprites/base-016 && git show
   origin/feature/change-game-ui:public/sprites/office.png > .cache/sprites/base-016/office.png` (same for
   `office.json`). Generate `scripts/sprites/fixtures/atlas-before-game-016.json` with a one-off
   `node --input-type=module -e` importing `frameDigest` from `scripts/sprites/pack.mjs` over every key (as GAME-011,
   impl-log "Commands"). Record the key count; use it in the test.
2. **Inspect sources** (one-off, `.cache/` only): render `v2/Suit.png` (4 rows) and `v2/Suit1.png` (5 rows), frame 0 of
   each direction block (`DIR_COLUMNS`), at 4x with the `HEAD_BOX` outline and a 1x strip; list colours with
   `pnpm sprites:palette <png> --row N`. Confirm the consult reading (Suit row 0 peaked cap, row 1 red uniform, row 2
   orange cap, row 3 orange uniform; Suit1 = one outfit in 5 colours) and record the real mapping. Check each body row
   is a complete outfit (shirt, legs and shoes; the base shirt layer is replaced, not layered, character.ts:191-193).
3. **Choose the set** (A1). Ids and slots are fixed by `BUNDLED_ITEMS`; if a source row differs from step 2's
   expectation, map ids by content and record. A body row that is not a full outfit (bare legs) is dropped and recorded,
   not composited (no derive tooling change); at least one recolourable outfit must remain, else stop and record.
4. **Outfits** (`wardrobe-outfits`). Per outfit and direction, like the base shirt in `metrocity.mjs` (316-331,
   373-405): stand/walk cells from `DIR_COLUMNS[d] + [STAND_SRC, ...WALK_SRC]` with a strict `map`; sit and type.1 from
   the stand cell with `LEG_CUT[d]` clears, the `SIT_DROP` shift, the map, `paint(SIT_GRIDS[d])` and for type.1
   `paint(TYPE_GRIDS.shirt[d])`, each with the outfit's palette (`{ ...PAINT_PALETTE, ...OUTFITS[id].paint }`, so jeans
   and shoe letters become the outfit's own leg and shoe colours); trans from the stand cell with `TRANS_CUT[d]` and the
   `TRANS_DROP` shift. Sprite-map entries copy the base shirt geometry (`anchor [0, SIT_LIFT[d]]` for sit/type,
   `[0, TRANS_LIFT[d]]` for trans; no `head` field, pack.mjs rejects it off body frames). Recolourable outfit: the
   shirt shades map to `light/mid/dark` (as `SHIRT_MAP`), legs and shoes fixed; fixed-colour outfits map every colour
   to itself (dark edge → outline), no index colour.
5. **Hats** (`wardrobe-headwear`). Per hat and direction: the source cell of its own direction block (MetroCity's own
   `w` block, as hair), `keepRects([box])`, strict fixed-colour map; sprite-map rect `[r*32 + BX, i*32 + BY, w, h]`,
   anchor `[-BX, -BY]` (same placement as hair, metrocity.mjs:470-474). `box` = `HEAD_BOX` unless step 2 shows the cap
   needs more width or height to the right/bottom; pixels left of `BX` or above `BY` cannot be placed (character.ts
   puts grouped layers at the head origin): if a cap has any, stop and record (needs a character.ts change, outside
   this plan).
6. **Hair trim** (`wardrobe-hair-trim`). Take each style's full-hair cell from `deriveSpecs()["metrocity-hair.json"]`
   (same src, rect, `keepRects`, map), append `clear` of `TRIM_CUT[d]` and the optional `TRIM_GRIDS[style][d]` paint
   (index letters and `o` only), for all 4 directions. `TRIM_CUT[d]`: the hair above the caps' lower edge that is
   outside the caps (both caps share one trim per style, so it must satisfy both; the two pixel tests check it).
   Sprite-map geometry = the full hair key's. A very short style may end up with an empty trim frame; that is allowed
   (A4). If no single trim set can satisfy both caps, stop and record (A3).
7. **Glasses** (`wardrobe-face`, Claude-drawn, D132). Paint grids on a cleared head-box cell (`src` = the body sheet,
   `clear` the cell, then `paint`); s and e over the eye rows measured by GAME-007 (`BLINK_GRIDS` rects), n = temple
   arm stubs at ear height, `w = mirrorPaint(e)`. Two styles (A1); fixed colours (OQ-97).
8. **Generate**: `node scripts/sprites/wardrobe.mjs && pnpm sprites:derive && pnpm format`; add the keys to `keys.json`
   (one-off script, recorded).
9. **Repack**: `pnpm sprites:pack --keep-atlas` only; never plain pack over `public/sprites/*`, never `--force`. If the
   guard refuses, stop and record. Expect base count + `WARDROBE_KEYS.length` frames.
10. **Tests** (table), then `pnpm test`. Update only avatar expectations broken by the new keys (list each in impl-log);
    a failing non-avatar expectation is a regression: fix the code, not the test.
11. **Review sheets**: `pnpm sprites:contact --looks top-,hat-,face- --scale 2 --out
    work/tickets/GAME-016/contact-wardrobe.png` and the same with `--scale 1 --out
    work/tickets/GAME-016/contact-wardrobe-1x.png`. Open them; check: caps sit on the head on walk bob, sit, type and
    trans; trim hair shows under the brim with no poke-through and no bald band on every style; outfit sit/type/trans
    line up with the lowered body; the recolourable outfit takes both sample shirt colours; glasses on the eyes in
    s/e/w and blink. Iterate steps 4–11 before hand-off. AC 3 stays open for Ming.
12. **Docs**: style guide §5, §7, §8b; CREDITS.md.
13. **Checks**: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 `wardrobe.ts` is pure lib (type import from `./character` only); `scripts/` tests import `@/lib/sprites/*` as
`hair-blink.test.ts` does; R2/R6/R7 n/a (no schema, no API); R3 n/a; R4 stay in this file list; R5 tests above. D132:
no AI generator; all new pixels come from MetroCity cuts or code grids.

## Specialist input used
- frontend-developer (consult-frontend-developer.md):
  - Key naming fixed by `character.ts`, outfit keyed `avatar.top.<id>` (OQ2): adopted (A2). The consult's
    "pants: null" concern is moot today: no `avatar.pants.*` art exists and a top item replaces the base shirt layer,
    which already carries the jeans and shoes.
  - Hair mode in bundled metadata (OQ3): adopted as `src/lib/sprites/wardrobe.ts` (typed, importable by tests, the
    contact sheet and GAME-017), not `assets/art/wardrobe.json`.
  - Separate generator script and separate trim sheet, `metrocity.mjs` and `metrocity-hair.png` untouched: adopted;
    refined with a separate sprite-map source `wardrobe`, because `metrocity.mjs` main overwrites `sources.derived`.
  - `--keep-atlas`, new fixture and test: adopted (T1).
  - Real `sit` and `type.1` per outfit: adopted, derived with the GAME-006 grids and a per-item paint palette.
  - `trans` (OQ5): adopted. Correction: `candidateKeys` does map `trans` for items (`poseSuffix` gives `trans.<d>`,
    character.ts:85-86, 118-120), so `avatar.top.<id>.trans.<d>` is used when present.
  - Contact sheet uses the real hair mode, hats on all styles, items on several looks: adopted. Compact "wardrobe mode"
    layout: replaced by the smaller `--looks` filter and `--scale` flags.
  - Fixed-colour hats/outfits (OQ4): resolved by OQ-97 (answered, D137): headwear and face not recolourable; uniforms
    fixed, one recolourable outfit (A6).
  - Licence of 2.0 (OQ6): assumption A7, no block.
  - CREDITS and style-guide updates: adopted.
  - Starter-set proposal (OQ1): adopted as A1.

## Assumptions
- **A1 (for Ming) Starter set** (7 items; ids permanent, names editable later by Admins in GAME-019):
  - outfits (slot `outfit`, keyed `avatar.top.<id>`): `uniform-red` (Suit row 1, fixed colours),
    `uniform-orange` (Suit row 3, fixed), `casual` (Suit1 row 0, recolourable by the shirt colour);
  - headwear: `peaked-cap` (Suit row 0) and `baseball-cap` (Suit row 2), both `hairMode: "trim"`, fixed colours;
  - face: `glasses` (dark frame, clear lens) and `sunglasses` (dark lens), Claude-drawn.
  Suit rows 1/3 colour names and default display names follow step 2's measurement. No other v1 `Outfit*.png` and no
  more Suit1 colours (they are the same outfit, covered by recolouring). A `hidden` or `full` hat is not part of this
  set.
- **A2 (for Ming) Outfit modelling.** Every starter top-slot item is a full outfit (shirt, legs, shoes) with slot
  `outfit`, worn through `look.top.item` and keyed `avatar.top.<id>`; no `character.ts` change. There is no `top`-only
  item: without a pants layer a top-only item would leave the legs bare. `BUNDLED_ITEMS` is the interim format GAME-017
  seeds from.
- **A3 One trim per style for all trim hats.** Keys are `avatar.hair.<s>.trim.<d>` (no hat id), so both caps share
  them; the pixel tests enforce it for both. If that proves impossible, the implementer stops and records.
- **A4** A trim frame may be empty for a style that the caps hide fully (close crop); it is still a key, so the hair is
  never reported missing.
- **A5 (for Ming) Glasses from behind**: the `n` frame shows only the temple-arm stubs (VIS-07 requires a drawn `n`
  cell).
- **A6 (for Ming) Colours (OQ-97).** The recolourable outfit's shirt takes the member's shirt colour; its trousers and
  shoes stay fixed colours (one tint per layer, and there is no pants layer yet). An outfit "pants part in the pants
  colour" waits for a pants layer (GAME-017/018 follow-up). The uniforms, caps and glasses are fixed colours.
- **A7 (for Ming) Licence.** The MetroCity row (CC0) already records both RAR hashes, including `MetroCity 2.0.rar`
  from the same itch.io page as `licences/metrocity.png`. No new screenshot is taken; Ming confirms on the PR.
- **A8** Every item ships its own `w` frames (MetroCity `w` blocks; glasses mirrored as their own key), so nothing relies
  on the `w`→`e` flip.
- **A9** `--no-map` packs give the new item keys the generic grey avatar placeholder; harmless because no look wears an
  item before GAME-018. `placeholders.mjs` is not changed.
- **A10** No pre-existing frame is re-cut; the atlas layout shifts, but per-frame digests stay equal (fixture).
  Imersa sheets are absent; their frames come from the committed atlas via `--keep-atlas`.
- **A11** Hotspots: no other GAME ticket is IN_PROGRESS/REVIEW/DONE (work/backlog.md:237-259). GAME-017, -018, -019,
  -021 build on `BUNDLED_ITEMS`, `itemKeys` and the trim keys.
- **A12** The diff exceeds the ~400-line guide (generated JSON/PNGs, keys.json entries, fixture, tests); one PR,
  as for GAME-005..011.

## Blocking questions
None.

## Split proposal
None (one PR; see A12).
