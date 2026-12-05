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
