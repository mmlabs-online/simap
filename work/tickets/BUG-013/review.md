## Attempt 1 — 2026-12-07
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — pass.
- `pnpm typecheck && pnpm check:layers` — pass ("check-layers: 1554 files, no violations").
- `pnpm test` — `Test Files 1 failed | 611 passed | 1 skipped`, `Tests 2 failed | 6302 passed`. Both failures are `scripts/ci-workflows.test.ts` (D84 runner expression: `release.yml: expected 'ubuntu-latest' to be '${{ ((inputs.runner != 'default' &&…'`). Matches impl-log.
- `pnpm build` — pass.
- `pnpm test:db` — not run (CI-only, no DB change).
- Baseline check: on a detached `origin/main` worktree, `scripts/ci-workflows.test.ts` fails the same 2 tests (`Tests 2 failed | 18 passed`). Pre-existing, unrelated to this diff (the diff touches no workflow file). Does not block this ticket, but main's CI stays red until it is fixed separately.

### Acceptance criteria
- [x] Regression test fails before fix, passes after — `RoomChat.test.tsx › message scroller is a positioned containing block (BUG-013)`. I re-ran it with `relative` removed (origin/main code): `1 failed | 43 passed`, `expected [ 'min-h-48', 'max-h-[60dvh]', …] to include 'relative'`. Passes with the fix. A one-off Playwright run is recorded in impl-log.
- [x] scrollHeight === clientHeight at 1366x768, 1440x900, 1920x1080 — impl-log table: before 7051/704, 7051/836, 7051/1016; after 704/704, 836/836, 1016/1016 (harness with the real AppShellView/CheckinView/CheckinSidePanel/RoomChat and 150 messages). Not re-run by me (needs the temporary harness, since deleted). Consistent with the code: `relative` makes the scroller the containing block, and `overflow-y-auto` clips the absolute spans.
- [x] Wheel in chat scrolls only messages; in map does not scroll `main` — impl-log (chat scrollTop 400, main 0; before the fix main scrolled 400). Real map pan/zoom not exercised (placeholder), but the map code is untouched.
- [x] Check out and composer in viewport; no empty space under map — impl-log bounding boxes (Send bottom 687/819/999, Check-out 744/876/1056, all within innerHeight; map bottom = main bottom).
- [x] Other pages sharing the shell scroll normally — `AppShellView.tsx` not in the diff; its test is green. The spot check was inconclusive (the gallery is too short, `/devices` was not checked); acceptable since the shell is unchanged.
- [x] All checks pass — the only failures are the 2 pre-existing `ci-workflows` tests, identical on origin/main.

### Scope
Product diff: one class token in `src/ui/checkin/RoomChat.tsx:265` and one test. The other changed files are ticket/board bookkeeping (`work/backlog.md`, `work/ming-todo.md`, `work/tickets/BUG-013/*`). No out-of-plan product files, no High paths. `CheckinSidePanel.tsx` was skipped under the plan's explicit skip condition (the unread sr-only span is in the tab bar). Not independently verified in a browser.

### Issues
None.

### Rules (CLAUDE.md)
No violations found (R1 no imports added, R4 in scope, R5 test added and checks green apart from the pre-existing failure).

### Blockers from review agents
None.

### Nits (do not block)
- The test's "inside" check uses `html.slice(indexOf(open))`, which would also pass if the span were after the scroller; it is weak, but the class assertion is the real regression guard.

### Follow-ups (out of scope)
- Fix `scripts/ci-workflows.test.ts` / `release.yml` runner expression (D84): main CI red since d14c666b (#305).
- Ming verification after merge (M-146): open `/checkin` on a real desktop browser in production for a room with a long chat; confirm no page-level scrollbar and no empty area under Chat or Map, and that map pan/zoom still works.
- `NotificationBellView.tsx:70` sr-only audit not browser-verified.
