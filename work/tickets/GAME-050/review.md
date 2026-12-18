Verdict: PASS

## Attempt 1 — 2026-12-18
Verdict: PASS

Reviewed: branch `claude/zen-newton-sm297o`, implementation commit `d4ea39e2`, diffed against `origin/main`
(`git diff origin/main...HEAD`: 34 files, of which 31 are in `d4ea39e2`; the rest are the plans commit `bc4b6dbc`).

### Checks (run by reviewer)
- `pnpm format:check`: exit 0. "All matched files use the correct format." (2711 files)
- `pnpm typecheck`: exit 0. "Types generated successfully", tsc clean.
- `pnpm check:layers`: exit 0. "check-layers: 2579 files, no violations"
- `pnpm test`: exit 0. "Test Files 1016 passed | 1 skipped (1017)", "Tests 10902 passed | 7 skipped (10909)"
- `pnpm build`: exit 0. The route table was printed and the build finished.
- `pnpm test:db` was not run: no DB is touched, and there is no schema or seed change.

### Independent verification (reviewer scripts, scratchpad, not committed)
- **No other atlas frame changed:** I compared `origin/main:public/sprites/office.{json,png}` with the branch atlas
  frame by frame: metadata without x/y, `meta.sources` and RGBA pixels. Result: old 574 frames, new 590, 16 added, all
  `pet.snake_white.*`. 0 mismatches. The atlas grows from 1024x635 to 1024x652. This does not rely on the implementer's
  fixture.
- **Only the palette differs:** in the committed atlas, the alpha of every `pet.snake_white.<n>` pixel equals the alpha
  of `pet.snake.<n>` (0 differences over 16 frames). The colour mapping snake → white is a function with 0 conflicts:
  `#4ea56b→#e9ecef`, `#7cc893→#ffffff`, `#337a4d→#c6ccd4`. Outline/eye `#2a3140`, belly `#f3e6d0`, tongue `#d64a52`
  and blush `#e8b8a0` are unchanged.
- **Code path:** the white snake has no grid of its own. `scripts/sprites/pets.mjs:180` `SHAPE.snake_white = "snake"`.
  The only two hard-coded snake checks now use `SHAPE[id] === "snake"` (`pets.mjs:1161`, `pets.mjs:1212`). No `SN_*`
  grid, `snakeWalkE`, `buildFrame` or other legend is in the diff. The legend is at `pets.mjs:154-166` and has the same
  keys as `snake`. A grep of `src/**` (non-test) for `snake` finds only `src/lib/sprites/wardrobe.ts:66` and
  `src/lib/wardrobe/seed.ts:36` (existing, untouched), so the renderer has no snake-specific branch that the new id
  would miss.

### Acceptance criteria
- [x] `pet.snake_white.*` frames exist in the atlas, with the same sizes, anchors and frame count as `pet.snake.*`.
  Evidence: `scripts/sprites/pets.test.ts:501` describe "white snake (GAME-050)" › "snake_white in the committed
  manifest: 16 frames, each with the size, anchor, tiles and head of its pet.snake frame" passes. 16 `keys.json`
  entries start at `src/lib/sprites/keys.json:4935`. The existing export/committed-atlas byte tests pass.
- [x] Pixel for pixel, the White snake is the Snake with only the palette changed (test). Evidence: `pets.test.ts`
  › "snake_white is the snake with only the palette changed …" (same letter grid, same alpha, each pixel coloured by
  its legend, at least one differing pixel per frame) passes, and the reviewer's atlas check above agrees.
  "PET_LEGENDS.snake_white literal" and "PET_BANDS.snake_white equals PET_BANDS.snake" also pass.
- [x] No other atlas frame changes (fixture test). Evidence: `scripts/sprites/committed-atlas.test.ts:674` "every
  pre-GAME-050 frame is unchanged" passes (574 before + 16). The five earlier fixture tests widen only their totals and
  allow-lists, by `GAME_050_KEYS`. The reviewer's independent diff against `origin/main` agrees.
- [x] The review sheet shows both snakes side by side. Evidence: `work/tickets/GAME-050/screenshots/snakes.png`, which
  I opened. The Snake row sits above the White snake row in every column (walk s/e/n/w, sit s/e/n/w, sleep, 2x and 1x)
  on both panels. On the light panel, the dark outline separates the white body from the floor. The belly cream, the
  grey spots and the red tongue are visible. On the dark panel the snake reads clearly white. No frame vanishes. The
  test "the GAME-050 sheet: buildPreview(['snake','snake_white']) … equals the committed screenshot" pins the file.
  Linking it in the PR is the orchestrator's step.
- [x] Lib `PET_IDS` is untouched and there is no migration. Evidence: `git diff origin/main...HEAD -- db
  src/lib/sprites/wardrobe.ts src/lib/wardrobe` is empty. `pets.test.ts:85` is the planned prefix test with the
  remainder `["snake_white"]`.
- [x] The golden snapshot diff adds only snake_white lines. Evidence:
  `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` has 128 `+` lines and 0 `-` lines, and every
  added line contains `pet.snake_white.` (4 hunks: 2 × 48 in G1, 2 × 16 in G3).
- [x] Forced literals: `src/lib/sprites/registry.test.ts:40` is 161. `src/ui/announcements/officeScene.ts:8`
  `OFFICE_ATLAS_VERSION = "0fe54cc6710a"`, and the version test passes. `src/lib/sprites/pet.test.ts:144` adds the
  snake_white key to the not-flying list.
- [x] Style guide: `docs/art/style-guide.md:420-468` lists the id, the palette and "White snake = snake" bands.

Ming verification (D138, before merge, not the reviewer's): Ming judges `screenshots/snakes.png` as "bạch xà" and
answers Decisions 1-6 of the plan (eye colour default dark, alternative albino red `#d64a52`).

### Scope
Every changed file is in the plan's file list. `work/tickets/GAME-050/ticket.md` changes only its State, and
`work/tickets/GAME-051/plan.md` comes from the plans commit. No High path is touched. `work/backlog.md` is untouched.

Impl-log deviations, all accepted:
1. The "reads white" test holds `L` (`#f3e6d0`) to 0xd0 instead of 0xe0. The plan's own palette has blue 0xd0, so
   the plan test was internally inconsistent. The palette follows the plan.
2. The pre-GAME-050 fixture test could not pass before the art existed, because it asserts 16 new keys. Only the
   order of work changed.
3. The golden snapshot gained 128 lines, not the planned "+48". The impl-log records this in its Files table. The
   plan underestimated the count because there are two snapshots, each listing the keys twice. All the added lines
   are snake_white.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: only `scripts/`, data, docs, tests and one constant in `src/ui/announcements` change, and
`check:layers` is clean. R2: no schema change. R3, R6 and R7: not applicable. R4: within the plan. R5: checks are
green and there are new tests.

### Blockers from review agents
None.

### Nits (do not block)
- `impl-log.md` "Deviations" lists two items. The snapshot line count (128 vs. the planned 48) appears only in the
  Files table. It would be clearer under Deviations.

### Follow-ups (out of scope)
- GAME-051: add `snake_white` to the lib `PET_IDS`, `wardrobe.test.ts` and `PET_NAMES` ("White snake"), restore
  equality in `pets.test.ts:85` (remainder `[]`) and seed the shop item.
