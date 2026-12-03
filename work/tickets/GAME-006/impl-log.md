# Implementation log — GAME-006

## Attempt 1 — 2026-12-03

### Measurements (constants live in `scripts/sprites/metrocity.mjs`)
- Stand cells (derived sheets): the figure is rows 1..30 (head 1..17/18, torso from NECK_Y, hips row 25, legs 25..30). Source `w` stand cell equals the mirrored `e` cell (checked on the dumps), so `w` grids = `mirrorPaint(e)`.
- `SIT_DROP = 3`, `SIT_DX = 0` for all directions (A2, no hip misalignment seen). Body `head` = `[8, 4]`.
- `LEG_CUT`: `s` rows 29-31 only (stand jeans block + shoe tops survive the drop), `n` rows 28-31 (no shoes), `e`/`w` rows 25-31 (legs repainted).
- Grids (`SIT_GRIDS`, `TYPE_GRIDS`): shirt layer draws jeans `1-4`/shoes `a-c`/outline; body layer derives the same silhouette in skin via `skinRows`. `s`: darker band above the shoes; `n`: outline row 31 closes the seat; `e`: thigh x13-22 rows 28-29, shin x19-22 row 30, shoe x19-23 row 31 (toe forward); `w` mirrored. `type.1`: `s` inner fists up 1 px (+ sleeve pixel), `n` right elbow nub, `e`/`w` hand 1 px forward (2 px).
- Chair (committed Standard `chair.office.<d>`, tile-relative): `CHAIR_SEAT = s [-7,20], e/w [-4,18], n [1,20]` (centre column solid); `SEAT_ROW = 27` (torso's lowest row after the drop).
- **Geometry finding (flag for Ming):** the Imersa chair is 55-58 px tall (back top at row -27) against a 30 px MetroCity figure in a 32 px cell, so the seated figure sits in front of the lower chair (hips row 27, below the cushion rim at row 20; chair legs end at 26-28). The plan test "SEAT_ROW in CHAIR_SEAT" cannot hold literally; `seated.test.ts` instead checks: seat mass solid at the centre column, `SEAT_ROW` between the seat top and the chair bottom + 3, figure centred on the chair within 2 px. Also: for `s` at a desk the desk top is at cell row 13, so only the top of the head/hair shows (the face is hidden); this is the VIS-02 draw order (A4) and was the same with `stand`. Both are scale mismatches between sheets, not frame errors; a taller chair/desk set or a per-pose offset would be a follow-up.

### Visual check (I opened the images)
- `.cache/sprites/contact.png` (command `pnpm sprites:contact`), `.cache/sprites/contact-before.png` (base atlas, same command with `--atlas/--manifest .cache/sprites/base-006/...`), `.cache/sprites/seated.png` (`pnpm test scripts/sprites/seated.test.ts`; 1x/2x/4x, desk+chair sit, desk+chair type.1, chair-only sit). Not committed.
- Style: same 1 px `#2a3140` outline, three index shades, jeans/shoes in the MetroCity fixed colours, no anti-aliasing; the seated figure reads as the stand figure lowered. `e`/`w`: thigh forward, knee, shin, shoe pointing forward, clearly a seated side view; `w` is the exact mirror and faces left. `s`: knees/shoe tops only (the cell leaves 4 rows below the hips), `n`: jeans seat block, no shoes. Heads attach without a gap (test). Horizontal alignment on the chair is centred in all 4 directions. `type.1` differs by 2-8 px of arm, readable at 2x/4x, subtle at 1x. Limits: the tiny leg room (4 rows) means `s` legs are stubs; the chair/desk scale finding above.

### Commands
- Base snapshot: `git show origin/feature/change-game-ui:public/sprites/office.{png,json} > .cache/sprites/base-006/`.
- Fixture: one-off `node --input-type=module` with `frameDigest` (pack.mjs) over the base atlas, every key except the 6 `avatar.{body,shirt}.sit.{s,e,n}` -> `scripts/sprites/fixtures/atlas-before-game-006.json` (202 of 208).
- `node scripts/sprites/metrocity.mjs && pnpm sprites:derive && pnpm format`; `pnpm sprites:pack --keep-atlas` only (no `--force`): `218 frames (0 export, 157 map, 61 placeholder)` (was 141 map: +16).

### Files touched
| File | Required because |
|---|---|
| `scripts/sprites/derive.mjs` | `paint` step |
| `scripts/sprites/metrocity.mjs` | seated constants, grids, derive files, map entries, `SEATED_KEYS` |
| `assets/art/derive/metrocity-sit-{body,shirt}.json`, `assets/art/derived/metrocity-sit-{body,shirt}.png` (new) | generated |
| `assets/art/sprite-map.json` | generated: 2 derived files, 16 entries |
| `src/lib/sprites/keys.json` | 10 optional keys |
| `scripts/sprites/placeholders.mjs` | `sit.w`, `type.<d>.1` legacy keys |
| `public/sprites/office.png`, `office.json` | `--keep-atlas` repack |
| `scripts/sprites/contact-sheet.mjs` | `renderOps` |
| `scripts/sprites/fixtures/atlas-before-game-006.json` (new) | T1 |
| tests: `derive`, `metrocity`, `committed-atlas`, `registry`, `pack`, `contact-sheet`, `seated` (new), `src/lib/sprites/placement.test.ts` | plan tests |
| `docs/art/style-guide.md`, `assets/art/CREDITS.md` | docs |

### Tests added / changed
- derive.test: 3 paint tests; metrocity.test: 5; committed-atlas.test: GAME-006 fixture test, 73 keys with sit/type 32x32, head-gap extended; seated.test (6, writes `.cache/sprites/seated.png`); contact-sheet.test: `renderOps`; registry.test: optional list +10; pack.test: warnings 18, placeholders; placement.test: e/w chairs use own `sit.w`/`sit.e` (rotation 90 faces w, 270 faces e).
- The GAME-005 fixture contains no `sit.*` entries, so its test needed no filter (plan expected 6 skips). No other avatar expectation failed.

### Checks (actual output)
- `pnpm format:check`: all files formatted; `pnpm typecheck`: ok; `pnpm check:layers`: "1335 files, no violations"
- `pnpm test`: `Test Files 527 passed | 1 skipped`, `Tests 5236 passed | 7 skipped`; `pnpm build`: exit 0
- DB checks (`test:db`, `schema:check`, `migrate:smoke`): skipped, no `DATABASE_URL`; no schema change.

### Out-of-plan files
- None.

### Follow-ups
- Ming: confirm A1-A6; chair/desk vs figure scale (see finding), `s` face hidden by the desk; heads/blink/hair belong to GAME-007.
- Ming reviews the three images (AC 3).

### Scope self-check
- Smaller diff? No: grids are small; the rest is generated sheets, atlas and tests.

## Attempt 2

REWORK fixes for review Issues 1 and 2 (+ derive nit).

- Lifts (`SIT_LIFT` in `scripts/sprites/metrocity.mjs`, written as the `anchor` of the 16 `avatar.{body,shirt}.{sit.<d>,type.<d>.1}` entries; manifest anchors are `[0, -lift]`): s 8, e 9, n 7, w 9. Effective hips row = 27 - lift: s 19 (band -7..20), e/w 18 (band -4..18), n 20 (band 1..20). Frame content unchanged (SIT_DROP 3). Head follows through `head` offset (no `src/` change).
- Regenerated with `node scripts/sprites/metrocity.mjs && pnpm sprites:derive && pnpm format`, `pnpm sprites:pack --keep-atlas` (atlas png unchanged; only anchors in `office.json` / `sprite-map.json`).
- `seated.test.ts`: restored AC 2 (hips incl. anchor inside `CHAIR_SEAT[d]`, >= 4 hips columns over opaque chair pixels, centred, anchor equals `-SIT_LIFT`); e/w feet compare against the hips row; new test: s chair at `desk.single` (rotation 180), eye-white row of the head is above the first opaque desk row over the head columns.
- Nit: dropped the duplicated `cell N:` prefix in `derive.mjs` paint unknown-letter error; `derive.test.ts` expectation adjusted.
- Out-of-plan file: `scripts/sprites/committed-atlas.test.ts` (its `composed()` helper added the frame anchor to the head but not the body; now frame coordinates for both, otherwise the new anchor broke "one piece" test).
- Visual check (`.cache/sprites/seated.png` opened): in all 4 directions, with desk and chair-only, the figure now sits on the chair seat; for the s desk the head and face show above the desk top; n/e/w with desk read correctly; type.1 identical in pose, subtle arm pixels. Chair back overlaps the figure for n/e/w (plan A4 follow-up, unchanged).
- Checks: typecheck exit 0; check:layers "1335 files, no violations"; format:check clean; test exit 0 (0 failed); build exit 0.
