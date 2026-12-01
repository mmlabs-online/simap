
## Attempt 1 — 2026-12-01

### Files touched
| File | Required because |
|---|---|
| src/lib/sidebar.ts, sidebar.test.ts | New pure helper and tests (plan) |
| src/ui/SidebarToggle.tsx | Client toggle (plan) |
| src/ui/AppShellView.tsx | Toggle, rail variants, tooltip (plan) |
| src/ui/AppShellView.test.tsx | New rail cases; logo class assertion updated for `md:rail:hidden` |
| src/ui/copy/shell.ts | `sidebar` copy (D36) |
| src/app/layout.tsx | Init script before paint |
| src/styles/tokens.css, src/app/globals.css | `--size-sidebar-rail`, `--spacing-sidebar-rail`, `rail` custom variant |
| src/lib/color/tokens.test.ts | Guard lists |
| docs/spec-v1.md | SHL-03 and changelog row |
| src/ui/AppShell.tsx | Untouched (state is DOM-attribute based) |

### Tests added / changed
- sidebar.test.ts: parseSidebar, defaultCollapsed, resolveSidebar, read/write storage, SIDEBAR_INIT_SCRIPT
- AppShellView.test.tsx › sidebar rail: toggle name and aria-expanded, tooltip/sr-only label/indicator per entry, signed-out has no toggle
- Click flipping is not unit-tested: Vitest runs in the node environment (no DOM); it needs the reviewer's local run.

### Checks (actual output summary)
- typecheck: pass; check:layers: pass
- format:check: pass
- test: 451 files passed, 4468 tests passed, 7 skipped
- build: pass; compiled CSS contains the `html:not([data-nav])` rail variants

### Out-of-plan files
- src/lib/icons.ts: added `left_panel_close` and `left_panel_open` (Icon only accepts listed names).

### Follow-ups (noticed, not done)
- The toggle's first render is "expanded" until the effect runs, so its icon can flip once on hydration in the rail.
- No browser run done here (hover, Tab, reload at 1024/1440 px).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see git diff --stat

## Attempt 2 (REWORK) — 2026-12-01

### Files touched
- src/lib/sidebar.ts: new `applySidebarChoice(root, getStorage, next)`; sets `data-nav`, then reads the storage getter and writes inside one try/catch (Issue 1).
- src/ui/SidebarToggle.tsx: `toggle` calls `applySidebarChoice(document.documentElement, () => localStorage, next)` then `setState(next)`, so blocked storage no longer stops the state update (Issue 1).
- src/lib/sidebar.test.ts: 3 cases for `applySidebarChoice` (sets and stores; throwing getter; throwing `setItem`).
- src/app/globals.css: `@custom-variant short (@media (max-height: 720px))`. An arbitrary `[@media(max-height:720px)]` variant is refused by the token test (no px in brackets), so a named variant is used (Issue 2).
- src/ui/AppShellView.tsx: nav gets `md:rail:short:overflow-y-auto` after `md:rail:overflow-visible` (Issue 2).

### Tests added
- sidebar.test.ts › applySidebarChoice (3 cases).

### Checks
- format:check: pass; typecheck: pass; check:layers: pass (1162 files, no violations)
- test: 451 files passed / 1 skipped; 4471 tests passed / 7 skipped
- build: pass; compiled CSS has `@media (max-height:720px){html[data-nav=collapsed] .md\:rail\:short\:overflow-y-auto{...}}` and the `html:not([data-nav])` form, placed after `rail:overflow-visible`, so it wins.

### Notes
- Trade-off (Issue 2): on viewports 720 px or lower the rail nav scrolls, so tooltips can be clipped there; the accessible names stay.
- Nit on reduced motion: no width transition was added, so nothing is needed.
- Not done (nit): the hydration icon flip.

### Out-of-plan files
- None new.

### Follow-ups
- ThemeToggle.tsx has the same unguarded `localStorage` pattern (pre-existing, from review).

### Scope self-check
- Only the two review issues were fixed.
