Verdict: PASS
## Attempt 1 — 2026-12-04

Diff base `origin/feature/change-game-ui...HEAD` (branch `ticket/GAME-016`), plan Revision 2 (Ming option 2, ticket.md Notes 2026-12-04).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format. Finished in 111ms on 1482 files".
- `pnpm typecheck` — exit 0 (route types generated, tsc clean).
- `pnpm check:layers` — exit 0, "check-layers: 1385 files, no violations".
- `pnpm test` — exit 0, "Test Files 547 passed | 1 skipped (548)", "Tests 5463 passed | 7 skipped (5470)" (equals impl-log).
- `pnpm build` — exit 0.
- `pnpm test:db` — n/a (no schema change).

Independent reproductions (in a scratch copy of HEAD from `git archive`, nothing in the repo written):
- Generator determinism: `node scripts/sprites/wardrobe.mjs`, `sprites:derive assets/art/derive/wardrobe-*.json`, oxfmt → all 4 `wardrobe-*.json`, all 4 `derived/wardrobe-*.png` and `assets/art/sprite-map.json` byte-identical to the committed files.
- Atlas: `pack({ keepAtlas: <base atlas from origin/feature/change-game-ui> })` → `office.png` and `office.json` byte-identical to the committed `public/sprites/*` (so the committed atlas is exactly the base atlas plus the new art).
- Fixture: recomputed `frameDigest` + w/h/anchor/head/tiles/blocks/source for all 249 keys of the base atlas → 0 differences from `scripts/sprites/fixtures/atlas-before-game-016.json`.
- keys.json: all 249 base entries unchanged, 138 new entries all of shape `{group: avatar, dir: null, layer: avatar, tiles: null, blocks: false, shadow: false, optional: true}`, file sorted. sprite-map.json: no existing sprite or source changed; +138 sprites, +1 source `wardrobe`, +1 `_doc` line.
- Contact sheets: re-rendered with the impl-log commands → `contact-wardrobe.png` (706x9232) and `contact-wardrobe-1x.png` (450x4624) byte-identical to the committed ones.

### Acceptance criteria
- [x] 1. Each item has all required frames or valid fallbacks — evidence: `scripts/sprites/wardrobe.test.ts` › "every bundled item has all its keys in the committed atlas and the registry …" and › "every item resolves to its own frame in every pose and direction, nothing missing; a hat in w is its own e frame mirrored by its width" (7 styles × 2 skins × 7 items × 4 dirs × 10 poses, `missing === []`, hat in `w` = own `e` flipped at `dx = 24 - w`); › "outfit stand and walk frames are 32x32 …"; `src/lib/sprites/wardrobe.test.ts` › "itemKeyPrefix and itemKeys …" (32 / 3 / 4 keys); › "WARDROBE_KEYS = …" (138). All green in my run.
- [x] 2. Brimmed hats draw trimmed hair — evidence: `wardrobe.test.ts` › "every trim-mode hat draws avatar.hair.<s>.trim.<d> …", › "no hair pokes out above a trim hat", › "trim clears hair only under or above the hat (no bare scalp) …", › "TRIM_CUT equals the per-column rule over the derived hat sheet"; `src/lib/sprites/wardrobe.test.ts` › "both brimmed caps are trim". Trim pixel counts I measured from `wardrobe-hair-trim.png` equal impl-log's full − cleared counts for every style/direction.
- [ ] 3. Ming approved the contact sheet — not reviewer-verifiable (D138); the PR must carry it. Sheets exist, are rendered from the committed atlas (verified byte-identical above) and show every item: 3 outfits and 2 glasses on two looks each, both caps on all 7 hair styles.
- [x] T1. Pre-existing frames unchanged, `--keep-atlas` only — evidence: `committed-atlas.test.ts` › "every pre-GAME-016 frame is unchanged" (249 fixture keys, frame count 249 + 138) and › "pack --keep-atlas over the committed atlas reproduces office.png and office.json byte for byte"; plus my independent fixture and repack reproductions above.
- [x] Renderer change (A13) — `src/lib/sprites/character.ts:241` is the approved one-liner (+1 comment line); pinned by `character.test.ts` › "a w override wins" (dx 7 → 13) and new › "a flipped wide head layer on an unflipped body mirrors by its own width" (e dx 8, w dx 5 flipped, 16 px head stays 8). The `headAt.flipped` branch is unchanged; no committed grouped layer is flipped on an unflipped body other than the new hats.

### Specific checks requested
- `w` hat placement: resolver gives `avatar.headwear.<id>.e`, flip true, dx 5 in every `w` pose (test above); › "the mirrored e hat in w covers the columns of the source w block" confirms x5-23 (peaked) / x5-22 (baseball). On the zoomed 2x sheet the visor is in front (left) and the dome sits centred on the head in `w`, matching `e`.
- Trim hair: per-column `TRIM_CUT` (`scripts/sprites/wardrobe.mjs` `TRIM_CUT`), one set for both caps, `TRIM_GRIDS` empty; recomputed from the derived hat sheet by the test. On the zoomed sheet no hair shows above either cap and no bald band, all 7 styles × 4 dirs.
- Key completeness per item: `itemKeys` (lib) and `WARDROBE_KEYS` (generator) are tied by test; every key is in atlas, registry (optional, avatar) and sprite-map (`wardrobe`, scale 1).
- CREDITS.md: MetroCity row and the v2 note updated, no `|` in cells, pack/URL/licence unchanged (`credits.test.ts` green). Style guide: §5 items paragraph, §7 Avatars row, §8b "Wardrobe (GAME-016)" added as planned.

### Out-of-plan files (deviations)
- `scripts/sprites/placeholders.mjs:45-47` (+3 `SUB` lines) — necessary: `drawPlaceholder` walks the key prefix until it finds a `SUB` entry and destructures `SUB[base]` (placeholders.mjs:505-507); the new `avatar.top/headwear/face` keys have none, so every `--no-map` pack would throw. Plan A9's "not changed" was wrong; three 32×32 entries matching the existing avatar ones are the minimal fix. Justified in impl-log.
- `src/lib/sprites/avatar-walk.test.ts:33-38` — necessary: the test equates `walkFrameKeys()` with every registry `avatar.*.walk.*.{0,1}` key, which now includes the outfits' own walk keys; excluding `avatar.top.` is the minimal change and does not weaken the base expectation (still 40 keys). Fits the plan's "other tests … avatar expectation" row (different candidate file). Justified in impl-log.
- No High path touched.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `src/lib/sprites/wardrobe.ts` is pure lib (type-only import from `./character`), check:layers clean. R2/R6/R7 n/a. R3 n/a. R4: two out-of-plan lines justified above. R5: checks green, new logic tested.

### Blockers from review agents
None.

### Nits (do not block)
- `scripts/sprites/wardrobe.mjs:11` imports `BLINK_GRIDS` but only names it in a comment (line 157); unused import.
- `docs/art/style-guide.md:111` "mirrored by its own width in `w` (`dx = 24 - w`), never left of the head origin" reads as if the flipped `w` frame never starts left of x8, but it does (dx 5). Intended meaning: the cut frame (s/e/n) never starts left of the head origin; reword when next touched.
- Contact-sheet observations for Ming (AC 3, not defects of this diff): the glasses `n` frame (4 temple pixels at y13) is drawn under the hair layer (SLOTS order face < hair) and is fully hidden on styles 2-7, visible only on style 1 (A5); the peaked cap covers most of the forehead/eyes in `s` (MetroCity's own drawing); styles 3 and 5 keep their side hair below the brim as intended; outfit sit/type/trans line up with the lowered body on all sampled looks; `casual` takes both sample shirt colours (blue, red).

### Follow-ups (out of scope)
- Own `w` hat frames need anchor support for grouped layers in `character.ts` (A8).
- A body with head x ≠ 8 would shift a flipped grouped layer by `2 * (8 - x)` (A13).
- If Ming wants the glasses visible from behind on all styles, the `n` frame needs a different design or a slot-order rule (A5).
- Extras from A1 (navy uniform, red helmet, blue uniform).
