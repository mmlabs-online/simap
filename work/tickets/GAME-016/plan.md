Status: READY

# Plan — GAME-016: Starter wardrobe art

> **Revision 2 (2026-12-04).** Attempt 1 (continued) stopped before any art (impl-log "STOP: the `w` fallback does not
> mirror a wide hat into x5-23"): the dx probe showed the flipped 19 px `e` hat in `w` at `dx = 8` (x8-26), not x5-23,
> because the grouped branch (`src/lib/sprites/character.ts:239-241`) mirrors only when the **body** is flipped, and
> MetroCity bodies have their own `w` frames. Ming chose **option 2** (ticket.md *Notes / answers from Ming*,
> 2026-12-04): a one-line `character.ts` change so a flipped grouped layer is mirrored by its own width. Changed in this
> revision: `character.ts` + `character.test.ts` added to the file list (new test, updated "a w override wins"); the
> hats' `w` expectations and pixel tests use the corrected placement (x5-23 / x5-22); `TRIM_CUT` is now a per-column
> rule using the lower cap top (step 6); A8 rewritten, A13 added (renderer change approved by Ming). Unchanged: hats ship
> `s`, `e`, `n` only (own `w` frames would need anchor support for grouped layers, out of scope); hat boxes (`e` visor:
> peaked x8-26, baseball x9-26 in a box starting at x8; s/n inside `HEAD_BOX`); the starter set; key counts (138 new,
> 387 total); the corrected Suit mapping. Steps 1-2 are done, the 249-key fixture is committed; work continues with the
> renderer fix (step 2a), then step 3.
>
> **Revision 1 (2026-12-04).** Attempt 1 stopped at step 5 (impl-log `## Attempt 1`): both caps' own MetroCity `w`
> blocks draw the visor left of `HEAD_BOX` x (x5-7). Grouped layers are placed at the head origin, so those pixels
> cannot be placed without a `character.ts` change. Decision (option 1): hats ship `s`, `e`, `n` only; `w` uses the
> existing mirrored-`e` fallback (VIS-07: own `w` optional). The mirrored 19-/18-wide `e` frame lands at x5-23 / x5-22,
> which matches MetroCity's own `w` drawing (impl-log). No `character.ts` change (superseded by Revision 2: the premise
> was wrong without it). Changed: A8 (now for Ming), `itemKeys`
> (headwear 3 dirs), the hat `flip` expectation, the headwear sheet and contact-sheet expectations, key counts.
> Also corrected: the `v2/Suit.png` source mapping (each 32 px band holds a hat in rows 1-16 and an outfit body below;
> see A1 and step 3). The T1 fixture `scripts/sprites/fixtures/atlas-before-game-016.json` (249 keys) is already
> committed; steps 1-2 are done and the work continues from step 3.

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
| 1 | Each item has all required frames or valid fallbacks. | `scripts/sprites/wardrobe.test.ts` › "every bundled item has all its keys in the committed atlas and the registry" (ticket unit test: key completeness per item, via `itemKeys` from `@/lib/sprites/wardrobe`); › "every item resolves to its own frame in every pose and direction, nothing missing" (resolveCharacter over stand, walk.0..3, sit, type.0/1, trans, blink × s/e/n/w × several looks: `missing` is `[]` and the item slot's op key is the item's own key, unflipped, except headwear in `w`, which is the item's own `e` key flipped at `dx = 24 - frame.w`, Revisions 1-2); `src/lib/sprites/character.test.ts` › "a flipped wide head layer on an unflipped body mirrors by its own width" (Revision 2); › "outfit seated/trans frames have the size and anchor of the base shirt frame of the same pose" (so the fallback-free seated art lines up with the lowered body). |
| 2 | Brimmed hats draw trimmed hair. | `wardrobe.test.ts` › "every trim-mode hat draws `avatar.hair.<s>.trim.<d>` for every hair style, pose and direction"; › "no hair pokes out above a trim hat" and › "trim clears hair only under or above the hat (no bare scalp)" (pixel tests on the composited ops); `src/lib/sprites/wardrobe.test.ts` › "both brimmed caps have hairMode trim". |
| 3 | Ming approved the contact sheet. | Not reviewer-verifiable (D132). Reviewer checks that `work/tickets/GAME-016/contact-wardrobe.png` and `contact-wardrobe-1x.png` exist, were rendered from the committed atlas with the commands in impl-log, and show every item (hats on all 7 hair styles; the hat in the `w` rows is the mirrored `e` frame, visor to the left of the head at x5-7). Ming approves them on the PR before merge (see *Ming verification*). |
| T1 | (orchestrator) Every pre-existing frame is unchanged; atlas packed only with `--keep-atlas`. | `committed-atlas.test.ts` › "every pre-GAME-016 frame is unchanged" (fixture `atlas-before-game-016.json`, all 249 base keys, already committed) and › "pack --keep-atlas over the committed atlas reproduces office.png and office.json byte for byte" (existing). |
| — | Checks | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` green. DB checks n/a (no schema change). |

## Ming verification after merge
- **Before merge, on the PR (AC 3):** Ming opens `work/tickets/GAME-016/contact-wardrobe.png` (2x; rows = look ×
  direction, columns stand | walk.0..3 | sit | type.1 | blink) and `contact-wardrobe-1x.png` (same at 1x, map zoom), and
  approves or asks for changes. The implementer cannot tick AC 3; the PR stays open for this.
- Ticket test plan "Manual: preview each item on several looks": covered by the sheets (each outfit and glasses on two
  skins/shirt colours, each hat on all 7 hair styles). No item is wearable in the app until GAME-018, so there is no in-app
  check here.
- Answers to the assumptions marked "for Ming" (A1, A2, A5–A8). A8 (Revisions 1-2): hats facing west are the mirrored
  east frame, placed by the new renderer rule (A13); Ming checks the `w` rows of the sheet (visor in front, left of the
  face, dome over the head).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/wardrobe.ts` (new, pure lib) | Bundled item metadata, the interim format GAME-017 seeds from: `type WardrobeSlot = "top" \| "outfit" \| "headwear" \| "face"`; `type BundledItem = { id; slot; name; recolourable: boolean; hairMode?: HairMode; source: "metrocity" \| "in-house" }` (`HairMode` type-imported from `./character`); `BUNDLED_ITEMS` (A1 set); `itemKeyPrefix(item)` (`top`/`outfit` → `avatar.top.<id>`, `headwear` → `avatar.headwear.<id>`, `face` → `avatar.face.<id>`); `itemKeys(item)` (outfit/top: `stand.<d>`, `walk.<d>.0..3`, `sit.<d>`, `type.<d>.1`, `trans.<d>` for s/e/n/w; headwear: `<d>` for s/e/n only, `w` = mirrored `e` (A8, Revision 1); face: `<d>` for s/e/n/w); `hairModeOf(id)`. No `src/server` import (R1). | VIS-06 "headwear (with its hair mode)", ticket "headwear hair modes set"; one source for tests, the contact sheet and GAME-017 | No |
| `src/lib/sprites/wardrobe.test.ts` (new) | Metadata invariants (tests below). | R5 | No (low: `*.test.ts`) |
| `src/lib/sprites/character.ts` (Revision 2, approved by Ming, A13) | Grouped branch, line 240 only: `dx = headAt.flipped \|\| flip ? tile - headAt.x - frame.w : headAt.x;` (was `headAt.flipped ? …`). Effect: a grouped layer flipped by the `w`→mirrored-`e` fallback (`perDir`, character.ts:88-95) on a body with its own `w` frame is mirrored by its own width. Confirmed against the code: every committed body frame has head x 8 (anchor x 0 + `HEAD_BOX` x 8; `HEAD_OFFSET` dx and `SIT_DX` are 0, metrocity.mjs:34-63, 159; all 28 `head` entries in `public/sprites/office.json` start with 8), so `32 - 8 - w = 24 - w` = the head-box mirror `8 + 16 - w`: a 16-wide layer stays at 8, the 19-wide hat goes to 5 (x5-23), the 18-wide-content baseball cap's pixels land at x5-22. The body-flipped case (`headAt.flipped`) is unchanged. Optionally extend the comment at line 37 / above line 239 by one line; no other change. | Ming option 2: wide hats keep their visor in `w` | No |
| `src/lib/sprites/character.test.ts` (Revision 2) | "a w override wins" (152-161): hair `e` w 12 flipped on the own `w` body (head x 4+3 = 7) now expects `dx: 32 - 7 - 12 = 13` (was 7); update the line-160 expectation only, keep the body expectation. New case after it, "a flipped wide head layer on an unflipped body mirrors by its own width": own `avatar.body.stand.w` and `.e` (anchor `[0, 0]`, w 32, head `[8, 1]`), `avatar.head.w`/`.e` (w 16) and `avatar.headwear.<id>.e` (w 19), look with that headwear: in `e` the hat op is `{ flip: false, dx: 8, dy: 1 }`; in `w` it is `{ key: "avatar.headwear.<id>.e", flip: true, dx: 5, dy: 1 }` (x5-23), and the 16-wide head op in `w` stays `dx: 8`. | R5 (renderer change pinned) | No (low) |
| `scripts/sprites/wardrobe.mjs` (new generator, Node built-ins only, JSDoc-typed like `metrocity.mjs`) | Single home of the wardrobe art constants. Imports (never edits) the exported MetroCity constants: `DIRS`, `DIR_COLUMNS`, `STAND_SRC`, `WALK_SRC`, `HEAD_BOX`, `NECK_Y`, `HEAD_OFFSET`, `LEG_CUT`, `SIT_DROP`, `SIT_DX`, `SIT_LIFT`, `SIT_GRIDS`, `TYPE_GRIDS`, `TRANS_CUT`, `TRANS_DROP`, `TRANS_LIFT`, `PAINT_PALETTE`, `mirrorPaint`, `BLINK_GRIDS`, `HAIR_STYLE_IDS`, `deriveSpecs`. Exports: `V2_SOURCES` (`assets/art/sources/metrocity/v2/Suit.png`, `Suit1.png`); `OUTFITS` `{ id: { src, row, map, paint, hatClear? } }` (`row` = source band; `hatClear` = per-direction rects clearing the band's hat part so only the body is kept, Revision 1; strict colour map per outfit; `paint` = per-item override of the `PAINT_PALETTE` letters `1-4`, `a-c` and, for fixed-colour outfits, `l/m/d`, so the GAME-006 sit/type grids paint that outfit's own leg, shoe and sleeve colours); `HATS` `{ id: { src, row, map, box } }` for dirs `s`, `e`, `n` only (`box` defaults to `HEAD_BOX`, per-direction override widening it to the right only: `e` box x8-26 for both caps (peaked content x8-26, baseball content x9-26 per impl-log), 19 wide; x and y never smaller than `HEAD_BOX`'s); `GLASSES` `{ id: { s, e, n } }` paint grids in head-box coordinates (`w = mirrorPaint(e)`), letters from a `FACE_PALETTE` of fixed colours; `TRIM_CUT[d]` (per-column clear rects in cell coordinates, Revision 2 rule in step 6) and optional `TRIM_GRIDS[style]?.[d]`; `ITEM_COLOURS[id]` (allowed fixed colours); `WARDROBE_KEYS` (sorted); `deriveSpecs()` and `spriteMapEntries()` like `metrocity.mjs`. `main()` writes `assets/art/derive/wardrobe-*.json` and merges a separate `wardrobe` source + entries into `sprite-map.json` (never touches `sources.derived`, which `metrocity.mjs` main overwrites, metrocity.mjs:491). | AC 1, AC 2; art "never by hand" (consult rec. 1), deterministic | No |
| `scripts/sprites/wardrobe.test.ts` (new) | Atlas, resolver, pixel and generator tests below. | AC 1, AC 2, drift | No (low) |
| `assets/art/derive/wardrobe-outfits.json`, `wardrobe-headwear.json`, `wardrobe-face.json`, `wardrobe-hair-trim.json` (generated) | Output of `node scripts/sprites/wardrobe.mjs`. | AC 1, AC 2 | No |
| `assets/art/derived/wardrobe-outfits.png`, `wardrobe-headwear.png`, `wardrobe-face.png`, `wardrobe-hair-trim.png` (generated by `pnpm sprites:derive`) | Outfits: columns stand, walk.0..3, sit, type.1, trans; rows = item × direction. Headwear: 3 direction columns (s, e, n) × item rows; face: 4 direction columns × item rows. Hair trim: 4 direction columns × `HAIR_STYLE_IDS` rows. Existing `metrocity-*.png` untouched. | AC 1, AC 2 | No |
| `assets/art/sprite-map.json` (generated) | New `wardrobe` source and the wardrobe entries; MetroCity entries unchanged. | VIS-03 "cut by sprite-map.json" | No |
| `src/lib/sprites/keys.json` | Register every `WARDROBE_KEYS` key with the shape of `avatar.shirt.trans.e` (keys.json:959-967): `group`/`layer` `avatar`, `dir: null`, `tiles: null`, `blocks: false`, `shadow: false`, `optional: true`. Added with a one-off script (command in impl-log); the registry test asserts the exact set. | Manifest keys must be registry keys (pack.mjs:123-127) | No |
| `public/sprites/office.png`, `office.json` | Rebuilt only by `pnpm sprites:pack --keep-atlas` (never plain pack over `public/sprites`, never `--force`). | Ship the art | No |
| `scripts/sprites/fixtures/atlas-before-game-016.json` (new, **already committed in Attempt 1**, 249 keys) | `frameDigest` record (`w, h, anchor, head?, tiles, blocks, source, sha`) of every key of the base atlas (`origin/feature/change-game-ui:public/sprites/office.{png,json}`), none excluded. Do not regenerate; command in impl-log Attempt 1, cite it in the test comment. | T1 | No |
| `scripts/sprites/committed-atlas.test.ts` | New test "every pre-GAME-016 frame is unchanged" mirroring 193-212 with the fixture's key count (249). | T1 | No (low) |
| `scripts/sprites/registry.test.ts` | Optional-key list (104-129): add `WARDROBE_KEYS` (import from `./wardrobe.mjs`); title gains GAME-016. | Registry change | No (low) |
| `scripts/sprites/pack.test.ts` | 174: warning count 18 → 18 + 4 (the four new `wardrobe-*` sheets are missing in the temp root); record in impl-log if it differs. | New map sheets | No (low) |
| `scripts/sprites/contact-sheet.mjs` | (a) `sampleLooks(manifest, items = [])`: `items` = `{ id, slot, hairMode? }[]`; a headwear look uses `hairMode` from `items` (default `"full"` for ids not in `items`, so the fixture behaviour stays); for a hat whose mode is not `full`, extra looks `hat-<id>-h<s>` on every other hair style (look `n` colours); for every top/outfit and face id a second look `<name>-b` on `base(1)` (other skin, hair and shirt colour). (b) `contactSheet({ …, items, looks, scale })`: `looks` = optional list of name prefixes; only matching looks are drawn. (c) `LABEL_CHARS` 12 → 24 (look names such as `hat-baseball-cap-h7.w` must not be cut). (d) CLI: `--looks <prefix,…>`, `--scale <1..8>` (default 4); `main()` imports `src/lib/sprites/wardrobe.ts` by the same computed URL as `character.ts` (193-197) and passes `BUNDLED_ITEMS`. | AC 2 visible on the sheet (consult §7: hats were always shown with `full` hair), AC 3 artefact, "several looks" | No |
| `scripts/sprites/contact-sheet.test.ts` | 121-140: hair-mode lookup, extra looks, prefix filter; 156: width with `LABEL_CHARS` 24. | Contact-sheet change | No (low) |
| Other tests reading `public/sprites/office.json` | Only if they fail on an avatar expectation that enumerates all `avatar.*` keys or hair keys (candidates: `hair-blink.test.ts`, `src/lib/sprites/character.test.ts`, `item-art.test.ts`). Never a non-avatar expectation. Each change listed in impl-log. | Intended atlas growth | No (low) |
| `docs/art/style-guide.md` | §5 (95-112): items ride the head anchor (headwear, face) or the body cell (outfits); hair modes; a head-anchored frame may extend right of the head box (e.g. an `e` visor) and is mirrored by its own width in `w` (`dx = 24 - w`), never left of the head origin (Revision 2). §7 Avatars row (150): add `avatar.top.<id>.{stand.<d>, walk.<d>.{0..3}, sit.<d>, type.<d>.1, trans.<d>}`, `avatar.headwear.<id>.{s,e,n}` (`w` mirrored), `avatar.face.<id>.<d>`; trim now shipped for every style. §8b: new subsection "Wardrobe (GAME-016)" after "Heads, blink and hair (GAME-007)": sources and rows, sheets, `TRIM_CUT` rule, per-item paint palette, colour rules (OQ-97), review commands. | VIS-03 "style guide §5 and §7 updated" | No (low) |
| `assets/art/CREDITS.md` | MetroCity row "Sprites derived": add the outfits (`v2/Suit.png` bands 1 and 3, `v2/Suit1.png` band 0), the two caps (`v2/Suit.png` bands 0 and 3) and "hair trim frames and glasses drawn in-house (GAME-016)". The note at 21-23: say the 2.0 sheets (`v2/`) are now used too. No `|` in cells (`credits.test.ts` parses the table; pack/author/URL/attribution unchanged). | D45 licence record | No |
| `work/tickets/GAME-016/contact-wardrobe.png`, `contact-wardrobe-1x.png` (new, committed) | Review copies of the contact sheet for Ming (`.cache/` is git-ignored). | AC 3, D132 | No (low) |
| `work/tickets/GAME-016/impl-log.md`, `ticket.md` (Handoff) | Measurements (row contents, hat boxes, brim rows, colours), commands, review image paths. | Workflow | No (low) |

Not changed (deliberately): `scripts/sprites/metrocity.mjs` and every `metrocity-*` derive file and sheet (no re-cut; the
GAME-005..011 fixtures keep passing), the rest of `src/lib/sprites/character.ts` (key resolution already handles
`avatar.top.<id>.<pose>` including `trans` via `poseSuffix`, `avatar.headwear.<id>.<d>`, `avatar.face.<id>.<d>` and
`avatar.hair.<s>.trim.<d>`, character.ts:85-145, 185-204; only line 240 changes, Revision 2), `avatar.ts`, `pixel-look.ts`, `placeholders.mjs` (A9), `template.mjs`, `derive.mjs`,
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
| `src/lib/sprites/character.test.ts` › "a flipped wide head layer on an unflipped body mirrors by its own width" (new, Revision 2): 19 px `avatar.headwear.<id>.e` → `e` dx 8 unflipped; `w` dx 5, flip true (x5-23); 16 px head stays dx 8 | Renderer change (A13) |
| `character.test.ts` › "a w override wins" (updated, Revision 2): flipped hair `e` (w 12) on own `w` body with head x 7 → `dx: 13` | Renderer change pinned |
| `src/lib/sprites/wardrobe.test.ts` › "ids are unique slugs `^[a-z][a-z0-9-]{1,31}$`; names are non-empty and at most 40 characters" | Stable ids for GAME-017 (A2) |
| `wardrobe.test.ts` (lib) › "every headwear item has a hairMode, no other slot has one; both brimmed caps are `trim`" | Ticket "headwear hair modes set", AC 2 |
| `wardrobe.test.ts` (lib) › "headwear and face items are not recolourable; the starter set has ≥ 1 recolourable outfit" | OQ-97 |
| `wardrobe.test.ts` (lib) › "itemKeyPrefix / itemKeys: outfit and top → `avatar.top.<id>` with 8 pose suffixes × 4 dirs (32 keys); headwear → s/e/n (3 keys, no `w`); face → 4 dirs (4 keys)" | Key naming matches character.ts; A8 |
| `scripts/sprites/wardrobe.test.ts` › "generator ids equal BUNDLED_ITEMS ids per slot (OUTFITS = outfit/top, HATS = headwear, GLASSES = face)" | Metadata ↔ art drift |
| `wardrobe.test.ts` › "WARDROBE_KEYS = ∪ itemKeys(BUNDLED_ITEMS) + `avatar.hair.<s>.trim.<d>` for every HAIR_STYLE_IDS style and dir (4 dirs)"; with the A1 set that is 3 outfits × 32 + 2 hats × 3 + 2 face × 4 + 7 styles × 4 = 96 + 6 + 8 + 28 = **138** keys (assert the computed count; record it in impl-log if the style count differs) | Drift |
| `wardrobe.test.ts` › "every bundled item has all its keys in the committed atlas and the registry (optional, layer avatar, map source `wardrobe`, scale 1, ≤ 32×32)" | AC 1 (ticket unit test) |
| `wardrobe.test.ts` › "every item resolves to its own frame in every pose and direction, nothing missing" — looks: style 1..7 × 2 skins; poses stand, walk.0..3 (via `walkKeyFrame`), sit, type.0, type.1, trans, sit+blink; dirs s/e/n/w; outfit worn as `top: { item: id, colour }`, headwear with its `hairModeOf`, face; asserts `missing === []`, the slot's op key is `${itemKeyPrefix}.<pose suffix>` (type.0 → sit), `flip === false`; **exception (Revisions 1-2):** a headwear op in `w` is `avatar.headwear.<id>.e` with `flip === true` and `dx === 24 - w` (= 5 for both 19-wide caps; no `avatar.headwear.<id>.w` key exists); every other grouped op keeps `dx === 8` | AC 1, A8, A13 |
| `wardrobe.test.ts` › "outfit stand/walk frames are 32×32 with the base shirt anchor; sit, type.1 and trans frames have the w/h/anchor of `avatar.shirt.<same pose>`" | AC 1 seated art lines up with the lowered body |
| `wardrobe.test.ts` › "every trim-mode hat draws `avatar.hair.<s>.trim.<d>` for every hair style, pose and direction (the hair op unflipped, own `w`), and a `headwear` op above it (in `w`: `avatar.headwear.<id>.e`, flipped, dx 5)" | AC 2 |
| `wardrobe.test.ts` › "no hair pokes out above a trim hat": for every trim hat × style × dir (s/e/n/w; in `w` the hat op is the flipped `e` frame at the dx the resolver returns, 5, composited mirrored), composite the hair and headwear ops from `resolveCharacter` at their `dx/dy` (never a hand-computed dx); for every cell column, no opaque trim-hair pixel lies above the hat's topmost opaque pixel in that column, and in columns without hat pixels none lies above the hat's top row | AC 2 (the visual defect trim exists for) |
| `wardrobe.test.ts` › "trim clears hair only under or above the hat (no bare scalp)": every pixel opaque in `avatar.hair.<s>.<d>` but transparent in `.trim.<d>` is covered by an opaque pixel of every trim hat (in `w`: the mirrored `e` frame as composited at dx 5) or lies above that hat's top in its column; pixels painted by `TRIM_GRIDS` are inside their grid rect | AC 2 (no gap), trim ⊆ full hair |
| `wardrobe.test.ts` › "the mirrored `e` hat in `w` covers the source `w` block's columns": per cap, the opaque x-range of the composited `w` hat op equals the source `w` block's measured range (peaked x5-23, baseball x5-22, impl-log) | A8 placement (the defect the probe found) |
| `wardrobe.test.ts` › "hat cuts are not clipped: for s, e and n, every opaque source pixel of the hat part (rows 1-16) of the band's cell lies inside the hat's rect; the rect starts at HEAD_BOX x/y" (grouped layers are placed at the head origin, character.ts:239-241); the source `w` block is not cut (A8) | Hat art complete |
| `wardrobe.test.ts` › "colours: recolourable outfits hold ≥ 2 index tones plus only their ITEM_COLOURS and the outline; fixed-colour outfits, hats and glasses hold no index colour; trim frames hold only index colours and the outline" | OQ-97, VIS-03 index mapping |
| `wardrobe.test.ts` › "glasses: the s and e frames have opaque pixels inside the BLINK_GRIDS eye rect of their direction; the n frame is non-empty; w equals e mirrored" | Face art placement (A5) |
| `wardrobe.test.ts` › "generator output equals the committed wardrobe derive files and the sprite-map `wardrobe` source and entries" | Drift |
| `committed-atlas.test.ts` › "every pre-GAME-016 frame is unchanged" | T1 |
| `registry.test.ts` › optional-key list (extended with WARDROBE_KEYS) | Registry |
| `committed-atlas.test.ts` › frame count after repack = 249 + `WARDROBE_KEYS.length` (387 with the A1 set), if the file has a count assertion; else recorded in impl-log | Repack |
| `contact-sheet.test.ts` › sampleLooks: "a headwear id in items uses its hairMode and gets one look per hair style when not full; top and face ids get a second `-b` look; ids not in items keep hairMode full" | AC 2/3 review sheet |
| `contact-sheet.test.ts` › "contactSheet with `looks` prefixes draws only matching looks; `scale` sets the cell size"; width test with LABEL_CHARS 24 | Contact-sheet change |
| `pack.test.ts` › placeholders-only warning count updated | Pack |

## Approach
1. **Base snapshot and fixture. DONE in Attempt 1** (impl-log): `scripts/sprites/fixtures/atlas-before-game-016.json`
   is committed with 249 keys. Do not regenerate it; keep `.cache/sprites/base-016/` (recreate with `git show
   origin/feature/change-game-ui:public/sprites/office.{png,json}` if the cache was cleared).
2. **Inspect sources. DONE in Attempt 1** (impl-log "Measurements"). Each 32 px band of `v2/Suit.png` holds a hat in
   rows 1-16 and an outfit body below (rows 17/18-30), in one cell: band 0 = navy peaked cap + navy uniform; band 1 =
   red helmet-like hat + red uniform; band 2 = blue uniform, no hat; band 3 = orange baseball cap + orange uniform.
   `v2/Suit1.png` = one outfit in 5 colours, band 0 white/black.
2a. **Renderer fix first (Revision 2, A13; start here).** Change `character.ts:240` and `character.test.ts` as in the file list;
   run `pnpm test src/lib/sprites` and confirm only "a w override wins" changed expectation (any other failing test:
   stop and record). Every existing avatar test over the committed atlas (`hair-blink`, `seated`, `contact-sheet`)
   must stay green unchanged, since no committed grouped layer is flipped today.
3. **Choose the set** (A1, corrected mapping; work continues here). Hats are cut from the hat part (rows 1-16, within
   the hat's box) of a band; outfits from the body part of a band, with the hat part cleared (rows above the outfit's
   own head/neck must come out transparent, so the base head and hair show; impl-log measured one clear rect
   `[0, 0, 32, 17]` for every used band, direction and frame). Mapping:
   `peaked-cap` = Suit band 0 hat; `baseball-cap` = Suit band 3 hat; `uniform-red` = Suit band 1 body; `uniform-orange`
   = Suit band 3 body; `casual` = Suit1 band 0 body. Check each body is a complete outfit (shirt, legs and shoes; the
   base shirt layer is replaced, not layered, character.ts:191-193). A body that is not a full outfit is dropped and
   recorded, not composited; at least one recolourable outfit must remain, else stop and record.
4. **Outfits** (`wardrobe-outfits`). Per outfit and direction, like the base shirt in `metrocity.mjs` (316-331,
   373-405): stand/walk cells from `DIR_COLUMNS[d] + [STAND_SRC, ...WALK_SRC]` of the outfit's band, first clearing
   the band's hat part (`hatClear`, step 3), with a strict `map`; sit and type.1 from
   the stand cell with `LEG_CUT[d]` clears, the `SIT_DROP` shift, the map, `paint(SIT_GRIDS[d])` and for type.1
   `paint(TYPE_GRIDS.shirt[d])`, each with the outfit's palette (`{ ...PAINT_PALETTE, ...OUTFITS[id].paint }`, so jeans
   and shoe letters become the outfit's own leg and shoe colours); trans from the stand cell with `TRANS_CUT[d]` and the
   `TRANS_DROP` shift. Sprite-map entries copy the base shirt geometry (`anchor [0, SIT_LIFT[d]]` for sit/type,
   `[0, TRANS_LIFT[d]]` for trans; no `head` field, pack.mjs rejects it off body frames). Recolourable outfit: the
   shirt shades map to `light/mid/dark` (as `SHIRT_MAP`), legs and shoes fixed; fixed-colour outfits map every colour
   to itself (dark edge → outline), no index colour.
5. **Hats** (`wardrobe-headwear`, Revisions 1-2). Per hat and direction **`s`, `e`, `n` only**: the source cell of that
   direction block, `keepRects([box])`, strict fixed-colour map; sprite-map rect `[r*32 + BX, i*32 + BY, w, h]`
   (`r` = 0..2 for s/e/n), anchor `[-BX, -BY]` (same placement as hair, metrocity.mjs:470-474). `box` = `HEAD_BOX`
   for `s` and `n` (measured inside it: peaked s x8-23 / n x8-23, baseball s/n x9-22); `e` box x8-26 (19 wide, `BX` = 8
   so the frame starts at the head origin) for both caps. No `w` frame is cut: MetroCity's own `w` visor (x5-7) lies
   left of `BX` and a grouped frame cannot start left of the head origin (own `w` hat frames would need anchor support
   for grouped layers: out of scope, follow-up). In `w` the resolver flips `e` and, with step 2a, places it at
   `dx = 32 - 8 - 19 = 5`: peaked x5-23, baseball pixels x5-22, which equal the source `w` block's ranges (impl-log).
   Record the composited `w` ranges in impl-log. Pixels left of `BX` or above `BY` in `s`, `e` or `n` cannot be placed:
   if any, stop and record.
6. **Hair trim** (`wardrobe-hair-trim`). Take each style's full-hair cell from `deriveSpecs()["metrocity-hair.json"]`
   (same src, rect, `keepRects`, map), append `clear` of `TRIM_CUT[d]` and the optional `TRIM_GRIDS[style][d]` paint
   (index letters and `o` only), for all 4 directions. Sprite-map geometry = the full hair key's.
   **`TRIM_CUT[d]` rule (Revision 2, per column; replaces "the hair above the caps' lower edge outside the caps"):**
   for each column x of the hair box (x8-23, cell coordinates), clear rows `BY .. top_d(x) - 1`, where `top_d(x)` is
   the **lower** (larger y) of the two caps' topmost opaque rows in that column as composited in direction `d`; a cap
   with no pixel in column x contributes its overall top row in `d`. For `s`, `e`, `n` the tops come from the cut
   frames; for `w` they come from the mirrored `e` frame as placed at dx 5 (`x_w = 31 - x_e`), **not** from the source
   `w` block. Store `TRIM_CUT[d]` as one-column rects (adjacent equal columns may be merged), cell coordinates, the
   same for all styles (keys carry no hat id, A3). Why it holds for both caps: above the lower top nothing can poke
   out of either cap; between the higher cap's top and the lower top, the kept hair is covered by the higher cap only
   if that cap is opaque down to the lower top in that column, which the "no bare scalp" test checks. Where a cap has a
   transparent pixel in that band (thin visor rows, the dome edge), fix it with `TRIM_GRIDS` for that style and
   direction, or stop and record (A3). Record the per-direction `top_d` table in impl-log.
   **Styles 2 and 4** (medium bob, spiky short; metrocity.mjs:64-69) are the styles to check by hand (orchestrator
   note; the committed impl-log does not record the details, so verify): side hair of style 2 that hangs beside the
   cap, below its top, must be kept (the per-column rule never cuts below `top_d(x)`); hair of style 4 above the caps
   is cut, so its trim may keep little hair (an empty frame in some direction is allowed, A4). Record per style and direction the number of cleared pixels and look at both on the 1x sheet.
6a. A very short style may end up with an empty trim frame; that is allowed (A4). If no single trim set can satisfy
   both caps, stop and record (A3).
7. **Glasses** (`wardrobe-face`, Claude-drawn, D132). Paint grids on a cleared head-box cell (`src` = the body sheet,
   `clear` the cell, then `paint`); s and e over the eye rows measured by GAME-007 (`BLINK_GRIDS` rects), n = temple
   arm stubs at ear height, `w = mirrorPaint(e)`. Two styles (A1); fixed colours (OQ-97).
8. **Generate**: `node scripts/sprites/wardrobe.mjs && pnpm sprites:derive && pnpm format`; add the keys to `keys.json`
   (one-off script, recorded).
9. **Repack**: `pnpm sprites:pack --keep-atlas` only; never plain pack over `public/sprites/*`, never `--force`. If the
   guard refuses, stop and record. Expect 249 + `WARDROBE_KEYS.length` frames (387 with the A1 set).
10. **Tests** (table), then `pnpm test`. Update only avatar expectations broken by the new keys (list each in impl-log);
    a failing non-avatar expectation is a regression: fix the code, not the test.
11. **Review sheets**: `pnpm sprites:contact --looks top-,hat-,face- --scale 2 --out
    work/tickets/GAME-016/contact-wardrobe.png` and the same with `--scale 1 --out
    work/tickets/GAME-016/contact-wardrobe-1x.png`. Open them; check: caps sit on the head on walk bob, sit, type and
    trans, including the `w` rows (mirrored `e` hat at x5-23, visor in front of the face on the left, dome centred on
    the head, not shifted 3 px right as in the probe); trim hair shows under the brim with no
    poke-through and no bald band on every style; outfit sit/type/trans
    line up with the lowered body; the recolourable outfit takes both sample shirt colours; glasses on the eyes in
    s/e/w and blink. Iterate steps 3–11 before hand-off. AC 3 stays open for Ming.
12. **Docs**: style guide §5, §7, §8b; CREDITS.md.
13. **Checks**: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 `wardrobe.ts` is pure lib (type import from `./character` only); the `character.ts` change stays pure lib (no
new import); `scripts/` tests import `@/lib/sprites/*` as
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
  - outfits (slot `outfit`, keyed `avatar.top.<id>`): `uniform-red` (Suit band 1 body, fixed colours),
    `uniform-orange` (Suit band 3 body, fixed), `casual` (Suit1 band 0 body, recolourable by the shirt colour);
  - headwear: `peaked-cap` (Suit band 0 hat, navy) and `baseball-cap` (Suit band 3 hat, orange), both
    `hairMode: "trim"`, fixed colours;
  - face: `glasses` (dark frame, clear lens) and `sunglasses` (dark lens), Claude-drawn.
  Mapping corrected in Revision 1 from the measured bands (impl-log Attempt 1): each Suit band is hat (rows 1-16) +
  outfit body; band 2 has no hat. Default display names follow the measured colours. No other v1 `Outfit*.png` and no
  more Suit1 colours (they are the same outfit, covered by recolouring). A `hidden` or `full` hat is not part of this
  set. **Possible extras for Ming, not in scope:** band 0's navy uniform (outfit), band 1's red helmet-like hat
  (headwear, hair mode would be `hidden`), band 2's blue uniform (outfit). Each would be a follow-up ticket.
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
- **A8 (for Ming, Revisions 1-2) Hats facing west are the mirrored east frame.** Hats ship `s`, `e`, `n` only; in `w`
  character.ts's existing fallback draws the `e` frame flipped (VIS-07: "`w` mirrored … Optional: `w` overrides"),
  placed by the A13 rule at x5-23 / x5-22, the same columns as MetroCity's own `w` drawing. Reason for no own `w`:
  the source `w` visor sits left of the head origin (x5-7), where a grouped frame cannot start without anchor support
  in `character.ts` (impl-log option 3, out of scope). Any left/right asymmetry of the source cap's shading is lost
  in `w`. Outfits keep their own `w` frames (MetroCity `w` blocks), the trim hair keeps
  its own `w` (from the hair's `w` block), and glasses keep `w` as their own key (`mirrorPaint(e)`). If Ming wants true
  `w` hat frames, that is a follow-up: honour the frame anchor for grouped layers in `character.ts`, then add the keys.
- **A9** `--no-map` packs give the new item keys the generic grey avatar placeholder; harmless because no look wears an
  item before GAME-018. `placeholders.mjs` is not changed.
- **A10** No pre-existing frame is re-cut; the atlas layout shifts, but per-frame digests stay equal (fixture, 249 keys,
  committed in Attempt 1).
  Imersa sheets are absent; their frames come from the committed atlas via `--keep-atlas`.
- **A11** Hotspots: no other GAME ticket is IN_PROGRESS/REVIEW/DONE (work/backlog.md:237-259). GAME-017, -018, -019,
  -021 build on `BUNDLED_ITEMS`, `itemKeys` and the trim keys.
- **A13 (Revision 2, approved by Ming 2026-12-04, ticket.md *Notes / answers from Ming*: "option 2 (one-line
  `character.ts` change: a flipped grouped layer is mirrored by its own width, so wide hats keep their visor in `w`)")
  Renderer change.** `character.ts:240` becomes `dx = headAt.flipped || flip ? tile - headAt.x - frame.w : headAt.x`.
  It changes only "flipped grouped layer on an unflipped body"; no committed grouped layer is in that case today (hair,
  heads have own `w` keys; glasses get their own `w`), so no committed render moves except the new hats. The rule
  mirrors about the cell centre; it equals the head-box mirror because every committed body has head x 8. A future
  body with head x ≠ 8 would shift such a layer by `2 * (8 - x)`; that, and anchor support for own `w` hat frames,
  are follow-ups, not this ticket. Pinned by the updated "a w override wins" (dx 7 → 13) and the new wide-hat case.
- **A12** The diff exceeds the ~400-line guide (generated JSON/PNGs, keys.json entries, fixture, tests); one PR,
  as for GAME-005..011.

## Blocking questions
None.

## Split proposal
None (one PR; see A12).
