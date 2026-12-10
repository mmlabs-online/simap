## Attempt 1 — 2026-12-10
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — pass (exit 0)
- `pnpm typecheck && pnpm check:layers` — pass; "2082 files, no violations"
- `pnpm test` — pass; 8330 passed | 7 skipped (full suite, after the last fix; impl-log had not re-run it)
- `pnpm build` — pass (exit 0)
- `pnpm test:db` — CI only, not run (no DB change)
- Regression run: old `origin/main` WhosHere.tsx with the new test file gives 6 failed (4 new + 2 adjusted). The file was restored afterwards and the tree is clean.

### Acceptance criteria
- [x] Regression test fails on main, passes after — evidence: `WhosHere.test.tsx` › "WhosHere layout (BUG-025)" (4 tests) fail on the old code, pass on the new.
- [x] Every row the same width, thanks action inside the row — WhosHere.tsx:60-63 (`li` is the card, `flex items-center`), thanks button is inside the `li`; tested.
- [x] Seat code never broken mid-code — `whitespace-nowrap` span plus a `truncate` meta line; tested.
- [x] No repeated info — "Checked-in" chip removed (dot plus `sr-only` text), "Self" dropped, "Third-party" kept; tested.
- [x] Accessible names, focus click, disabled not-on-map rows, status line and thanks behaviour kept — existing tests pass; `aria-label`, `disabled` and the status line are unchanged in the diff.
- [ ] Screenshot at side-panel width (ticket AC 2, plan row 6) — NOT met, see Issue 1.
- [x] All checks pass — see above.

### Issues
#### Issue 1 — 🟡 should-fix — missing visual evidence
- **Where**: `work/tickets/BUG-025/impl-log.md` (Follow-ups); ticket AC "screenshot at the side-panel width in impl-log"; plan verification row 6.
- **Expected**: a screenshot of the Online tab (about 300 px, 2 members, one thankable) referenced in impl-log.
- **Actual**: none was taken (the impl-log says it needs an authenticated dev server and browser). The visual result, including the truncation of the meta line, is therefore unverified.
- **Fix instruction**: capture the screenshot and record its path in impl-log. If that is not possible in this environment, Ming must explicitly waive the criterion, and the orchestrator then moves it to "Ming verification after merge" in the PR. A reviewer cannot give PASS without evidence for it.

### Rules (CLAUDE.md)
No violations found. R1: no new imports. R4: only the planned files changed (WhosHere.tsx, its test, spec). `presence.ts` is unchanged, as planned.

### Blockers from review agents
None.

### Nits (do not block)
- `docs/spec-v1.md` l. 1537-1538: the amended line has one line over the 120-column wrap used around it.
- The meta line is `truncate`, so on a very narrow row a "Third-party" or "Not on the map" suffix can be clipped with an ellipsis. Acceptable, but it needs a visual check.
- The impl-log says the full suite was not re-run after the test fix. I re-ran it and it is green.

### Follow-ups (out of scope)
- Ming to check the Online tab at 390 px and in the desktop panel after merge (plan, "Ming verification after merge").

## Attempt 2 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — pass (exit 0)
- `pnpm typecheck && pnpm check:layers` — pass; "2082 files, no violations"
- `pnpm test` — pass (exit 0, full suite)
- `pnpm build` — pass (exit 0)
- `pnpm test:db` — CI only, no DB change

### Acceptance criteria
- [x] Regression test fails on main, passes after — attempt-1 evidence still holds; the test file is unchanged in attempt 2.
- [x] Expected behaviour holds — screenshot `/tmp/claude-0/s/972799141425/scratchpad/online-300.png` (300 px, 5 rows): all cards the same width; names truncate with an ellipsis; seat code and "Third-party" never break; "Not on the map" and "Third-party" are no longer clipped (meta line wraps at spaces); no "Checked-in" chip and no "Self"; green dot on each head. The Thanks icon is blank (offline font) but its 44 px space is present, per the implementer.
- [x] Attempt-1 Issue 1 (screenshot) — resolved.
- [x] All checks pass.

### Issues
None.

### Rules (CLAUDE.md)
No violations. R1: no new imports. R4: attempt 2 touched only WhosHere.tsx (removed `truncate`, added a nowrap span for the source) and the spec wrap, both in the plan.

### Nits (do not block)
- The meta line can wrap as "THEATER-07 ·" / "09:05 · Third-party" (a trailing separator at the line end, row "Minh Tran"). Cosmetic only. A `whitespace-nowrap` span around "seat · time" would avoid it.
- The screenshot is of a server-rendered harness, not the live app, and has empty pixel heads.

### Ming verification after merge (carry into the PR)
- Look at the Online tab at 390 px and in the desktop panel with a real Thanks icon. The "Self" label and the "Checked-in" chip are dropped by the planner's default; a one-line change brings either back.
- The spec line in `docs/spec-v1.md` (Online tab card) is amended; Ming to confirm in the PR.
