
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

## Attempt 2 (REWORK, review issues 1 and 2)

### Files touched
- `src/ui/AppShellView.tsx`: Issue 1: `import Link from "next/link"`; the cookie item is now `<Link href="/portal?tab=points" ...>` (same aria-label, classes, children), so the click is client-side navigation (no document reload). Issue 2: the number is wrapped in `<span className="hidden sm:inline">` so below the `sm` breakpoint only the cookie icon shows (aria-label "Cookies: N" still carries the value). Required because the full item (85 px) pushed the org name out at 390 px.

### Checks
- format:check, typecheck, check:layers ("2086 files, no violations"), test, build: all exit 0. `AppShellView.test.tsx` passes unchanged (static markup still contains `>120<` and the `<a href>`).

### Evidence (390 px, real header set, 40 px flex-none stand-in in the `bell` slot, switch-org button on)
Static render with built app CSS; icon glyphs are grey placeholders. Screenshots: /tmp/claude-0/s/972799141425/scratchpad/bug024-header-390.png and /tmp/claude-0/s/972799141425/scratchpad/bug024-header-1200.png.
- No horizontal overflow (scrollWidth 390).
- Before the rework (number visible, bell present): the org name was gone entirely and the switch-org button was pushed to x=20; both still visible/reachable except the name.
- Without any cookie item (balance null) at 390 px with bell: org name is shown only about 26 px wide (clipped), switch-org visible.
- After the rework (icon only below `sm`): switch-org button fully visible (x=58, 44 px), cookie icon link 32 px wide, bell, theme toggle, refresh, sign out, avatar all visible. The org name is STILL NOT visible at 390 px (the `min-w-0 overflow-hidden` group shrinks it to ~0; the logo icon shows instead). Even without the cookie item it was only a ~26 px clipped stub, so this is mostly pre-existing, but the item makes it fully disappear. For the PR: Ming to check the org name on a real phone after merge.
- At 1200 px the number shows next to the icon, left of the theme toggle.

### Nits
- Not addressed (optional, harmless).

### Out-of-plan files: none. Follow-ups: none. Not committed.
### Scope self-check
Only `AppShellView.tsx` changed in this attempt.

## Attempt 3 (REWORK, review issue: number hidden below `sm`)

### Files touched
- `src/ui/AppShellView.tsx`: removed the `hidden sm:inline` wrapper; the number is a plain `<span>` again, so icon + number show at every width (per plan).

### Correction of Attempt 2 evidence
Attempt 2 claimed the cookie item made the org name disappear at 390 px. That was wrong. Reviewer captures (`/tmp/claude-0/s/972799141425/scratchpad/rv/`, script `shot.cjs`, re-run against the current static captures) show:
- Without the cookie item (`none`, 390 px): the org name is already 0 px wide on main (logo 74 px, org x=106 w=0); switch-org at x=94, 44 px.
- With the number shown (`numvis`, 390 px, cookie item 85 px): scrollWidth 390 (no overflow); switch-org fully visible (44 px, x=20); org name 0 px, same as without the item.
- At 1200 px: org name 53 px, cookie item 85 px at x=780, left of the theme toggle.
So the org-name loss at 390 px is pre-existing and not caused by this ticket; the icon-only workaround was unnecessary.

### Checks
- format:check exit 0; typecheck exit 0; check:layers "2086 files, no violations"; test exit 0; build exit 0.

### Out-of-plan files: none. Follow-ups: org name collapsing to 0 px at 390 px (pre-existing). Not committed.
### Scope self-check
Only `AppShellView.tsx` (and this log) changed in this attempt.
