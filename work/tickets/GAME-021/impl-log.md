## Attempt 1 — 2026-12-05

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/wardrobe-template.ts` | pure cell layout per slot |
| `src/lib/validate/wardrobe-sheet.ts` | pure validator |
| `src/lib/validate/wardrobe-sheet.test.ts`, `src/lib/sprites/wardrobe-template.test.ts`, `scripts/sprites/wardrobe-templates.test.ts`, `scripts/sprites/template.test.ts` | tests (R5) |
| `scripts/sprites/template.mjs` | `writeWardrobeTemplates` and `--wardrobe` flag |
| `public/wardrobe-templates/{top,outfit,headwear,face}.{png,json}` | generated, served for download |
| `package.json`, `CLAUDE.md` | script `sprites:template:wardrobe`, listed in Commands |

### Tests added / changed
- wardrobe-sheet.test.ts (12 tests per plan), wardrobe-template.test.ts (layout equals templateKinds, required counts 21/21/3/3), wardrobe-templates.test.ts (committed equals fresh render, PNG size), template.test.ts (writeWardrobeTemplates).

### Checks (actual output summary)
- typecheck: pass; check:layers: pass
- format:check: pass
- test: Test Files 588 passed | 1 skipped; Tests 5894 passed | 7 skipped
- build: pass

### Out-of-plan files
None.

Note: committed JSON sidecars are oxfmt-formatted (format:check covers public/), so the byte-equality test compares PNG bytes and parsed JSON.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +450 lines plus generated files.

## Attempt 2 — 2026-12-05 (REWORK)

Fixes review Issue 1 (blocker): the index-colour check now scans only inside the 32x32 cell rects.

### Files touched
- `src/lib/validate/wardrobe-sheet.ts` — required because: the per-cell loop now sets `hasIndex` for alpha-255 pixels equal to an `INDEX_COLOURS` entry; `no_index_colours` checks `stats.some((s) => s.hasIndex)`. The full-buffer scan is removed.
- `src/lib/validate/wardrobe-sheet.test.ts` — required because: regression test `no_index_colours when the only index-colour pixel is outside every cell rect` (recolourable top, cells use OTHER, one `INDEX_COLOURS[0]` pixel at x=0,y=0).

### Regression test
Written first. Before the fix: `wardrobe-sheet.test.ts` -> "Tests 1 failed | 12 passed (13)" (the new test failed, the gutter pixel was accepted). After the fix it passes.

### Checks
- `pnpm format:check` exit 0
- `pnpm typecheck` exit 0
- `pnpm check:layers` exit 0 (1495 files, no violations)
- `pnpm test` exit 0
- `pnpm build` exit 0

### Out-of-plan files
None.

### Follow-ups
Review nits left untouched (not in scope for this rework).

### Scope self-check
Only the two files above changed.
