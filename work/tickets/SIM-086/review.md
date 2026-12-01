## Attempt 1 — 2026-12-01
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — pass ("All matched files use the correct format.")
- `pnpm typecheck && pnpm check:layers` — pass ("check-layers: 1162 files, no violations")
- `pnpm test` — pass (451 files passed / 1 skipped; 4468 tests passed / 7 skipped), matches impl-log
- `pnpm build` — pass; compiled CSS (`.next/static/chunks/*.css`) has the `md:rail:*` rules as
  `@media (min-width:800px){ html[data-nav=collapsed] .x }` plus `@media (max-width:1279px){ html:not([data-nav]) .x }`;
  specificity (0,2,1) beats the base `md:` utilities, as it should
- `pnpm test:db` — not run (CI-only, no schema change)

### Acceptance criteria
- [ ] 1. Toggle with accessible name and `aria-expanded`; mouse or keyboard switches — markup: `AppShellView.test.tsx › renders a toggle with an accessible name and aria-expanded` (pass); `SidebarToggle.tsx` uses `IconButton` (a real button, so keyboard works). The click/flip path has no test (no DOM in Vitest) and no browser run was done. It also breaks when storage is blocked, see Issue 1. NOT MET until Issue 1 is fixed and the click path has a test.
- [x] 2. Rail keeps icon, badge, indicator; label is a tooltip on hover/focus and the accessible name — `AppShellView.test.tsx › keeps label, indicator and a tooltip per entry for the rail` (pass); `AppShellView.tsx:110` label `md:rail:sr-only` (still in the a11y tree), `:113-119` tooltip `aria-hidden` with `group-hover`/`group-focus-visible`, badge sr text unchanged at `:120-125`, badge and indicator unchanged
- [x] 3. No stored choice: collapsed below 1280, expanded from 1280 — `sidebar.test.ts › defaultCollapsed` (1279 true, 1280 false); CSS `@media (max-width:1279px) html:not([data-nav])` in the build output
- [ ] 4. Choice kept and wins on reload; storage failure falls back without errors — `sidebar.test.ts › read/write storage` and `› SIDEBAR_INIT_SCRIPT` (pass, incl. throwing storage); the toggle's click path can still throw, see Issue 1. FAILED.
- [x] 5. No flash; mobile bar unchanged — `layout.tsx:41-46` inline script in `<head>` with nonce; the no-choice default is pure CSS; all new classes are under `md:` (toggle wrapper `hidden md:flex`, tooltip `hidden … md:rail:block`); the existing bottom-bar tests still pass. A browser run was not done (see Ming verification)
- [x] 6. Copy in `src/ui/copy/` and spec SHL-03 — `src/ui/copy/shell.ts` `sidebar`; `docs/spec-v1.md` SHL-03 plus a changelog row; it matches D95 (`work/decisions.md:102`)

Ming verification after merge (from plan): real 1024 px laptop and wide monitor: default state, toggle, reload; one private window.

### Issues
#### Issue 1 — 🔴 blocker — correctness (AC 4, blocked storage)
- **Where**: `src/ui/SidebarToggle.tsx:37` (`writeStoredSidebar(localStorage, next);`)
- **Expected**: With blocked storage the toggle still works and raises no errors (AC 4). Only the choice is not kept.
- **Actual**: The `localStorage` global is read *outside* the helper's try/catch. When storage is blocked (for example Chrome with site data/cookies blocked), the `window.localStorage` getter itself throws `SecurityError`. `dataset.nav` has already changed by then, but `setState(next)` never runs. The error reaches the console uncaught, and `state` stays put. So after the first collapse, `expanded` stays `true`, the button keeps saying "Collapse menu" with `aria-expanded="true"`, and every later click sets `collapsed` again. The member cannot expand the sidebar any more.
- **Fix instruction**: Move the click logic into a pure, testable helper in `src/lib/sidebar.ts`, for example `applySidebarChoice(root: { dataset: DOMStringMap | Record<string,string> }, getStorage: () => Pick<Storage,"setItem">, next: Sidebar): void`. It sets `root.dataset.nav = next`, then calls `getStorage()` and `setItem` inside one try/catch. In `SidebarToggle.toggle`, call `applySidebarChoice(document.documentElement, () => localStorage, next)` and then `setState(next)`. Add `sidebar.test.ts` cases: (a) the dataset is set and storage written; (b) a `getStorage` that throws does not throw and the dataset is still set; (c) a throwing `setItem` behaves the same. That also gives the toggle's click path unit evidence for AC 1 and R5.

#### Issue 2 — 🟡 should-fix — regression on short viewports
- **Where**: `src/ui/AppShellView.tsx:65` (`md:rail:overflow-visible` on `<nav>`), inside the `h-dvh … overflow-hidden` shell (`:54`)
- **Expected**: Every nav entry stays reachable in the rail, as it is in the expanded sidebar (which scrolls).
- **Actual**: In the rail the nav loses `overflow-y-auto`. An Admin sees about 12 entries (about 48 px each, plus the logo/toggle row), roughly 660 px. On a short desktop viewport, such as 1366x768 at 125 % zoom (which is also the rail by default because it is below 1280 px), the last entries (Map items, Room editor) are clipped by the shell and cannot be scrolled to.
- **Fix instruction**: Keep the rail scrollable when the viewport is short. For example, change it to `md:rail:overflow-visible md:rail:[@media(max-height:720px)]:overflow-y-auto` (or the equivalent arbitrary variant that Tailwind v4 accepts; check the compiled CSS). On short screens the tooltips may then be clipped, but the accessible names stay. Note the trade-off in impl-log.

### Rules (CLAUDE.md)
- R1, R3, R6, R7: not touched; `check:layers` is clean (`src/lib/sidebar.ts` is pure, the toggle is UI).
- R4: one out-of-plan file, `src/lib/icons.ts` (adds `left_panel_close`, `left_panel_open`). It is justified in impl-log: `Icon` only accepts listed names and `iconFontHref` subsets the font by `ICON_NAMES`. The list stays alphabetical and `icons.test.ts` passes. Accepted.
- R5: the toggle's click/storage/`data-nav` logic has no test. Issue 1's fix instruction covers this.

### Blockers from review agents
None

### Nits (do not block)
- 💭 `SidebarToggle` renders "Collapse menu" / `aria-expanded="true"` until its effect runs, so in the rail the icon and label flip once on hydration (noted by the implementer). You could instead render the button with `state === null` as the placeholder icon and no `aria-expanded` until it is known, like `ThemeToggle`'s `null`.
- 💭 The ticket asks that the width transition respect `prefers-reduced-motion`. No width transition was added, so nothing is needed; say so in impl-log.
- 💭 The plan listed `src/ui/AppShell.tsx`, which is untouched. That is recorded in impl-log, fine.

### Follow-ups (out of scope)
- `ThemeToggle.tsx:19` has the same unguarded `writeStoredTheme(localStorage, …)` pattern (pre-existing). Under blocked storage the theme toggle would also throw and stop updating its state. Fix it with the same helper approach in a separate ticket or /solo.

## Attempt 2 — 2026-12-01
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — pass
- `pnpm typecheck && pnpm check:layers` — pass ("check-layers: 1162 files, no violations")
- `pnpm test` — pass (451 files passed / 1 skipped; 4471 tests passed / 7 skipped), matches impl-log attempt 2 (+3 tests)
- `pnpm build` — pass. In the compiled CSS, `md:rail:short:overflow-y-auto` is inside the `@media (min-width:800px)` wrapper as
  `@media (max-height:720px){ html[data-nav=collapsed] .x }` and `@media (max-width:1279px){ @media (max-height:720px){ html:not([data-nav]) .x } }`.
  It comes after `md:rail:overflow-visible` with the same specificity, so it wins on short viewports.
- `pnpm test:db` — not run (CI-only, no schema change)

### Acceptance criteria
- [x] 1. Toggle with accessible name and `aria-expanded`; mouse or keyboard switches — `AppShellView.test.tsx › renders a toggle with an accessible name and aria-expanded` (pass). The click path is now `applySidebarChoice` (`src/lib/sidebar.ts:40-51`), tested by `sidebar.test.ts › applySidebarChoice › sets data-nav and stores the choice` (pass). `SidebarToggle.tsx:34-38` calls it, then `setState(next)`. It is an `IconButton`, so the keyboard works.
- [x] 2. Rail keeps icon, badge and indicator; the label is a tooltip and the accessible name — unchanged since attempt 1 (pass)
- [x] 3. No stored choice: collapsed below 1280, expanded from 1280 — unchanged since attempt 1 (pass)
- [x] 4. The choice is kept and wins on reload; storage failure falls back without errors — `sidebar.test.ts › applySidebarChoice › does not throw and still sets data-nav when the storage getter throws` and `› … when setItem throws` (pass). The `localStorage` global is now read inside the try (`() => localStorage` thunk), so `setState` always runs. Read/init-script cases are unchanged and pass.
- [x] 5. No flash; mobile bar unchanged — unchanged since attempt 1. The new `short:` rule is under `md:` only.
- [x] 6. Copy in `src/ui/copy/` and spec SHL-03 — unchanged since attempt 1

Ming verification after merge (from plan): on a real 1024 px laptop and a wide monitor, check the default state, the toggle and a reload, plus one private window. Also check a short desktop viewport (about 720 px tall): the rail scrolls.

### Issues
None. Attempt 1 Issue 1 is fixed as instructed. Attempt 1 Issue 2 is fixed with a named `@custom-variant short` (`src/app/globals.css:34-35`), because the token guard refuses px in arbitrary brackets. The trade-off (tooltips can clip while the rail scrolls) is noted in impl-log.

### Rules (CLAUDE.md)
No violations found. R1: `applySidebarChoice` is pure lib, and `check:layers` is clean. R4: the rework touches only the files of the two issues (diff `d993d89..HEAD`). R5: the new logic has tests.

### Blockers from review agents
None

### Nits (do not block)
- 💭 The hydration flip of the toggle icon and label (attempt 1 nit) is still there.
- 💭 `applySidebarChoice`'s outer try wraps `writeStoredSidebar`, which already catches internally. That is harmless, and it is needed for the getter.
- 💭 The import list in `SidebarToggle.tsx` is no longer alphabetical (`applySidebarChoice` comes after `SIDEBAR_EXPAND_MIN_WIDTH`). oxfmt accepts it.

### Follow-ups (out of scope)
- `ThemeToggle.tsx:19` has the same unguarded `localStorage` access (carried over from attempt 1).
