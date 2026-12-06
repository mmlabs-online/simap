
## Attempt 1

### Regression test (written first)
`src/ui/roomlayout/paint.test.ts` > `paintRoom mine highlight (LAY-06)`: both tests ("paints the mine seat as a faint outline, no fill", "small box: line width clamps...") FAILED on HEAD before the fix (2 failed, no `outline` op existed; HEAD painted one full-box fillRect). Pass after the fix.

### Files touched
- `src/ui/roomlayout/paint.ts`: `tint` branch replaced by `outline` branch (4 non-overlapping edge fillRects, lw = round(2*zoom) clamped, alpha `OUTLINE_ALPHA = 0.2`, `STATUS_DOT.mine`) - the fix.
- `src/ui/roomlayout/paint.test.ts`: regression tests; dropped `TINT_ALPHA` import.
- `src/lib/sprites/placement.ts`: DrawOp `tint` -> `outline` (type, emit, comment) - not a tint anymore.
- `src/lib/sprites/placement.test.ts`: `"tint"` -> `"outline"`, test renamed.
- `docs/art/style-guide.md`: section 6 My seat row.
- `work/decisions.md`: D150 (D149 was the last).

### Checks
- format:check: pass; typecheck: pass; check:layers: 1546 files, no violations; build: pass.
- pnpm test: 3 failed in full run: 2 known unrelated (`scripts/ci-workflows.test.ts`, release.yml from #305, fail on main too, untouched) + 1 of my own new tests (test bug, fixed after); re-run of `src/ui/roomlayout src/lib/sprites`: 848 passed.

### Out-of-plan files
None.

### Follow-ups
None.

### Scope self-check
Only plan files changed; no refactors.
