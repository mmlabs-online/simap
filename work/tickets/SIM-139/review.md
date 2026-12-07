# Review — SIM-139

## Attempt 1 — 2026-12-07
Verdict: PASS

### Checks (run by reviewer)
Diff: `git diff origin/main HEAD` (28 files, +1027/-21).
- `pnpm format:check`: "All matched files use the correct format." (exit 0)
- `pnpm typecheck && pnpm check:layers`: types generated, tsc exit 0; "check-layers: 1583 files, no violations".
- `pnpm test`: Test Files 1 failed | 621 passed | 1 skipped; Tests 2 failed | 6386 passed | 7 skipped. The only 2 failures are
  `scripts/ci-workflows.test.ts > workflows runner choice (D84)` (both runs-on tests), which already fail on main
  (SIM-137 review). Their inputs (`.github/workflows/*.yml`, `scripts/ci-*.sh`, `scripts/check-image.sh`) are not touched:
  `git diff --quiet origin/main HEAD -- .github scripts` is clean. Targeted re-run of `src/ui/theme`, `tokens.test.ts`,
  `nav.test.ts`, `NavGroup.test.tsx`: 8 files, 103 tests passed.
- `pnpm build`: exit 0; the route list shows `ƒ /configurations/theme`.
- These results match impl-log.md.

### Acceptance criteria
- [x] AC1: current season (or None) for Admin; Manager/User see not-allowed; API enforces. Evidence:
  `ThemeSettingsView.test.tsx` (forbidden, ready christmas, ready null); `theme-state.test.ts › canManageTheme`;
  `theme-flow.test.tsx › load`. `ThemeSettingsPage.tsx:23-37` renders the forbidden view below Admin and mounts no
  data hook. API enforcement comes from SIM-136's route test (merged).
- [x] AC2: light and dark preview before saving. Evidence: `ThemeSettingsView.test.tsx` preview tests,
  `SeasonPreview.test.tsx`, `theme-flow.test.tsx › preview`, `tokens.test.ts › light scope` (2 tests). The preview
  uses `form.draft` on panel attributes (`SeasonPreview.tsx:31-38`), so the live `<html>` does not change before Save.
- [x] AC3: Save persists, shows success, applies at once; failure keeps the previous value. Evidence:
  `theme-api.test.ts` (PUT body/headers, error mapping); `theme-flow.test.tsx` (save success publishes once, save off
  publishes null, 403/422/throw publish nothing and keep `saved`, no orgId). `runSave` publishes only on ok
  (`theme-state.ts:68-71`).
- [x] AC4: copy in `src/ui/copy/theme.ts`; season names come from `SEASONS` (`theme-state.ts:13-22`); no-literals guard
  green; the UI test for load, preview and save is `theme-flow.test.tsx`.
- Ming verification after merge (not verified here; carry to the PR): Manager/User on deployed `/configurations/theme`
  sees "Only admins can change the theme." and no Configurations entry; preview panel look on a real screen (light panel
  inside a dark app and the reverse); Theme card and 4th sub-entry in Configurations; manual Admin Christmas → None pass
  and second-tab follow (the implementer did not do the manual `pnpm dev` pass: no browser or second account).

### Scope and the points flagged by the orchestrator
- `src/styles/tokens.css` `:where([data-theme="light"])` block (lines 180-225): it is unlayered, has specificity 0, and
  is in the same file as the base blocks. `tokens.test.ts › light scope` checks that its token set equals the dark
  block's set and that each value is identical, as text, to the base light value. For `<html data-theme="light">`, it
  re-declares the same values (tints and `--shadow-px-scene` use the same `var()` expressions), so the computed values
  do not change. The `:root` block (0,1,0) still wins on html anyway. Season rules (`[data-season=…]`, 0,1,0) are
  unlayered and imported after tokens.css (`globals.css:1-3`), so they still beat the `:where` block on any element.
  The base light theme is unchanged. `globals.css` adds only `[data-theme="light"] { color-scheme: light; }`, which is
  the same value `:root` sets on html (tested).
- Out-of-plan `src/ui/NavGroup.test.tsx` (+5/-1): it is justified in impl-log. It only adds `/configurations/theme` to
  SIM-138's expected flyout hrefs, which follows directly from flipping `THEME_PAGE_READY` (planned). No product code
  outside the plan.
- `work/backlog.md`, `work/batches/2026-12-06-2.md`, `work/tickets/SIM-138/ticket.md`: orchestrator board bookkeeping
  (separate `chore: board` commit on the session branch), not implementer scope.
- No High path touched.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `page.tsx` imports `@/ui` only; `src/ui/theme/*` import `@/lib/*` and ui modules; check:layers
clean. R7: PUT is idempotent and the page does no write before the wrapper's auth. R6: tier is a UX gate only. D36:
all text is in `themeCopy`. D52: kit `Button`/`Card`, and the new files are in the MIGRATED and kit-Button guards.
R5: new helpers have tests.

### Blockers from review agents
None.

### Nits (do not block)
- `src/lib/color/tokens.test.ts` light-scope test: `'@where([data-theme="light"])'.replace("@", ":")` is an odd way to
  write the literal `':where([data-theme="light"])'`. Use the plain string.
- `ThemeSettingsPage.tsx` hook wiring (busy ref, mounted ref, `key={String(loaded.data)}`) has no tests. The plan
  accepted this (no jsdom); it is covered only by code reading and Ming's manual pass.

### Follow-ups (out of scope)
- None.
