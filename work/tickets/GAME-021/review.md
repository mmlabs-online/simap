## Attempt 1 — 2026-12-05
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1597 files).
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1495 files, no violations".
- `pnpm test` — exit 0; "Test Files 588 passed | 1 skipped (589)", "Tests 5894 passed | 7 skipped (5901)". Matches impl-log. The 27 tests in the four touched test files pass (verbose run).
- `pnpm build` — exit 0.

### Acceptance criteria
- [x] Templates match the frame set per slot — evidence: `src/lib/sprites/wardrobe-template.test.ts › layout equals templateKinds() for top|outfit|headwear|face` (rect, suffix, required identical) and `› required cell counts: 21 / 21 / 3 / 3`; `scripts/sprites/wardrobe-templates.test.ts › equal a fresh render` and `› png size equals the layout size`. The deviation from the planned byte-equality is acceptable: PNG bytes are compared exactly, and the JSON is compared after parsing, because oxfmt formats `public/` JSON (confirmed: `public/wardrobe-templates/face.json` is in oxfmt style, and `format:check` passes). The plan's goal was to keep the committed files in sync with the generator, and this still does that. The generator draws nothing inside the cells (`template.test.ts › every pixel inside every cell is transparent`), so an unchanged template fails `missing_frame`.
- [x] The validator names missing required cells — evidence: `wardrobe-sheet.test.ts › missing_frame lists all empty required cells in template order` (`["walk.e.2","sit.n"]`). Empty optional `w` cells are not listed (`› empty optional cell (w, trim) is not missing`).
- [x] The same validator runs in browser and server — evidence: `src/lib/validate/wardrobe-sheet.ts` imports only `@/lib/*`, with no `server-only`, DOM or Node imports. The input is plain `{width,height,data}`. `check:layers` is clean. `› accepts Uint8Array and Uint8ClampedArray` passes.
- [ ] Validator behaviour matches plan Approach step 3 for the index-colour check — FAILED, see Issue 1.

### Issues
#### Issue 1 — 🔴 blocker — correctness / plan deviation
- **Where**: `src/lib/validate/wardrobe-sheet.ts:54-62` (index-colour loop over the full `data` buffer).
- **Expected**: Plan step 3 (`plan.md:69`) says the pixel rules run "inside the 32 x 32 cell rects only". The index check is one of those rules. It should pass only when at least one alpha-255 pixel **inside a cell rect** is exactly one of the `INDEX_COLOURS`. Content in the gutter, guide or label area must be ignored, as it already is for `missing_frame` and `background_not_transparent`.
- **Actual**: The loop scans every pixel of the sheet. If a recolourable top or outfit has no index colour in any cell but has a single index-colour pixel in the gutter or label strip, it passes `no_index_colours`. GAME-022 would accept that item, and it would never take the member's colour, which is exactly what VIS-07's `no_index_colours` exists to prevent. This is also inconsistent with the validator's own rule and test that gutter content is ignored (`wardrobe-sheet.test.ts:95`).
- **Fix instruction**: Move the index-colour search into the per-cell loop. For example, while computing `stats`, set a `hasIndex` flag on alpha-255 pixels that match `INDEX_COLOURS`, and check `stats.some((s) => s.hasIndex)` only when `recolourable` and slot is top or outfit. Add a test to `wardrobe-sheet.test.ts`. It should build a recolourable `top` sheet whose cells use `OTHER`, put one `INDEX_COLOURS[0]` pixel at the gutter (for example x=0, y=0), and expect `{ ok: false, code: "no_index_colours" }`. Write that test first and confirm it fails against the current code.

### Rules (CLAUDE.md)
No violations found. R1: the new lib files import only lib, and `check:layers` is clean. R3: not applicable. R4: every changed file is in the plan's file list, and no High path is touched (`src/proxy.ts` is unchanged; its matcher already passes `/wardrobe-templates/*` through). R5: checks are green and the new logic has tests (the Issue 1 gap aside). No hex or `rgb(` literals in the new `src` files.

### Blockers from review agents
None.

### Nits (do not block)
- `scripts/sprites/template.mjs` (`writeWardrobeTemplates`) writes `JSON.stringify(..., 2)` output. After `pnpm sprites:template:wardrobe`, `format:check` fails until `pnpm format` runs. Add a note to the CLI log line or the CLAUDE.md command entry ("run `pnpm format` after"), or write in oxfmt style.
- `src/lib/sprites/wardrobe-template.test.ts:15` only asserts `width >= last cell right edge`. An exact width/height check against the generator would be tighter, though `wardrobe-templates.test.ts › png size equals the layout size` already covers it indirectly.
- `WardrobeTemplateCell.label` always equals `suffix` for wardrobe slots. It is harmless but redundant.

### Follow-ups (out of scope)
- Manual download check of `/wardrobe-templates/{top,outfit,headwear,face}.png` from `pnpm dev` (plan lists no Ming verification). The files are static under `public/` and the proxy does not block them.

## Attempt 2 — 2026-12-05
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1597 files).
- `pnpm typecheck` — exit 0. `pnpm check:layers` — exit 0, "check-layers: 1495 files, no violations".
- `pnpm test` — exit 0, "Test Files 588 passed | 1 skipped (589)", "Tests 5895 passed | 7 skipped (5902)". That is attempt 1 plus the one new test. The known flake `scripts/sprites/contact-sheet.test.ts` did not fail in this run.
- `pnpm build` — exit 0.

### Rework of attempt 1 Issue 1 (🔴 index-colour scan outside cell rects) — resolved
- Fix: `src/lib/validate/wardrobe-sheet.ts:34-49` sets `hasIndex` inside the per-cell loop, only for alpha-255 pixels that exactly match `INDEX_COLOURS`. Line 65 checks `stats.some((s) => s.hasIndex)`. The full-buffer scan is gone, so all pixel rules now run inside the 32 x 32 cell rects only (plan step 3).
- Regression test: `wardrobe-sheet.test.ts:130` `no_index_colours when the only index-colour pixel is outside every cell rect`. Pixel (0,0) is outside every `top` cell; the first cell rect starts at [4, 12].
- Failing-before evidence, re-run by the reviewer: I ran the new test file against the attempt-1 validator (commit 77b962c4) in a throwaway worktree. Result: "Tests 1 failed | 12 passed (13)", and the failing test was exactly the new one. With the current code all 13 tests pass. This matches impl-log attempt 2.

### Acceptance criteria
- [x] Templates match the frame set per slot — the evidence is unchanged from attempt 1, and those tests still pass.
- [x] The validator names missing required cells — the evidence is unchanged and still passes.
- [x] The same validator runs in browser and server — the file still imports only `@/lib/*`, and `check:layers` is clean.
- [x] Index-colour check follows plan step 3 — see above.

### Scope
Attempt 2 changed only `src/lib/validate/wardrobe-sheet.ts`, `src/lib/validate/wardrobe-sheet.test.ts` and work files (`git diff 05f2c03b..HEAD --stat`). The full branch diff against `origin/main` is still inside the plan's file list. No High path is touched.

### Rules (CLAUDE.md)
No violations. R1 is clean. R4: the change stays within the rework instruction. R5: checks are green and the fix has a regression test.

### Blockers from review agents
None.

### Nits (do not block)
- `wardrobe-sheet.ts:44`: the inner lambda parameter `c` shadows the outer cell `c` from line 30. This is harmless, but renaming it to `ic` would read more clearly.
- The attempt 1 nits still apply: format after `sprites:template:wardrobe`, the loose width assertion, and the redundant `label`.

### Follow-ups (out of scope)
- Same as attempt 1: a manual download check of `/wardrobe-templates/*.png` from `pnpm dev`.
