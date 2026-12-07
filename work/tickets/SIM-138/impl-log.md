## Attempt 1 — 2026-12-07

### Files touched
| File | Required because |
|---|---|
| src/lib/nav.ts | Configurations group model, `children`, `THEME_PAGE_READY=false` flag, `isGroupActive`, `configurationItemsFor` |
| src/lib/nav.test.ts | Updated count/order, group tests, `isGroupActive`, `configurationItemsFor` |
| src/lib/nav-flyout.ts, nav-flyout.test.ts (new) | Pure flyout clamp and its tests |
| src/lib/icons.ts, icons.test.ts | `contrast`, `expand_more`, `tune`; test walks children |
| src/ui/copy/shell.ts, copy.test.ts | Nav labels `configurations`, `theme`; test walks children |
| src/ui/copy/configurations.ts (new) | Cards page copy (D36) |
| src/ui/NavLink.tsx (new) | Link markup extracted from AppShellView, shared with NavGroup |
| src/ui/NavGroup.tsx, NavGroup.test.tsx (new) | Mobile / expanded / rail-flyout variants and tests |
| src/ui/AppShellView.tsx, AppShellView.test.tsx | Use NavLink/NavGroup; new group tests |
| src/ui/configurations/ConfigurationsView.tsx, ConfigurationsPage.tsx, ConfigurationsView.test.tsx (new) | Cards page |
| src/ui/index.ts, src/app/(app)/configurations/page.tsx (new) | Export and route |
| src/ui/page-container.test.ts | Cover the new page |

### Tests added / changed
- nav.test.ts: group admin-only, children order, child hrefs, isGroupActive, configurationItemsFor, order/count updates
- nav-flyout.test.ts: 3 clamp tests
- NavGroup.test.tsx: rail trigger, open flyout, CSS-exclusive variants
- AppShellView.test.tsx: 10 links; no entry for manager/user; expanded open/closed; mobile current
- ConfigurationsView.test.tsx: admin cards, non-admin no-access
- icons.test.ts, copy.test.ts, page-container.test.ts: walk children / new page

### Checks (actual output summary)
- typecheck: pass
- check:layers: 1571 files, no violations
- format:check: all matched files use the correct format
- test: 2 failed | 6349 passed | 7 skipped (the 2 pre-existing scripts/ci-workflows.test.ts failures)
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Shared `useDismiss` hook (flyout copies the HelpFab dismiss effect).
- Escape/outside-click/focus-return behavior is not unit tested (node test env); needs a local run.
- Indent uses `pl-[calc(var(--space-3)+var(--space-8)+var(--space-3))]` because `pl-14` is off the token scale (check-tokens); `max-h` likewise uses `--space-4`.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see git diff --stat of the commit.
