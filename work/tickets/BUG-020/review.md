# Review — BUG-020

## Attempt 1 — 2026-12-07
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1688 files)
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1583 files, no violations"
- `pnpm test` — exit 0, "Test Files 622 passed | 1 skipped (623); Tests 6388 passed | 7 skipped (6395)"
- `pnpm build` — exit 0
- `pnpm test:db` — CI-only (needs Postgres); not run; no DB code touched.
- Regression test on the branch: `pnpm exec vitest run scripts/ci-workflows.test.ts` — exit 0, "Tests 20 passed (20)".
- Regression test on `origin/main` (temp worktree, same command) — exit 1, "Tests 2 failed | 18 passed (20)":
  "every job's runs-on is the D84 runner expression" (`Received: "ubuntu-latest"`) and
  "runs-on resolves per SIMAP_RUNNER and the dispatch input" (`Error: not an expression: ubuntu-latest`).
  Matches impl-log.md.

### Acceptance criteria
- [x] Regression test reproduces the bug — evidence: `scripts/ci-workflows.test.ts › workflows runner choice (D84)` fails 2 tests on origin/main, 20/20 pass on HEAD (reviewer runs above).
- [x] Every job of `release.yml` resolves per D84 — evidence: `grep -n 'runs-on:'` shows only `.github/workflows/release.yml:50` and `:205`, byte-identical (incl. the D84 comment); diff to `release.yml` is +1/-1 at line 205; `inputs.runner` dispatch input exists (`release.yml:27-30`).
- [x] All checks pass — evidence: checks above. The PR's own `ci` check is verified when the PR is opened (orchestrator / Ming).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R4: only `release.yml:205` changes in code; other changed files are the ticket's own work files plus the board row and M-146 in `work/ming-todo.md`, the usual loop bookkeeping on the session-mandated branch. High path `.github/workflows/release*` was gated: plan approved by Ming 2026-12-07 (M-146). R5: green checks; behaviour covered by the existing static test.

### Blockers from review agents
None.

### Nits (do not block)
- None.

### Follow-ups (out of scope)
- `.github/scripts/release_log.py` on the macbook runner (Python < 3.10 / PEP 604 annotations): add `from __future__ import annotations` or confirm python3 >= 3.10; consider `python3 -I`; check whether the script comes from a shared template (already recorded in impl-log.md).
- Ming verification after merge (from plan.md): on the next real release, `release-log` starts on the runner chosen by `SIMAP_RUNNER` / the dispatch input; if on macbook, check the log entry was written rather than only a `::warning::`.
