# Implementation log — GAME-005

## Attempt 1 — 2026-12-03

### Measurements (MetroCity v1, tools: `pnpm sprites:palette ... --row 32`, `--rect`, bounding-box scripts; constants live in `scripts/sprites/metrocity.mjs`)
- Sheet `Character Model.png` is 768x192: 6 skin rows x 24 frames; each direction block is 6 frames: front `s` (0-5), side facing right `e` (6-11), back `n` (12-17), side facing left `w` (18-23). Checked on the contact sheet: `e` faces right, `w` faces left.
- `SKIN_ROW = 0`. No row has exactly three skin shades (row 0 has ~27 colours incl. underwear, eyes, outline), so per A2 row 0 (lightest, default). Map: light = `#ffecdb #fff2ec #fff7f4 #fff6f2`; mid = `#ffd3aa #d0d0d0`; dark = `#e1ad95 #e1aa91 #ea9578 #c4a68e #c1a496 #ba917e #b48d7c #b0886c #ad8572` (extra shades merged by luminance, blush `#ea9578` into dark); outlines `#705e56 #594b45 #564842 #403632 #5f4f3f #595959 #4f4f4f #191919 #000000 #9b7462 #7b6860` -> `#2a3140`; eye white `#ffffff` fixed. Strict map passed first run.
- Frame list: `STAND_SRC = 0`; `WALK_SRC = [1, 2, 4, 5]`. Dropped walk frame: source frame 3 (a second neutral pose, near-identical to 0; frames 1/2 and 4/5 are the two step phases). Reading of A5: walk = step A (2 phases), step B (2 phases); VIS-02's "stand, left step, stand, right step" is not reproduced literally (no passing pose between steps). Flag for Ming.
- Head: `HEAD_BOX = [8, 1, 16, 18]` (head x 9..22, hair frame 0 union x 8..23, y 1..17). `NECK_Y = {s: 18, e: 19, n: 19, w: 19}` (per direction, a deviation from the single `NECK_Y` in the plan: the side/back chin outline sits on row 18, and cutting at 18 left a chin-outline pixel with nothing below it; the front shoulders start on row 18, so the front cut is at 18 and the shirt shoulders are not covered by the head). Head `HEAD_OFFSET`: `[0,0]` on stand, `[0,-1]` on all four walk frames (the whole figure bobs 1 px up on source 1, 2, 4, 5; head pixels are rigid, verified by comparing the head region of every frame with frame 0: 0 mismatches except 1 px at source 5 in e/w with NECK 19, an arm outline pixel at (20,18)/(11,18) that is dropped from the e/w walk.3 body frame).
- Hair rows (`Hairs.png`): style 1 -> row 3 (short), 2 -> row 7 (bob), 3 -> row 5 (long, stripes). Outlines -> `#2a3140`. Hair frame 0 only, placed by the body `head`.
- Default dressing (A4): `Outfit5.png` (grey tee + jeans + shoes). Shirt greys `#eeeeee #d4d4d4 #bdbdbd` -> light/mid/dark, outline `#4c4c4c`/`#120308` -> `#2a3140`; jeans `#2d95ec #247cc6 #1965a5 #0f2e65` and shoes `#b45131 #812238 #da633d` kept as fixed colours. Shadow: `Shadow.png` `#000000` (alpha kept) -> `#202a3a`.
- Seated frames are still placeholders (A7); the contact sheet shows that interim look (placeholder sit body/shirt with MetroCity head and hair).

### Commands
- Base snapshot: `git show origin/feature/change-game-ui:public/sprites/office.{png,json} > .cache/sprites/base/` (not committed).
- Fixture: one-off `node --input-type=module -e` importing `frameDigest` from `scripts/sprites/pack.mjs` over `.cache/sprites/base` for every key not in `METROCITY_KEYS` -> `scripts/sprites/fixtures/atlas-before-game-005.json` (145 of 161 base frames).
- `node scripts/sprites/metrocity.mjs && pnpm sprites:derive && pnpm format`.
- Repack: `pnpm sprites:pack --keep-atlas` only (never `--force`, never plain pack over `public/sprites`). Result: `kept 79 map frames from the old atlas`; `208 frames (0 export, 141 map, 67 placeholder)`; guard passed (no map -> placeholder loss).
- Contact sheet: `pnpm sprites:contact` -> `/home/user/simap/.cache/sprites/contact.png` (1122x2320, not committed). I opened it: heads attach without gaps in s/e/n/w, walk.0..3 look right in all four directions (1 px bob), e faces right and w faces left, shadow present, shirt and jeans/shoes intact. Hair style 3 reads as striped. The seated columns show the interim placeholder body with the MetroCity head.

### Files touched
| File | Required because |
|---|---|
| `scripts/sprites/pack.mjs`, `scripts/sprites-pack.mjs` | `--keep-atlas` (T1), `frameDigest` |
| `scripts/sprites/placeholders.mjs` | placeholders for the 26 new keys |
| `scripts/sprites/metrocity.mjs` (new) | generator and measured constants |
| `assets/art/derive/metrocity-*.json` (5, new), `assets/art/derived/metrocity-*.png` (5, new) | derive specs and committed derived sheets |
| `assets/art/sprite-map.json` | `derived` source + 57 entries + `_doc` |
| `src/lib/sprites/keys.json` | 26 new optional keys |
| `public/sprites/office.png`, `office.json` | repacked with `--keep-atlas` |
| `scripts/sprites/fixtures/atlas-before-game-005.json` (new) | T2 fixture |
| `scripts/sprites/{pack,committed-atlas,derive,registry}.test.ts`, `scripts/sprites/metrocity.test.ts` (new) | plan tests |
| `src/lib/credits.ts`, `credits.test.ts`, `src/ui/credits/CreditsPage.test.tsx`, `assets/art/CREDITS.md` | AC 4 |
| `docs/art/style-guide.md` | §5, §7, §8b |
| `src/lib/sprites/{character,walk,avatar,avatar-walk,placement,signin-scene,small-world-scenes}.test.ts`, `src/ui/roomlayout/paint.test.ts` | avatar expectations that encoded the placeholder avatar |

### Tests added / changed
- pack.test: four keepAtlas tests; warning count 11 -> 16 (5 derived sheets); placeholders test extended.
- committed-atlas.test: keep-atlas byte-for-byte, T2 fixture, AC1, AC2, head-gap (touching columns + one 8-connected piece), stand recompose.
- metrocity.test (4), derive.test (fresh derive equals committed), registry.test (renamed, 47 keys), credits tests.
- Changed avatar expectations (all avatar-only): character.test wrappers (now shadow, body `sit.*`/`walk.*`, shirt, head, hair `.<d>`, head-anchored positions); walk.test (4-frame committed walk, 3 -> 5 ops, key regex); avatar.test (2 lists); avatar-walk.test (registry filter excludes the new `.2/.3` steps); placement.test (5 avatar ops, 4 tints + shadow filtered, `sit.n/s/e` keys, w chair mirrors `sit.e`); signin-scene.test 6 -> 10; small-world-scenes.test (5 per avatar, key list, partial 4); paint.test 6 -> 10 drawImage. Note: the committed atlas now also holds the 21 VIS-01 keys (placeholders), so seated poses resolve to `sit.<d>` placeholders.

### Checks (actual output summary)
- typecheck: exit 0 (`pnpm typecheck`); `pnpm check:layers`: "1335 files, no violations"
- format:check: "All matched files use the correct format."
- test: `Test Files 526 passed | 1 skipped`, `Tests 5220 passed | 7 skipped`
- build: exit 0
- DB checks (`test:db`, `schema:check`, `migrate:smoke`): skipped, no `DATABASE_URL`; no schema change.

### Out-of-plan files
- `src/lib/sprites/placement.test.ts`, `signin-scene.test.ts`, `small-world-scenes.test.ts`, `src/ui/roomlayout/paint.test.ts`, `avatar-walk.test.ts`: all named in plan Approach step 9 as conditional ("if they fail"); they failed on avatar expectations only.

### Follow-ups (noticed, not done)
- Ming: A5 walk cycle uses source 1, 2, 4, 5 (no passing pose); confirm or choose another list in `WALK_SRC`.
- Ming: hair style 3 (long, striped) and style 2 (grey bob) picks; GAME-007 owns the real hair set.
- 1 px arm outline lost in e/w `walk.3` body frames (head cut at NECK 19), invisible in the contact sheet.
- Wardrobe, top/pants split and 2.0 hats deferred (plan Split proposal).

### Scope self-check
- Could the diff be smaller? No (generated JSON and PNGs are most of it).
- Diff size: about +2185 / -276 lines tracked, plus new files.
