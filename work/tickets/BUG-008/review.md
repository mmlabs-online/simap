## Attempt 1 — 2026-12-01
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all matched files correctly formatted.
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — 1162 files, no violations.
- `pnpm test` — Test Files 451 passed | 1 skipped; Tests 4483 passed | 7 skipped (matches impl-log).
- `pnpm build` — exit 0.
- `pnpm test:db` — CI-only, not run (no schema change).

### Acceptance criteria
- [x] Regression test fails before the fix, passes after — evidence: `src/ui/layout-blocks.test.tsx` › TabBar › "underline tablist has no vertical overflow: overflow-y-hidden next to overflow-x-auto". I restored the pre-fix `TabBar.tsx` (from `fcc0a35b~1`) and ran the file: 1 failed | 11 passed, `AssertionError: expected '<div role="tablist" aria-label="Secti…' to contain 'overflow-y-hidden'`. With the fix restored the whole suite is green. Working tree is clean afterwards.
- [x] Underline tablist has no vertical scroll, horizontal scroll kept, underline looks as before — evidence: `src/ui/TabBar.tsx:46` now `flex w-full overflow-x-auto overflow-y-hidden border-b border-divider` (explicit `overflow-y: hidden`, so no vertical scrollbar even with the 1 px overflow). The test asserts `overflow-x-auto` is kept and the tab keeps `border-b-2 border-workspace-primary`. The impl-log's Chromium check (not re-run by me) shows overflow-y auto -> hidden, scrollWidth 182 > clientWidth 120 still scrolling, and identical bottom-row pixels and outer height 44 before and after. The change is class-only on the underline branch, so the claim is consistent with the diff.
- [x] All checks pass — see Checks.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R4: diff is two files (`TabBar.tsx`, `layout-blocks.test.tsx`), both in the plan. R5: new test plus green checks. The fallback is justified: the plan's primary design trips the token guard (`scripts/check-tokens.test.ts` bans arbitrary `shadow-[`), and the plan allowed this fallback.

### Blockers from review agents
None.

### Nits (do not block)
- The regression test checks class strings, not rendered overflow. That is acceptable at this test level (the ticket allows it, and the Chromium check is in the impl-log).
- Plan's file list said the tab `-mb-px` is removed; the fallback keeps it. Correct for the fallback and noted in impl-log.

### Follow-ups (out of scope)
- None.

### Ming verification after merge
- Open a room's check-in view on desktop (production): the Chat / Online tab row has no scrollbar, only the message list scrolls, and the active tab underline looks as before.
