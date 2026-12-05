Status: READY

# Plan — GAME-007: Draw heads, blink and hair styles

Track: GAME (D142). Branch `ticket/GAME-007` from `origin/feature/change-game-ui`; diff and PR base
`origin/feature/change-game-ui` (GAME-001..006 merged). One PR (orchestrator instruction).

## Scope summary
- Spec VIS-02 (docs/spec-v1.md:1296): "`blink` | 4 (head layer) | 1 | Eyes closed about 150 ms every few seconds,
  random per character". 1298-1299: "Present at a desk-and-chair seat = `type` with blink … Chair-only seat = `sit` with
  blink … Desk-only seat = `stand` with blink".
- Spec VIS-03 (docs/spec-v1.md:1313-1317): "Claude draws the missing frames in MetroCity's style: … `blink`, side or back
  hair frames where missing … Default tool: pixel grids in code … Ming reviews every sheet before it ships (D138)."
  1318-1319: "At least 6 built-in hair styles (today 3) (D136). Stored styles 1–3 map to three of them, so existing looks
  keep a style."
- D136: "Admins set up … the hair styles offered (more built-in styles than today's 3)". D142: GAME branch rules.
  D143: "the reference look moves to a new `pixel_look_v2` column instead of widening `members_pixel_look_check`" (so
  styles 4+ are not made selectable here).
- Style guide §5 (docs/art/style-guide.md:93-104), §7 Avatars row (146: `avatar.head.<d>`, `avatar.head.blink.<d>`;
  `avatar.hair.{1..3}.<d>`), §8b derive/`paint` (217-236), MetroCity (249-258), Seated (260-272); template head rows
  `<d>`, `blink.<d>` (210-211).
- GAME-005/006 constants reused unchanged (scripts/sprites/metrocity.mjs:18-65): `DIR_COLUMNS {s:0,e:6,n:12,w:18}` (the
  `w` cut is MetroCity's own block), `STAND_SRC 0`, `SKIN_ROW 0`, `HEAD_BOX [8,1,16,18]`, `NECK_Y {s:18,e:19,n:19,w:19}`,
  `HAIR_ROWS {1:3, 2:7, 3:5}`, `SKIN_MAP`, `HAIR_MAP` (strict), `PAINT_PALETTE`, `mirrorPaint`, `paintStep`; head/hair
  anchor `[-8,-1]`; hair is one frame per style and direction placed by the body `head` field (stand, walk bob, sit).
- Ticket: head per direction + `blink` head frame per direction; ≥ 6 built-in hair styles from MetroCity (side/back
  frames drawn where missing); stored styles 1–3 map to three of them. Out: `trim` hair variants (GAME-016).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Every hair style has frames for all directions used by stand, walk and sit. | `hair-blink.test.ts` › "every hair style resolves its own avatar.hair.<s>.<d> for stand, walk.0..3, sit and type.1 in all 4 directions, unflipped, nothing missing" (committed manifest); `metrocity.test.ts` › "METROCITY_KEYS = GAME-006 keys + head.blink.<d> + hair.<s>.<d> for every style in HAIR_ROWS (≥ 6 styles)"; `committed-atlas.test.ts` › "every MetroCity key is a map frame …" and › "MetroCity layers use only the index colours …" (both now cover the new keys); `registry.test.ts` › optional-key list. |
| 2 | Blink frames exist for every direction. | `hair-blink.test.ts` › "with pose.blink the head resolves to avatar.head.blink.<d> in all 4 directions, unflipped", › "blink.s/e/w: same size and anchor as head.<d>, no eye white, differs only inside the BLINK_GRIDS rect", › "blink.n is pixel-identical to head.n". |
| 3 | Existing looks with style 1–3 still show a hair style. | `hair-blink.test.ts` › "stored styles 1–3 are unchanged: avatarFor / derived looks stay in 1..3, isPixelLook rejects 4, and styles 1–3 resolve to avatar.hair.<1..3>.<d>"; `committed-atlas.test.ts` › "every pre-GAME-007 frame is unchanged" (new fixture: the `avatar.hair.{1,2,3}.*` and `avatar.head.<d>` pixels are frozen); `metrocity.test.ts` › "HAIR_ROWS keeps 1:3, 2:7, 3:5 and the style 1–3 hair cells use HAIR_MAP unchanged". |
| 4 | Ming approved the contact sheet. | Not reviewer-verifiable; stays open (see *Ming verification*). Reviewer checks impl-log names `.cache/sprites/contact.png`, `.cache/sprites/contact-before.png`, `.cache/sprites/hairs-all.png`, the chosen rows and the commands. |
| T1 | (orchestrator) Every pre-existing frame is pixel-identical (this ticket re-cuts none). | `committed-atlas.test.ts` › "every pre-GAME-007 frame is unchanged" (all 218 base keys), plus the GAME-005/006 fixture tests unchanged; › "pack --keep-atlas over the committed atlas reproduces office.png and office.json byte for byte". |
| — | Checks | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` green. DB checks n/a (no schema change). |

## Ming verification after merge
- AC 4: Ming reviews `.cache/sprites/contact.png` (one sample look per hair style 1..N, rows s/e/n/w, columns stand |
  walk.0..3 | sit | type.1 | blink), `.cache/sprites/contact-before.png` (same sheet from the base atlas, shows that
  styles 1–3 did not move) and `.cache/sprites/hairs-all.png` (all 8 `Hairs.png` rows at 4x, the selection basis). None
  are committed; the implementer regenerates them with the commands in impl-log.
- Ticket test plan "Manual: room with several looks": Ming opens a room with several present members (different
  `sub`s, so styles 1–3) and checks hair and blink at room zoom (blink about 150 ms, VIS-02).
- Answers to the assumptions marked "for Ming" (A1–A6).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/sprites/metrocity.mjs` | (a) `HAIR_ROWS` (65) grows to ≥ 6 entries: `1:3, 2:7, 3:5` unchanged, `4..N` = chosen `Hairs.png` rows (doc comment names each style neutrally, e.g. "4 spiky short"). Export `HAIR_STYLE_IDS = Object.keys(HAIR_ROWS).map(Number)` and use it instead of the three `[1, 2, 3]` loops (226, 277, 367); the hair sheet size (324) becomes `[4*CELL, HAIR_STYLE_IDS.length*CELL]`, sheet row `i` = index in `HAIR_STYLE_IDS` (styles 1–3 keep rows 0–2). (b) `HAIR_ROW_MAP: Record<row, map>`: extra strict colour mappings for the new rows only; the cell map is `{ ...HAIR_MAP, ...HAIR_ROW_MAP[row] }` for styles 4+, exactly `HAIR_MAP` for styles 1–3 (`HAIR_MAP` entries never edited). (c) optional `HAIR_GRIDS[style]?.[d]` paint grids appended as `paintStep` after the map, only where a side/back frame is weak (A3). (d) Blink: `BLINK_GRIDS {s, e, n: null, w}` (eye-closing grids in head-cell coordinates, letters from `PAINT_PALETTE`: skin index `l`/`m`/`d` and `o`; never literal hexes); `w = mirrorPaint(BLINK_GRIDS.e)` unless the measured `w` eye needs its own grid. The head spec gets a second row: cell `at [r*CELL, CELL]`, same `src`/`rect`/`keepRects`/`SKIN_MAP` steps as the head cell plus `paintStep(BLINK_GRIDS[d])` (no paint for `n`); sheet size (322) `[4*CELL, 2*CELL]`. (e) `spriteMapEntries`: `put("avatar.head.blink.<d>", "metrocity-head", [r*CELL+BX, CELL+BY, BW, NECK_Y[d]-BY], { anchor: [-BX, -BY] })`; hair entries over `HAIR_STYLE_IDS`. (f) `METROCITY_KEYS` += 4 blink keys + 4 per new style; export `BLINK_KEYS`. Update header comment. | AC 1, AC 2; single home of the MetroCity constants (GAME-005/006 pattern) | No |
| `assets/art/derive/metrocity-head.json`, `metrocity-hair.json` (generated) | Output of `node scripts/sprites/metrocity.mjs`. | AC 1, AC 2 | No |
| `assets/art/derived/metrocity-head.png`, `metrocity-hair.png` (generated by `pnpm sprites:derive`) | Head sheet 128×64 (row 1 = blink), hair sheet 128×(N·32). Existing rows byte-identical in content. | AC 1, AC 2 | No |
| `assets/art/sprite-map.json` (generated) | 4 blink entries + 4 per new style; existing entries unchanged. | VIS-03 "cut by sprite-map.json" | No |
| `src/lib/sprites/keys.json` (hand-maintained, as in GAME-005/006) | Add `avatar.head.blink.{e,n,s,w}` and `avatar.hair.<4..N>.{e,n,s,w}`, same shape as `avatar.head.e` (610-618): group/layer `avatar`, `dir: null`, `tiles: null`, `blocks: false`, `shadow: false`, `optional: true`. | The resolver requests them (character.ts:123-126, 182-185); manifest keys must be registry keys | No |
| `public/sprites/office.png`, `office.json` | Rebuilt only by `pnpm sprites:pack --keep-atlas`. | Ship the art | No |
| `scripts/sprites/fixtures/atlas-before-game-007.json` (new) | `w, h, anchor, head?, tiles, blocks, source, sha` (`frameDigest`) for every key of the base atlas (218 keys; none excluded). Generated once; command in impl-log and test comment. | T1 | No |
| `scripts/sprites/committed-atlas.test.ts` | New GAME-007 fixture test (pattern of 112-135, no re-cut list); METROCITY_KEYS length (139) computed from the generator (`73 + 4 + 4 * (HAIR_STYLE_IDS.length - 3)`); blink keys sized like the head of their direction. | T1, AC 1, AC 2 | No |
| `scripts/sprites/hair-blink.test.ts` (new) | Tests below, on the committed atlas/manifest with `resolveCharacter` (`@/lib/sprites/character`), `avatarFor` (`@/lib/sprites/avatar`), `isPixelLook` (`@/lib/sprites/pixel-look`). | AC 1–3 | No |
| `scripts/sprites/metrocity.test.ts` | Update the count test (72-80) and add the generator tests below. | Drift guard, AC 1–3 | No |
| `scripts/sprites/registry.test.ts` | Optional-key list (103-120): add `avatar.head.blink.<d>` and `avatar.hair.<s>.<d>` for `s` in `HAIR_STYLE_IDS` > 3 (import from `metrocity.mjs`); rename "… VIS-01, GAME-005, GAME-006 and GAME-007 keys …". | Registry change | No |
| `scripts/sprites/contact-sheet.test.ts` | 120-124: `sampleLooks(committed)` styles = `HAIR_STYLE_IDS` (title "finds every hair style …"). | Manifest now has N styles | No |
| `scripts/sprites/pack.test.ts` | Placeholders test (340-345): loop over `HAIR_STYLE_IDS`; add: `avatar.head.blink.<d>` placeholders are empty like `head.<d>`. Warning count (173) stays 18 (no new derived sheet; if it changes, record why). | `--no-map` pack covers the new registry keys | No |
| Other tests reading `public/sprites/office.json` | Only if they fail on avatar expectations that encode "blink falls back to head" or the 3-style list (candidates: `src/lib/sprites/idle.test.ts`, `placement.test.ts` 902-910, `character.test.ts`, `small-world-scenes.test.ts`, `src/ui/portal/*.test.tsx`). Never a non-avatar expectation. | Intended behaviour change | No |
| `docs/art/style-guide.md` | §5 (97-102): blink = head-layer frame per direction (1 px closed lid, `n` = copy of the head); §7 row (146): `avatar.hair.{1..N}.<d>`; §8b MetroCity (255): hair rows for styles 1–N; new paragraph "Heads, blink and hair (GAME-007)" after "Seated frames": head sheet row 1 = blink, `BLINK_GRIDS`, `HAIR_ROW_MAP`/`HAIR_GRIDS`, the rule that styles keep their slot (1–3 never re-cut), styles 4+ not selectable until the v2 look, review commands. | VIS-03 "style guide §5 and §7 updated" | No |
| `assets/art/CREDITS.md` | MetroCity row "Sprites derived": add "blink drawn in-house over the MetroCity head; hair styles 4–N from `Hairs.png` rows … (GAME-007)". No `|` in cells. | Licence record accuracy (D45, D138) | No |
| `work/tickets/GAME-007/impl-log.md`, `ticket.md` (Handoff) | Measurements (eye pixels, row bboxes, colours), chosen rows, commands, review image paths. | Workflow | No |

Not changed (deliberately): `src/lib/sprites/avatar.ts` (ticket "Files" names it for the style mapping; the mapping is
the identity, so `avatarFor` `% 3`, `AvatarLook.style: 1|2|3`, `HAIR_STYLES` and `walkFrameKeys` stay; A2),
`src/lib/sprites/pixel-look.ts`, `character.ts` (already resolves `head.blink.<d>` and any `hair.<style>.<d>`;
`CharacterLook.style` is already `number`), `idle.ts`, `placeholders.mjs` (head keys already draw empty;
`avatar.hair.<digit>.<d>` already maps to legacy keys for any single-digit style), `contact-sheet.mjs` (one sample look
per style is automatic), `db/**`.

No file matches a High path in `.claude/loop.config.md`.

## Data model / migration
None. `PixelLook.style` stays `1|2|3` (`pixel-look.ts:4,21`), `members_pixel_look_check` unchanged (migration
`20261126140000`); styles 4+ are art keys only (A2).

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `hair-blink.test.ts` › "every hair style resolves its own avatar.hair.<s>.<d> for stand, walk.0..3, sit and type.1 in all 4 directions, unflipped, nothing missing" (styles = `HAIR_STYLE_IDS`, ≥ 6; `CharacterLook` with `style: s`) | AC 1 |
| `hair-blink.test.ts` › "with pose.blink the head resolves to avatar.head.blink.<d> in all 4 directions (sit, type, stand), unflipped" | AC 2, VIS-02 uses |
| `hair-blink.test.ts` › "blink.s/e/w: same w/h/anchor as head.<d>, no #ffffff pixel, head.<d> has eye white, every differing pixel lies inside the BLINK_GRIDS[d] rect" | AC 2: eyes closed, nothing else moves, 1 px lid |
| `hair-blink.test.ts` › "blink.n is pixel-identical to head.n" | AC 2 (`n` copy, A4) |
| `hair-blink.test.ts` › "stored styles 1–3 are unchanged: avatarFor over 200 subs and derivedChoice stay in 1..3, isPixelLook rejects style 4, and styles 1–3 resolve to avatar.hair.<1..3>.<d>" | AC 3, A2 guard |
| `hair-blink.test.ts` › "new hair styles fit the head box: the source frame-0 cell of every style ≥ 4 and direction has no opaque pixel outside HEAD_BOX, and the derived frame has ≥ 2 index tones" | No clipping (consult risk), tone ramp kept |
| `hair-blink.test.ts` › "hair styles are distinct: the s alpha masks of every pair of styles differ in ≥ 10 pixels" | ≥ 6 real styles (rows 3/4 near-duplicate risk); threshold may be tuned, recorded |
| `metrocity.test.ts` › "METROCITY_KEYS = GAME-006 keys + head.blink.<d> + hair.<s>.<d> for every style in HAIR_ROWS (≥ 6 styles)" (replaces the 73 test; asserts `HAIR_STYLE_IDS` is `1..N` contiguous, N ≥ 6) | AC 1, AC 2 key completeness (ticket unit test) |
| `metrocity.test.ts` › "HAIR_ROWS keeps 1:3, 2:7, 3:5 and the style 1–3 hair cells use HAIR_MAP unchanged; new rows are distinct and not 3/5/7" | AC 3 identity mapping |
| `metrocity.test.ts` › "blink cells = the head cell steps plus one paint step (none for n); w grid = mirrorPaint(e) unless overridden; grids use only PAINT_PALETTE letters, no `w`" | Blink authored by grid, tint-correct |
| `metrocity.test.ts` › "head and hair sprite-map rects: blink at sheet row 1, hair row i = index in HAIR_STYLE_IDS, anchor [-BX, -BY]" | Rects |
| `metrocity.test.ts` › "generator output equals the committed derive files and the sprite-map MetroCity entries" (existing) | Drift |
| `committed-atlas.test.ts` › "every pre-GAME-007 frame is unchanged" | T1 |
| `registry.test.ts` › optional-key list (extended) | AC 1, AC 2 |
| `contact-sheet.test.ts` › sampleLooks finds every hair style | Review sheet covers all styles |
| `pack.test.ts` › placeholders test (all styles; blink placeholders empty) | Placeholder safety |

## Approach
1. **Base snapshot and fixture.** `mkdir -p .cache/sprites/base-007 && git show
   origin/feature/change-game-ui:public/sprites/office.png > .cache/sprites/base-007/office.png` (same for
   `office.json`). Generate `scripts/sprites/fixtures/atlas-before-game-007.json` with a one-off `node --input-type=module
   -e` importing `frameDigest` from `scripts/sprites/pack.mjs` over every key (GAME-006 impl-log "Commands"). Also
   `pnpm sprites:contact --atlas .cache/sprites/base-007/office.png --manifest .cache/sprites/base-007/office.json --out
   .cache/sprites/contact-before.png`.
2. **Render all 8 hair rows** (one-off, not committed): a `node --input-type=module` script with `decodePng`/`crop`/
   `scaleNearest`/`encodePng` (scripts/sprites/png.mjs, raster.mjs) writing `.cache/sprites/hairs-all.png`: for each row
   0–7, frame 0 of `s`, `e`, `n`, `w` at 4x with the HEAD_BOX outline, plus a 1x/2x strip. Open it. Per row, measure the
   frame-0 bounding box in all 4 directions and list colours (`pnpm sprites:palette assets/art/sources/metrocity/v1/Hair/Hairs.png --row N`). Record in impl-log.
3. **Choose styles** (A1): keep 1:3, 2:7, 3:5. Add, as 4, 5, … every remaining row that (a) fits HEAD_BOX in all 4
   directions, (b) is not a near-duplicate of a kept row (row 4 vs 3 is the known risk), (c) reads as a distinct
   silhouette at 1x/2x. Expected candidates: 0 (spiky short), 6 (curly long), 2 (fuller red), 1 (close crop). Ship all
   that qualify (≥ 6 total). Only if fewer than 6 qualify: add a drawn bun/top-knot style (paint grid over a kept base
   row, inside the box); if that is not possible either, stop and record (escalate to Ming). Never widen HEAD_BOX.
4. **Colours.** Run the generator; strict `map` errors list each unmapped colour of a new row. Put them in
   `HAIR_ROW_MAP[row]` by luminance (light/mid/dark; darkest or outline shade → `#2a3140`), merging extra tones to the
   nearest so each row keeps a three-tone ramp. Do not edit `HAIR_MAP`.
5. **Side/back frames.** On the contact sheet, check every new style's `e`, `n`, `w` against its `s` mass (A3). Where a
   frame is weak (e.g. `n` does not cover the back of the skull), add a `HAIR_GRIDS[style][d]` paint fix in MetroCity
   style (1 px `o` outline, index letters only). `w` stays MetroCity's own `w` cut.
6. **Blink** (A4, A5). Measure the eye pixels of `assets/art/derived/metrocity-head.png` (s: two eyes; e and w: one) in
   head-cell coordinates (a one-off dump or `pnpm sprites:palette … --rect`). Author `BLINK_GRIDS.s` and `.e`: the eye
   white and pupil pixels become the surrounding skin index letter, with one 1 px lid row (`d`, or `o` if `d` does not
   read at 2x) across the eye width at the eye's lower row; nothing outside the eye rect changes. `w = mirrorPaint(e)` if
   the source `w` head equals the mirrored `e` head (GAME-006 found this for the stand cell), else an explicit grid.
   `n`: no paint.
7. **Generate**: `node scripts/sprites/metrocity.mjs && pnpm sprites:derive && pnpm format`; then `keys.json`.
8. **Repack**: `pnpm sprites:pack --keep-atlas` only; never plain pack over `public/sprites/*`, never `--force`. If the
   guard refuses, stop and record. Expect 218 + 4 + 4·(N − 3) frames, no map → placeholder loss.
9. **Tests** (table), then `pnpm test`; update only avatar expectations that encoded "blink falls back to head" or three
   styles; list each in impl-log. A failing non-avatar expectation is a regression: fix code, not the test.
10. **Review images**: `pnpm sprites:contact` → `.cache/sprites/contact.png`. Open it with `contact-before.png` and
    `hairs-all.png`; check hair attaches on walk (bob) and sit, `w` faces left, blink visible at 2x but not a glitch,
    styles 1–3 identical to before. Iterate steps 3–10 before hand-off. Record paths.
11. **Docs**: style guide §5, §7, §8b; CREDITS.md line.
12. **Checks**: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 no `src` layer change (`scripts/` tests import `@/lib/sprites/*` as `seated.test.ts` does); R2/R6/R7 n/a (no
schema, no API; A2); R3 n/a; R4 stay in this file list; R5 tests above.

## Specialist input used
- frontend-developer: resolver needs no change (character.ts:122-133, 182-185): adopted. Keep `avatar.hair.1..3`
  bound to rows 3/7/5, add 4+: adopted (A2). Blink as a second row of `metrocity-head` with the head cut + `paint`:
  adopted (keeps the pack warning count). `blink.n` shipped as a copy: adopted (A4). Strict `HAIR_MAP` extended per new
  row without remapping: adopted, refined as `HAIR_ROW_MAP` so the style 1–3 cells' derive JSON stays identical. Leave
  `avatarFor`/`derivedChoice` `% 3`, `PixelLook` and its validator: adopted. Widen `AvatarLook.style`: rejected, not
  needed (`CharacterLook.style` is already `number`). Count/registry/fixture/contact tests: adopted. Render all 8 rows
  before choosing: adopted (step 2). Q3 answered: `keys.json` is hand-maintained (GAME-005/006 edited it by hand).
- ux-architect: keep stored 1–3 as today's three: adopted. Rows 3/4 near-duplicate, 6 may collapse to a bob: adopted as
  the distinctness test and step 3 (b)/(c). Drawn bun (style 6) and ponytail (8): made optional fallback only (A1), since
  drawn art raises review/rework risk and MetroCity rows likely give ≥ 6. Side frames: `w` uses MetroCity's own block
  (same as GAME-005), not a flip: adopted. Blink 1 px lid line, `n` = copy: adopted. Extra contact-sheet panels (blink
  strip, 1x/2x silhouettes, 3-colour panel, mixed-pose strip, legacy labels): rejected as code changes; covered by the
  existing sheet (blink column, walk/sit columns, a different sample hair colour per style), `contact-before.png` and
  the one-off `hairs-all.png` (1x/2x strip). Neutral names: adopted (doc comment only; names are Admin data later).
  v2 `Hair.png`: not used (A6).

## Assumptions
- **A1 (for Ming) Number and choice of styles.** At least 6; the implementer renders all 8 `Hairs.png` rows, ships every
  distinct row that fits the head box (styles 4..N), drops near-duplicates, and records the chosen rows with one-line
  reasons in impl-log. A drawn bun/ponytail is not part of this ticket unless fewer than 6 MetroCity rows qualify.
- **A2 (for Ming) Identity mapping, no DB change.** Stored `PixelLook.style` 1–3 and `avatar.hair.1..3` are unchanged
  (rows 3, 7, 5), so existing looks show exactly what they show today. Styles 4+ are art keys only: not selectable in the
  POR-06 picker, `avatarFor`/derived looks still pick 1–3, until the v2 look tickets (`pixel_look_v2`, D143;
  GAME-013/015/018).
- **A3 (for Ming) `w` and side/back frames** come from MetroCity's own `w`/`e`/`n` blocks (as GAME-005); paint fixes only
  where a frame is weak, recorded per style.
- **A4 (for Ming) `blink.n`** is its own key, a byte-identical copy of `head.n` (the back shows no eyes), so the set is
  complete in every direction.
- **A5 (for Ming) Blink look.** A 1 px closed-lid line drawn with index/outline letters via the `paint` step (tints with
  every skin tone); 2 px or a different shade is Ming's call at the contact sheet.
- **A6** v1 `Hairs.png` only; MetroCity v2 `Hair.png` is not inspected here (a later art ticket may).
- **A7** Contact sheets and `hairs-all.png` go to `.cache/`, never committed; AC 4 stays open until Ming approves.
- **A8** No pre-existing frame is re-cut; the new fixture freezes all 218 base frames. The head/hair derived sheets grow
  (new rows) but existing rects and pixels stay.
- **A9** Imersa source sheets are absent; their frames come from the committed atlas via `--keep-atlas`.
- **A10 Hotspots.** No other GAME ticket is IN_PROGRESS/REVIEW/DONE (work/backlog.md:237-259). GAME-008, GAME-013 and
  GAME-016 depend on this ticket and will build on `HAIR_STYLE_IDS`/`metrocity.mjs`.
- **A11** The diff exceeds the ~400-line guide (generated JSON/PNGs, fixture, tests); kept as one PR per the
  orchestrator.

## Blocking questions
None.

## Split proposal
None (one PR per orchestrator instruction; see A11).
