# Impl log — BUG-020

## Attempt 1 — 2026-12-07

### Files touched
| File | Required because |
|---|---|
| `.github/workflows/release.yml` | Line 205 only: `release-log` `runs-on` now the D84 expression, copied verbatim from line 50 (D84; makes the D84 tests pass). High path, plan approved by Ming 2026-12-07. |
| `work/tickets/BUG-020/impl-log.md` | This log. |

### Tests added / changed
- None. Regression test is the existing `scripts/ci-workflows.test.ts › workflows runner choice (D84)`.
  - Before the fix: FAILS (2 failed, 18 passed): "every job's runs-on is the D84 runner expression" (`Received: "ubuntu-latest"`) and "runs-on resolves per SIMAP_RUNNER and the dispatch input" (`Error: not an expression: ubuntu-latest`).
  - After the fix: PASSES (20 passed).

### Checks (actual output summary)
- typecheck: exit 0 (next typegen + tsc --noEmit)
- format:check: exit 0 ("All matched files use the correct format", 1688 files)
- check:layers: exit 0 ("1583 files, no violations")
- test: exit 0 (Test Files 622 passed | 1 skipped; Tests 6388 passed | 7 skipped)
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `.github/scripts/release_log.py` on a macOS runner with Python < 3.10: add `from __future__ import annotations`, run with `python3 -I`, check whether it comes from a shared template. With `SIMAP_RUNNER=macbook` the job (continue-on-error) would only emit a `::warning::`.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: +1 / -1 lines (release.yml), plus this log.
