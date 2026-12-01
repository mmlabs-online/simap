## Attempt 1 — 2026-12-01

### Files touched
| File | Required because |
|---|---|
| `src/ui/TabBar.tsx` | Underline tablist class gets `overflow-y-hidden` (root cause: overflow-x-auto makes overflow-y auto, 1 px overflow from tab `-mb-px`) |
| `src/ui/layout-blocks.test.tsx` | Regression test |

### Deviation from plan (plan's own fallback)
The plan's primary design (drop `border-b`/`-mb-px`, inset shadow `shadow-[inset_0_-1px_0_var(--color-divider)]`) fixed the
scrollbar and rendered a 2 px underline, but it fails `scripts/check-tokens.test.ts` (3 tests): arbitrary `shadow-[` and
`[..1px..]` are banned by the token guard (2 new violations in TabBar.tsx). So I used the fallback: keep `border-b` and
`-mb-px`, add `overflow-y-hidden` only. Pixel-identical to before (see below), diff is one class.

### Tests added / changed
- `src/ui/layout-blocks.test.tsx` › TabBar › "underline tablist has no vertical overflow: overflow-y-hidden next to overflow-x-auto".
  Written first; failed before the fix: `AssertionError: expected '<div role="tablist" aria-label="Secti…' to contain 'overflow-y-hidden'` (1 failed | 11 passed). Passes after (12 passed).

### One-off Chromium check (not committed; `pnpm build`, CSS `.next/static/chunks/*.css` containing "state-layer", Playwright, TabBar in a flex column 270x500 / 120 wide)
| | before fix | after fix |
|---|---|---|
| 270 px: scrollHeight / clientHeight / overflow-y | 44 / 43 / auto (scrollbar) | 44 / 43 / hidden (no scrollbar) |
| 120 px: scrollWidth / clientWidth | 182 / 120 (scrolls horizontally) | 182 / 120 (still scrolls) |
| outer tablist height | 44 | 44 |
| bottom rows under selected tab (rgb) | row4 237,91,53 (accent), row5 232,236,224 (divider) | identical |
| bottom rows under unselected tab | row4 bg, row5 divider | identical |
Note: the "before" underline was already visually 1 px accent + 1 px divider (the tab's last px is clipped at the padding box), so `overflow-y-hidden` changes nothing visually. The primary design would have made the underline 2 px, i.e. a visual change.

### Checks (actual output summary)
- typecheck: exit 0
- check:layers: 1162 files, no violations
- format:check: All matched files use the correct format.
- test: Test Files 451 passed | 1 skipped; Tests 4483 passed | 7 skipped
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: +11 / -1 lines (one class, one test)
