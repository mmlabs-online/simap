Status: READY

# Plan — GAME-006: Draw sit and type frames

Track: GAME (D142). Branch `ticket/GAME-006` from `origin/feature/change-game-ui`; diff and PR base
`origin/feature/change-game-ui` (GAME-001..005 merged). One PR (orchestrator instruction).

## Scope summary
- Spec VIS-02 (docs/spec-v1.md:1294-1301):
  - "`sit` | 4 | 1 | `e` and `w` fix side-facing chairs"
  - "`type` | 4 | 2 (frame 0 = `sit`) | About 250 ms per frame with random pauses …"
  - "Seated draw order: chair facing `s` → the character is drawn before the desk (the desk hides the legs); chair
    facing `n` → after the desk."
- Spec VIS-03 (docs/spec-v1.md:1313-1317): "Claude draws the missing frames in MetroCity's style: `sit` in 4 directions
  (`s`/`n` from the stand frame with the legs cut and the body lowered 3–4 px; `e`/`w` with bent legs), `type` arms, …
  seated frames per outfit … Default tool: pixel grids in code; … Ming reviews every sheet before it ships (D138)."
- Spec VIS-01 (docs/spec-v1.md:1275): "Mirroring: a `w` frame is the mirrored `e` frame unless the manifest has a `w`
  override for that frame (D134)." (docs/spec-v1.md:1283-1284): keys `avatar.body.sit.e`, `avatar.body.type.s.1`.
- D135: "The first character animation set (P1) is `stand`, `walk`, `sit`, `type` and `blink`, each in 4 directions;
  `sit↔stand` follows in VIS phase 3". D138: "Claude draws the missing frames (sit, type, …) with pixel grids in code …
  and Ming reviews every sheet. AI pixel-art generators are not used". D142: GAME branch rules. D143: "A member at a
  desk-only seat stands and blinks (no standing type frames)."
- Style guide §8b (docs/art/style-guide.md:215-231, derive format; 244-253 MetroCity); §7 Avatars row (line 144) already
  lists `avatar.body|shirt.{…, sit.<d>, type.<d>.1}`; §5 (93-100) lists only `stand`/`walk`.
- GAME-005 constants reused (scripts/sprites/metrocity.mjs; impl-log "Measurements"): `HEAD_BOX [8,1,16,18]`,
  `NECK_Y {s:18,e:19,n:19,w:19}`, `DIR_COLUMNS {s:0,e:6,n:12,w:18}`, `STAND_SRC 0`, `SKIN_ROW 0`, `SKIN_MAP`,
  `SHIRT_MAP` (Outfit5: grey tee → index, jeans `#2d95ec #247cc6 #1965a5 #0f2e65` and shoes `#b45131 #812238 #da633d`
  fixed), outline `#2a3140`.
- Ticket scope: `sit` in 4 directions and `type` frame 1 per direction for body and each outfit; pixel grids in code via
  the derive tooling; Ming reviews the sheet. Out: `sit↔stand` (GAME-011), standing type frames (D143).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Every outfit has `sit` in 4 directions and `type` frame 1. ("Every outfit" = body + the default shirt, A1.) | `registry.test.ts` › "optional keys are exactly the VIS-01, GAME-005 and GAME-006 keys, dir null, layer avatar"; `metrocity.test.ts` › "METROCITY_KEYS = GAME-005 keys + body/shirt sit.{s,e,n,w} and type.{s,e,n,w}.1 (73)"; `committed-atlas.test.ts` › "every MetroCity key is a map frame of the derived source at scale 1, at most 32x32" (count 73, sit/type 32×32) and › "MetroCity layers use only the index colours plus the generator's fixed colours" (now covers the 16 new keys); `seated.test.ts` › "resolveCharacter with the committed manifest draws own sit.<d> / type.<d>.1 keys for body and shirt in every direction, unflipped, with nothing missing". |
| 2 | Seated characters align with Imersa chairs and desks in all directions. (Reference = Standard set `desk.single` + `chair.office`, A5.) | `seated.test.ts` › "sit hips rest on the Standard chair seat band in every direction", › "e/w feet reach below the seat and stay inside the cell", › "the seated figure is SIT_DROP px lower than stand (head anchor and top row)", › "type.1 differs from sit only in a few arm pixels; head anchor equal"; `committed-atlas.test.ts` › "head attaches to every stand/walk/sit/type body frame without a gap". Visual: `.cache/sprites/seated.png` (written by `seated.test.ts`; path in impl-log) shows the 4 directions on desk+chair and chair-only seats, sit and type.1, at 1×/2×/4×. |
| 3 | Ming approved the contact sheet. | Not reviewer-verifiable; stays open (*Ming verification*). Reviewer checks impl-log names `.cache/sprites/contact.png`, `.cache/sprites/contact-before.png`, `.cache/sprites/seated.png` and the commands. |
| T1 | (orchestrator) Every pre-existing frame other than the 6 re-cut seated placeholders is pixel-identical after the repack. | `committed-atlas.test.ts` › "every pre-GAME-006 frame except the re-cut seated keys is unchanged" (new fixture) and the GAME-005 fixture test (filtered, with an assertion that exactly the 6 `avatar.{body,shirt}.sit.{s,e,n}` keys are skipped); › "pack --keep-atlas over the committed atlas reproduces office.png and office.json byte for byte" (unchanged). |
| T2 | (tooling) Derive `paint` step draws pixel grids deterministically and rejects bad grids. | `derive.test.ts` › the paint tests below; › "committed derived sheets equal a fresh derive" (covers the 2 new sheets). |
| — | Checks | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` all green. |

## Ming verification after merge
- AC 3: Ming reviews `.cache/sprites/contact.png` (stand | walk.0..3 | sit | type.1 | blink per look and direction),
  `.cache/sprites/contact-before.png` (same sheet from the base atlas: placeholder seated look) and
  `.cache/sprites/seated.png` (4 directions on Standard desk+chair and chair-only seats, sit and type.1, 1×/2×/4×).
  None are committed; the implementer regenerates them with the commands in impl-log.
- Ticket test plan "Manual: check-in map with chairs in 4 directions": Ming opens a room with Standard seats in all 4
  rotations (occupied, presence on) and checks the seated pose, the typing loop at 250 ms and the desk occlusion for `s`.
- Answers to the assumptions marked "for Ming" (A2–A6).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/sprites/derive.mjs` | New step `paint` (add to `STEPS`, line 18; new branch in `applyStep`, 42-108): `{ "paint": { "at": [x, y], "rows": ["..o.", …], "palette": { "o": "#2a3140", "l": "light" } } }`. `.` keeps the pixel, `-` clears it (RGBA 0), any other char must be a palette key and writes that colour with alpha 255; palette keys are single chars other than `.`/`-`, values are `light`/`mid`/`dark` (INDEX) or `#rrggbb`; rows non-empty and equal length; the grid must lie inside the cell. Errors name the cell, row and column. Update header comment. | Pixel grids in code via derive (VIS-03, D138); keeps `sprites:derive` the only writer of derived sheets | No |
| `scripts/sprites/metrocity.mjs` | Add seated constants and grids, and two derive files: `SIT_DROP` (3, A2), `SIT_DX[d]` (default 0), `LEG_CUT[d]` (clear rects; must include the full-width rows `[0, 32-SIT_DROP, 32, SIT_DROP]`), `SEAT_ROW[d]` (cell row of the hips' underside after the drop), `CHAIR_SEAT[d]` (`[top, bottom]` tile-relative seat band of `chair.office.<d>`, measured from the committed atlas), `SIT_PAINT.{body,shirt}[d]` and `TYPE_PAINT.{body,shirt}[d]` (pixel grids, palette letters for SKIN index + outline / SHIRT index + `JEANS`/`SHOES` + outline), `mirrorPaint(p)` (x → 32 − x − width, rows reversed per row) used to build `w` from `e` unless an explicit `w` grid is given. Sit cell (per layer, dir d): src = stand cell of that layer, steps body: `clear` head `[BX, BY, BW, NECK_Y[d]-BY]`, `clear` each `LEG_CUT[d]`, `shift {rect:[0,0,32,32-SIT_DROP], dx:SIT_DX[d], dy:SIT_DROP}`, `map` strict, `paint SIT_PAINT`; shirt the same without the head clear. Type.1 cell = sit cell steps + `paint TYPE_PAINT`. New derive files `metrocity-sit-body.json` / `metrocity-sit-shirt.json` → sheets `assets/art/derived/metrocity-sit-{body,shirt}.png`, 64×128 (column 0 = sit, 1 = type.1; rows s, e, n, w). `spriteMapEntries`: 2 new `derived` files; `avatar.{body,shirt}.sit.<d>` and `.type.<d>.1` entries (scale 1, tiles [1,1]); body entries `head: [BX + SIT_DX[d], BY + SIT_DROP]`. `METROCITY_KEYS` += 16 keys (57 → 73). Export `SEATED_KEYS` (the 16). Existing body/shirt/head/hair/shadow specs unchanged. | AC 1, AC 2; single home of the constants (GAME-005 pattern) | No |
| `assets/art/derive/metrocity-sit-body.json`, `metrocity-sit-shirt.json` (new, generated) | Output of `node scripts/sprites/metrocity.mjs`. | AC 1 | No |
| `assets/art/derived/metrocity-sit-body.png`, `metrocity-sit-shirt.png` (new, generated by `pnpm sprites:derive`) | Committed derived sheets (§8b). | AC 1 | No |
| `assets/art/sprite-map.json` | Generated merge: 2 files in `sources.derived.files`, 16 sprite entries (6 replace nothing in the map: the sit.{s,e,n} keys were placeholders, not map keys). | VIS-03 "cut by sprite-map.json" | No |
| `src/lib/sprites/keys.json` | Add 10 optional avatar keys (same shape as `avatar.body.sit.e`, lines 18-26): `avatar.{body,shirt}.sit.w`, `avatar.{body,shirt}.type.{n,e,s,w}.1`. | The resolver already requests them (character.ts:73-102) | No |
| `scripts/sprites/placeholders.mjs` | `legacyAvatarKey` (80-100): `sit.w` → `walk.w.0`; `type.<d>.1` → the legacy key of `sit.<d>` (s → `front`, n → `back`, e/w → `walk.<d>.0`), so a `--no-map` pack looks as today and never throws. | Placeholder-only pack covers every registry key | No |
| `public/sprites/office.png`, `office.json` | Rebuilt only by `pnpm sprites:pack --keep-atlas`. | Ship the art | No |
| `scripts/sprites/fixtures/atlas-before-game-006.json` (new) | `w, h, anchor, head?, tiles, blocks, source, sha` (`frameDigest`) for every key of the base atlas except `avatar.{body,shirt}.sit.{s,e,n}`. Generated once from the base atlas; command in impl-log and test comment. | T1 | No |
| `scripts/sprites/committed-atlas.test.ts` | GAME-005 fixture test (88-107): skip keys in `SEATED_KEYS`, assert the skipped set is exactly the 6 `sit.{s,e,n}` keys. New GAME-006 fixture test. AC1 test (109-126): length 73, sit/type 32×32. Head-gap test (157-195): `names(d)` adds `sit.${d}` and `type.${d}.1`. | T1, AC 1, AC 2 | No |
| `scripts/sprites/seated.test.ts` (new) | Alignment tests (see *Tests*) on the committed atlas with `buildDrawList` (`@/lib/sprites/placement`) and `resolveCharacter`; writes the review composite `.cache/sprites/seated.png` (mkdir -p; `.cache/` is git-ignored). | AC 2; reviewable composite (A6) | No |
| `scripts/sprites/contact-sheet.mjs` | Export `renderOps(atlas, manifest, ops, bounds, { scale, remap })`: draws `frame` ops (crop, tint remap, flip) at `x - bounds.x`, `y - bounds.y` on a `BACKGROUND` canvas, scaled; other op types are skipped (review aid). No change to `CONTACT_POSES` (already has `sit`, `type.1`, `blink`, lines 23-32). | Seated composite | No |
| `scripts/sprites/contact-sheet.test.ts` | Add a `renderOps` test. | New helper | No |
| `scripts/sprites/derive.test.ts` | Paint step tests. | T2 | No |
| `scripts/sprites/metrocity.test.ts` | Seated generator tests; "cell rects" test (31-43) stays for the GAME-005 sheets. | Drift guard | No |
| `scripts/sprites/registry.test.ts` | Optional-key list (103-120) adds the 10 keys; rename to "… VIS-01, GAME-005 and GAME-006 keys …". | Registry change | No |
| `scripts/sprites/pack.test.ts` | Warning count (173) 16 → 18 (two more derived sheets missing in the temp root); placeholders test (307-344) adds `sit.w` = `walk.w.0` and `type.<d>.1` = the `sit.<d>` legacy pixels. | Registry/map change | No |
| `src/lib/sprites/placement.test.ts` | 846-854: rotation 270 now resolves `avatar.body.sit.w` (own frame) instead of mirrored `sit.e`; rename the test. | Intended behaviour change (authored `w`, A3) | No |
| Other tests reading `public/sprites/office.json` | Update only avatar expectations that encode the placeholder seated look (conditional, as GAME-005 step 9): `character.test.ts` (wrappers ~290-320), `avatar.test.ts` (77-106), `small-world-scenes.test.ts`, `signin-scene.test.ts`, `src/ui/roomlayout/paint.test.ts`, `SeatOverlay.test.tsx`, `idle.test.ts`. Never a non-avatar expectation. | Intended behaviour change | No |
| `docs/art/style-guide.md` | §5 (97-100): frames add `sit` (1 per direction) and `type.1` (frame 0 = sit), seated body lowered `SIT_DROP` px, head anchor follows; §8b derive block (218-224) adds the `paint` step and its rules; new paragraph "Seated frames (GAME-006)" after "MetroCity (GAME-005)": derive files, `SIT_DROP`, leg cut, paint grids in `metrocity.mjs`, `w` = mirrored `e` grids over the source `w` stand cell (authored), alignment reference, review commands (`pnpm sprites:contact`, `pnpm test scripts/sprites/seated.test.ts` → `.cache/sprites/seated.png`). | VIS-03 "style guide §5 and §7 updated to this frame set" | No |
| `assets/art/CREDITS.md` | MetroCity row "Sprites derived": add "sit/type frames drawn in-house over MetroCity cuts (GAME-006, `metrocity-sit-*`)". No `|` in cells. | Licence record accuracy (D45, D138) | No |
| `work/tickets/GAME-006/impl-log.md`, `ticket.md` (Handoff) | Measurements, constants, commands, review image paths, Ming follow-ups. | Workflow | No |

No file matches a High path in `.claude/loop.config.md`.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `derive.test.ts` › "paint: `.` keeps, `-` clears, letters write palette colours (index names and #rrggbb) with alpha 255, at the given offset" | T2 |
| `derive.test.ts` › "paint errors: unknown letter (cell/row/column named), ragged rows, grid outside the cell, bad palette value, palette key `.`/`-` or longer than one char" | T2 |
| `derive.test.ts` › "paint after map is not checked by strict map (index colours pass)" | T2: step order used by the generator |
| `metrocity.test.ts` › "METROCITY_KEYS = GAME-005 keys + body/shirt sit.{s,e,n,w} and type.{s,e,n,w}.1 (73)" | AC 1 (manifest completeness, ticket unit test) |
| `metrocity.test.ts` › "sit specs: body and shirt use the same LEG_CUT, shift (SIT_DX, SIT_DROP) per direction; LEG_CUT clears the bottom SIT_DROP rows; 3 ≤ SIT_DROP ≤ 4; source is the stand cell of that direction" | Layer seams, VIS-03 3–4 px |
| `metrocity.test.ts` › "type.1 cells = the sit cell steps plus one paint step" | type frame 0 = sit (VIS-02) |
| `metrocity.test.ts` › "w grids default to mirrorPaint of e; mirrorPaint is an involution and maps x to 32 - x - width" | Authored `w` (A3) |
| `metrocity.test.ts` › "sit/type body sprite-map entries carry head [BX + SIT_DX[d], BY + SIT_DROP]" | Head anchor |
| `metrocity.test.ts` › "generator output equals the committed derive files and the sprite-map MetroCity entries" (existing, now includes the sit files) | Drift |
| `committed-atlas.test.ts` › "every pre-GAME-006 frame except the re-cut seated keys is unchanged" | T1 |
| `committed-atlas.test.ts` › GAME-005 fixture test filtered by `SEATED_KEYS` (skips exactly 6) | T1 |
| `committed-atlas.test.ts` › "head attaches to every stand/walk/sit/type body frame without a gap" (extended) | AC 2 |
| `seated.test.ts` › "resolveCharacter with the committed manifest draws own sit.<d> / type.<d>.1 keys for body and shirt in every direction, unflipped, with nothing missing" | AC 1 |
| `seated.test.ts` › "the seated figure is SIT_DROP px lower than stand (head anchor and top opaque row of body+head)" | VIS-03 cut-and-lower |
| `seated.test.ts` › "sit hips rest on the Standard chair seat band in every direction" | AC 2: `chair.office.<d>` (at its anchor, tile-relative) is opaque in every row of `CHAIR_SEAT[d]` at its centre column (the constant matches the art); `SEAT_ROW[d]` ∈ `CHAIR_SEAT[d]`; the body sit frame is opaque on `SEAT_ROW[d]` and ≥ 4 of those columns overlap opaque chair pixels |
| `seated.test.ts` › "e/w feet reach below the seat and stay inside the cell" | AC 2 bent legs: lowest opaque row of body ∪ shirt sit.e/w > `CHAIR_SEAT[d][1]` and ≤ 31 |
| `seated.test.ts` › "type.1 differs from sit only in a few arm pixels; head anchor equal" | VIS-02 quiet loop: per direction, composed body+shirt of type.1 vs sit differ in 2..8 pixels; all diffs below the head box rows; same `head` |
| `seated.test.ts` › "Standard desk+chair and chair-only seats in 4 rotations: no unknown keys; s with desk draws the character before the desk; review composite written" | AC 2 (draw order unchanged, VIS-02); writes `.cache/sprites/seated.png` (rows: desk+chair sit, desk+chair type.1 via idle seats + mask redraw as the overlay does, chair-only sit; scales 1, 2, 4) |
| `contact-sheet.test.ts` › "renderOps draws frame ops at x - bounds.x with tint and flip, skips other op types" | Helper |
| `registry.test.ts` › optional-key list (extended) | AC 1 |
| `pack.test.ts` › placeholders test (extended), warning count 18 | Placeholder safety |

## Approach
1. **Base snapshot and fixture.** `mkdir -p .cache/sprites/base-006 && git show origin/feature/change-game-ui:public/sprites/office.png > .cache/sprites/base-006/office.png` (same for `office.json`). Generate `scripts/sprites/fixtures/atlas-before-game-006.json` with a one-off `node --input-type=module -e` importing `frameDigest` from `scripts/sprites/pack.mjs` (as GAME-005 impl-log "Commands"), every key except the 6 `sit.{s,e,n}` keys. Also `pnpm sprites:contact --atlas .cache/sprites/base-006/office.png --manifest .cache/sprites/base-006/office.json --out .cache/sprites/contact-before.png`.
2. **Derive `paint` step** with its tests first (`derive.mjs`, `derive.test.ts`).
3. **Measure** (tools only, record in impl-log): from `Character Model.png` / `Outfit5.png` stand cells (`pnpm sprites:palette … --cell N`, bounding-box one-offs): the hip row and leg columns per direction → `LEG_CUT[d]`; whether the source `w` stand equals flipX of `e` (decides if mirrored grids fit as is). From the committed atlas: crop `chair.office.{s,e,n,w}` and `desk.single.*` with a one-off script, list opaque rows/columns tile-relative (frame row + anchor) → `CHAIR_SEAT[d]`, chair bottom row, desk edge. Choose `SEAT_ROW[d]` and, only if the hips land off the seat, `SIT_DX[d]`.
4. **Draw** the grids in `metrocity.mjs` (MetroCity style: 1 px outline `#2a3140`, three index shades per layer, no anti-aliasing; every key feature ≥ 2 px for 1× readability):
   - `s`: legs cut, figure lowered `SIT_DROP`; short thigh stub with knee line and two shoes at the bottom (chair-only seats show them; at a desk the desk covers them).
   - `n`: legs cut, lowered; a hip/seat line in jeans below the shirt; no shoes.
   - `e`: thigh horizontal 4–5 px toward the facing side from the hip, knee, vertical shin 3–4 px, shoe pointing forward; torso upright over the hips. `w` = `mirrorPaint(e)` over the source `w` stand cell; add an explicit `w` grid only where the source `w` torso differs.
   - `type.1` (2–4 px per frame, arms only, never head or torso): `s` 1 px elbow/shoulder shift and hands lifted 1 px; `n` 1 px elbow nub raised on one side; `e`/`w` near forearm forward toward the desk with the hand moved 1 px forward/up. Arms are skin on the body layer, sleeves on the shirt layer.
   - Body legs in skin (index) + outline; shirt-layer legs in `JEANS`/`SHOES` + outline, same silhouette, so the body never peeks out.
5. **Generate**: `node scripts/sprites/metrocity.mjs && pnpm sprites:derive && pnpm format`. Then `keys.json`, `placeholders.mjs`.
6. **Repack**: `pnpm sprites:pack --keep-atlas` only; never plain pack over `public/sprites/*`, never `--force`. If the guard refuses, stop and record. Expect the 6 `sit.{s,e,n}` keys placeholder → map and 10 new map keys.
7. **Tests** (table above), then `pnpm test`; update only avatar expectations that encoded the placeholder seated look; list each in impl-log. A failing non-avatar expectation is a regression: fix code, not the test.
8. **Review images**: `pnpm sprites:contact` → `.cache/sprites/contact.png`; `pnpm test scripts/sprites/seated.test.ts` → `.cache/sprites/seated.png`. Open both; check style, seams at the leg cut, the hips on the seat, `s` desk occlusion, `e`/`w` knee vs desk, type.1 readable at 1× and not jumpy. Iterate on the grids (step 4–8) before handing off. Record paths.
9. **Docs**: style guide §5, §8b; CREDITS.md line.
10. **Checks**: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 no `src` layer change (`scripts/` tests import `src/lib` as today; `seated.test.ts` imports `@/lib/sprites/*` only); R2/R3/R6/R7 n/a (no schema, config, API); R4 stay in this file list; R5 tests above. `character.ts`, `idle.ts`, `placement.ts` and `seat-parts.ts` are not changed: the resolver already requests `sit.<d>`, `type.<d>.1` and uses the body's `head` anchor (character.ts:93-120, 217-229); draw order stays as VIS-02 and GAME-002 built it (placement.ts:504-599).

## Specialist input used
- **`w` authored vs mirrored (consults differ).** Adopted frontend-developer R1 (author `w`), with the UX cost concern answered by mirroring the `e` grids in the generator. Reasons: GAME-005 authored `stand.w` and `walk.w` from MetroCity's own `w` block, so a mirrored `sit.w` would flip any asymmetry (shading, hair parting, outfit marks) at the moment a walking character sits; VIS-01 allows a `w` override; the drawing cost is ~0 (`mirrorPaint`), and the body is then never flipped while the head/hair use their own `w` frames. Rejected UX "draw `e` only, `w` is the mirror". (A3.)
- **Paint step vs generator (consults differ).** Both, in one pipeline: grids are authored in `metrocity.mjs` (the generator, single home of constants, GAME-005 pattern) and emitted into the derive JSON as a new `paint` step executed by `derive.mjs` (frontend-developer R2). Rejected a generator that writes PNGs directly: it would bypass derive's validation, the "committed derived sheets equal a fresh derive" test and the drift test. Paint runs after the strict `map`, so it writes final index/fixed colours; the committed-atlas colour test enforces `INDEX ∪ FIXED_COLOURS`.
- frontend-developer: findings on resolver (no code change), placement draw order, tests to update (57 count, optional list, pack placeholders): adopted. `SIT_DROP` single constant used for shift and `head`: adopted. Alignment as measured constants + test: adopted (seat band test). Manifest-completeness and `resolveCharacter` tests: adopted. Early mid-ticket Ming review of `e`/`type`: not possible inside one implement cycle; replaced by the implementer's own review loop in step 8 and Ming's review at PR (risk noted in A7).
- ux-architect: 3 px drop for every layer and direction, leg shapes per direction, type.1 2–4 px arms-only, ≥ 2 px features for 1×, same cut rows across layers: adopted (steps 4, metrocity test). Contact sheet columns `type.0`: rejected (type.0 = sit, already a column). 1×/2× readability and on-chair section: adopted as `.cache/sprites/seated.png` (1×/2×/4×). Chair back occlusion for `n`/`e`/`w`: not changed here (A4). Per-pose head offset: already exists (body `head` anchor; GAME-001/005), no hidden dependency. Per-outfit/long-sleeve adjustments: n/a (one outfit, A1).

## Assumptions
- **A1 (for Ming) "Each outfit".** Layers today are body + `avatar.shirt.*` (default dressing from `Outfit5.png`, jeans and shoes in fixed colours). GAME-005 deferred `avatar.pants.*`/`avatar.top.*` and wardrobe outfits (GAME-005 plan *Split proposal*), so "body, pants and each outfit" = body + the default shirt layer (which carries the pants). Seated frames for later outfits/pants belong to the wardrobe tickets (GAME-016/017), which inherit the fallback to the base `sit`/`type` keys (character.ts:93-120).
- **A2 (for Ming) Drop.** `SIT_DROP = 3` px (VIS-03 allows 3–4), one value for every direction and layer; the implementer may use 4 only if the hips do not reach the Standard chair seat at 3, recorded in impl-log.
- **A3 (for Ming) `w` authored.** `sit.w` and `type.w.1` are their own keys, cut from MetroCity's `w` stand cell with the mirrored `e` grids (see *Specialist input*). 16 new keys rather than 12.
- **A4 (for Ming) Draw order unchanged.** As VIS-02 and GAME-002: `s` at a desk draws the character before the desk; `n`/`e`/`w` draw the character over the chair and desk. The chair is one sprite, so the chair back does not cover the character in `n`; the frames are drawn to look right on top of the chair. A split chair (back overlay) would be a follow-up if Ming wants it.
- **A5 (for Ming) Alignment reference** = the Standard set (`desk.single` + `chair.office`, `STANDARD_SEAT_SHAPE`), the Imersa frames in the committed atlas. Other seat sets are checked only visually if present on Ming's maps.
- **A6 (for Ming) `type.1` for `n`** is drawn and visible as a 1–2 px elbow/shoulder change (the back hides the hands), so the typing loop reads in every direction. Review images (`contact.png`, `contact-before.png`, `seated.png`) are generated into `.cache/`, never committed; `seated.test.ts` rewrites `seated.png` on every test run (git-ignored folder).
- **A7** Style risk: the first draft may miss MetroCity's style; Ming's review may send it to REWORK (max 2). The grids are all in `metrocity.mjs`, so a rework touches one file plus regenerated outputs.
- **A8** The base atlas still holds the 6 `sit.{s,e,n}` keys as placeholders (GAME-005 A7); they become map frames here. Every other frame, including the 57 GAME-005 MetroCity frames, is frozen by the new fixture. The GAME-005 derived sheets are not rewritten (the seated frames live in separate `metrocity-sit-*` sheets).
- **A9** Imersa source sheets are absent; their frames come from the committed atlas via `--keep-atlas`.
- **A10 Hotspots.** No other GAME ticket is IN_PROGRESS/REVIEW/DONE (work/backlog.md:237-259). `metrocity.mjs`, `keys.json`, `sprite-map.json`, the atlas and `style-guide.md` §8b are hotspots for GAME-007 (heads, blink, hair), which will rebase onto this.
- **A11** Diff exceeds the ~400-line guide (pixel grids, generated JSON and PNGs, tests); kept as one PR per the orchestrator.

## Blocking questions
None.

## Split proposal
None (one PR per orchestrator instruction; see A11).
