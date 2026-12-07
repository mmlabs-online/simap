## Attempt 1 — 2026-12-07
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0 (oxfmt, 1676 files, all formatted).
- `pnpm typecheck && pnpm check:layers` — exit 0; `check-layers: 1571 files, no violations`.
- `pnpm test` — exit 1: `Test Files 1 failed | 616 passed | 1 skipped (618)`, `Tests 2 failed | 6349 passed | 7 skipped (6358)`.
  The 2 failures are `scripts/ci-workflows.test.ts` › "workflows runner choice (D84)" (`release.yml: expected 'ubuntu-latest'
  to be '${{ ((inputs.runner != 'default' && …`). They are pre-existing: reproduced on origin/main in the SIM-137 review
  (fe5901f), and `git diff --quiet origin/main HEAD -- .github scripts` shows this branch changes no workflow or script
  file, so the test inputs are identical to origin/main. Not caused by this diff; matches impl-log exactly.
  Every test touched or added by this ticket passes (includes the `check-tokens` guard run inside `pnpm test`).
- `pnpm build` — exit 0; route table lists `ƒ /configurations`.
- `pnpm test:db` — CI-only; not relevant (no DB/API change).

### Acceptance criteria
- [x] AC1 one Admin-only Configurations entry replaces Device types / Map items / Characters; Managers and Users do not
  see it; URLs unchanged — evidence: `src/lib/nav.ts:74-81` (group, children at `:43-54` keep `/device-types`,
  `/map-items`, `/characters`); `nav.test.ts` › "configurations and its children are admin only", "child hrefs keep
  their URLs", "rail items keep seatMGT order", count 11; `AppShellView.test.tsx` › "admin on /rooms/A1: nav landmark,
  10 links, one aria-current", "manager and user have no Configurations entry or sub-entry links". All pass.
- [x] AC2 expanded group opens/closes, sub-entries in order (3 now, Theme behind `THEME_PAGE_READY=false` per the
  approved plan's staging), open and marked active on their pages — evidence: `NavGroup.tsx:116-155` (toggle `onClick`
  at `:121`, auto-open effect `:94-96`, indicator logic `:143`); `AppShellView.test.tsx` › "expanded group is open on a
  child page with the child current", "expanded group is closed off its pages"; `nav.test.ts` › `isGroupActive` cases.
  Interactive toggle verified by code review (node test env, no jsdom).
- [x] AC3 rail icon opens a flyout with the sub-entries; disclosure button named by its `sr-only` label; closes on
  Escape (focus returns to trigger) and outside click — evidence: `NavGroup.tsx:157-213`, dismiss effect `:110-141`
  (pointerdown outside root, Escape + `trigger.focus()`, focusout leaving root, resize, capture scroll outside flyout,
  pathname change `:97`, link click `:200`); position clamp `src/lib/nav-flyout.ts` + `nav-flyout.test.ts` (3 cases);
  `NavGroup.test.tsx` › "rail trigger is a disclosure button named by its label", "open rail flyout lists the
  sub-entries with a visible heading and hides the tooltip", "variant containers are CSS-exclusive". Real
  keyboard/screen-reader run is listed under Ming verification.
- [x] AC4 mobile entry opens `/configurations`, which lists the sub-pages as cards; Admin only — evidence:
  `src/app/(app)/configurations/page.tsx`, `ConfigurationsPage.tsx` (non-Admin → forbidden view, same pattern as
  `DeviceTypesPage.tsx:24-38`), `ConfigurationsView.tsx`; `ConfigurationsView.test.tsx` (2 tests), `AppShellView.test.tsx`
  › "mobile Configurations entry links to /configurations and is current there"; build shows the route.
- [x] AC5 copy in `src/ui/copy/` and nav model tests updated — evidence: `src/ui/copy/shell.ts` (+configurations, theme),
  new `src/ui/copy/configurations.ts` (`satisfies Record<ConfigChildId, string>`); `copy.test.ts`, `icons.test.ts`,
  no-literals guard and `nav.test.ts` all green.

Ming verification after merge (from plan.md, not verified here; carry to the PR):
- On a real phone, the bottom bar Configurations entry opens the cards page and each card opens its page.
- With VoiceOver, the rail trigger is announced as "Configurations, collapsed/expanded, button" and the flyout links are reachable.
- After SIM-139 merges, Theme appears as the 4th sub-entry and the 4th card (flag flipped there).

### Plan deviation judged: token-guard classes
The plan asked for `pl-14` (sub-entry indent) and `max-h-[calc(100dvh-16px)]` (flyout). Both fail
`scripts/check-tokens.mjs` (`pl-14` is off the spacing scale `{0,1,2,3,4,5,6,8,12}`; `16px` inside `[...]` trips
`arbitrary-px`), which runs in `pnpm test`. The implementer used
`pl-[calc(var(--space-3)+var(--space-8)+var(--space-3))]` and `max-h-[calc(100dvh_-_var(--space-4))]`. With
`tokens.css:101-105` (`--space-3: 12px`, `--space-4: 16px`, `--space-8: 32px`) these give exactly 56 px and
`100dvh - 16px`, the plan's values, and they express the plan's own rationale (12 px padding + 32 px icon + 12 px gap).
Accepted: same rendered result, required by an existing guard, recorded in impl-log, and the AppShellView test asserts
the new class. Not a scope or behaviour change.

### Scope
Every `src/` file in the diff is in the plan's file table; nothing extra. The `work/` changes (`backlog.md`,
`batches/2026-12-06-2.md`, `SIM-137/ticket.md`, `SIM-138/ticket.md`, `impl-log.md`) are orchestrator bookkeeping for
the `/run-batch` session branch, not product scope. No High path touched.

### Issues
None blocking.

### Rules (CLAUDE.md)
No violations found. R1: `page.tsx` imports only `@/ui`; new ui files import `@/lib` and `./`; `src/lib/nav-flyout.ts`
is pure; `check:layers` clean. R2/R3/R6/R7: not touched (no schema, env, server or API change). R4: in plan. R5: checks
green apart from the pre-existing, unrelated ci-workflows failures; new logic (`isGroupActive`, `configurationItemsFor`,
`flyoutPosition`) has unit tests. D36: all copy in `src/ui/copy/`.

### Blockers from review agents
None.

### Nits (do not block)
- `src/ui/NavGroup.tsx:120` — the expanded header always sets `aria-controls={listId}`, but the `<ul>` is only rendered
  when open, so while closed it points at a missing id. The rail trigger already does `flyoutOpen ? id : undefined`;
  the same (or rendering the list with `hidden`) would be cleaner.
- `src/ui/NavGroup.tsx:122,404` — the group buttons lack the `transition-[...] duration-(--duration-ui) ease-out`
  classes the NavLink rows have, so hover colour changes snap instead of easing.
- If the user switches rail → expanded while the flyout is open, `flyoutOpen` stays true (container is `display:none`,
  so harmless; the document listeners stay attached until the next dismiss).
- `AppShellView.test.tsx:453` compares `subHrefs.slice(0, 3)`; a full `toEqual` on the expanded list would also catch
  an unexpected extra entry.

### Follow-ups (out of scope)
- Shared `useDismiss` hook for HelpFab and the rail flyout (impl-log follow-up).
- Interactive tests (Escape, outside click, focus return) would need a DOM test environment; today they rest on code
  review and the manual run.
- `scripts/ci-workflows.test.ts` D84 failures on main (`release.yml` runs-on) need their own ticket/fix.
