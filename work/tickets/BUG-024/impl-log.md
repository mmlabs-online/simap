
## Attempt 1

### Files touched
- `src/ui/AppShellView.test.tsx`: 5 new tests (regression first). Required: regression test.
- `src/ui/points/own-balance-state.ts` + `.test.ts` (new): pure `balanceFromResult`. Required: plan.
- `src/ui/points/useOwnBalance.ts` (new): hook on `GET /api/points/me`, refetch on pathname/org/gate; null when off or on error.
- `src/ui/copy/shell.ts`: `cookieBalance.label(amount)` (takes the preformatted string so copy does not import `ui/points`).
- `src/ui/AppShellView.tsx`: `cookieBalance?: number | null` prop; link `/portal?tab=points` (cookie icon + `formatPoints`, aria-label "Cookies: N") before `<ThemeToggle />`. Line refs adapted: BUG-023 had removed the banner slot.
- `src/ui/AppShell.tsx`: `useOwnBalance(pathname)` passed as `cookieBalance`.
- `docs/spec-v1.md`: new line in SHL-01 (after the header/nav bullet) and in PTS-05 (end of list).

### Regression test
Written first; `pnpm test src/ui/AppShellView.test.tsx` failed before the fix: 3 failed | 46 passed (the render, balance-0 and grouping tests; the negative tests pass trivially). Passes after.

### Checks
- format:check: exit 0 ("All matched files use the correct format.")
- typecheck: exit 0; check:layers: "2086 files, no violations"
- test: Test Files 817 passed | 1 skipped; Tests 8341 passed | 7 skipped
- build: exit 0

### Evidence
Static render of AppShellView (balance 12345) with built app CSS; icon-font glyphs are grey placeholders (font not loaded offline). Item sits left of the theme toggle, no overflow at 390 px (scrollWidth 390; the org name truncates).
- /tmp/claude-0/s/972799141425/scratchpad/bug024-header-1200.png
- /tmp/claude-0/s/972799141425/scratchpad/bug024-header-390.png

### Notes
- No `src/app/api`, `src/server` or `db` files changed (R4). D86 super-admin: `/api/points/me` answers 200 with spend 0, so the header shows 0 (not run live; per plan/code read).
- Out-of-plan files: none. Not committed (per instruction).

### Follow-ups
- None.

### Scope self-check
Only plan files touched; BUG-023/BUG-025 code left alone.
