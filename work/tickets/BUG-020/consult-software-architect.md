# BUG-020 — consult: software-architect (2026-12-07, read-only)

**Recommendation: option (a).** Copy the D84 expression from `release.yml:50` onto `release.yml:205`. No test change is needed. One real macOS problem exists: `release_log.py` probably fails on the Mac's built-in python3. It is warning-only, so it cannot hurt a release, but it should become a follow-up.

## Findings
1. **The job works on the macbook runner** (`release.yml:202-248`):
   - `environment: release`, `permissions`, `continue-on-error`, `needs`/`if`: GitHub-side, same on any runner.
   - `inputs.runner` in a job-level `runs-on`: allowed; empty on push, falls back to `vars.SIMAP_RUNNER`, as in the `release` job.
   - `actions/checkout@v4` with `fetch-depth: 0`, `persist-credentials: false`: fine on the self-hosted runner (ci.yml and `release` already check out there, D60/D84). `concurrency: release` keeps runs one at a time.
   - bash: `umask 077`, `trap … EXIT`, `image_args=()` and `"${image_args[@]}"` work in macOS bash 3.2 (array never empty, no `-u`).
   - `mktemp` (no args) works on macOS; curl 8.x supports `-H @file`, `--retry`, `--max-time`, `-w '%{http_code}'`; `gh` is on the Mac.
   - Nothing trips the "runner-neutral: no macOS-only commands" test (`scripts/ci-workflows.test.ts:147-155`).
2. **Python version is the one real gap.** `.github/scripts/release_log.py` uses PEP 604 annotations (`-> str | None` line 42, `-> dict[str, Any] | None` line 68) without `from __future__ import annotations`; on Python 3.9 (Xcode CLT python3, per SIM-034 plan Q3) this raises `TypeError` at load. With `SIMAP_RUNNER=macbook` the `if ! python3 …` guard turns it into `::warning::` and exit 0: the release is unaffected, only the log entry is missing. The script also runs without `-I`. Both are in `release_log.py`, out of scope.
3. **The existing test is already the regression test for (a).** `runsOn()` strips trailing comments (`ci-workflows.test.ts:39-40`), `jobCount` counts `release-log` (line 21). Both D84 tests fail on `main` and pass once line 205 carries the expression.
4. **(b) contradicts D84 as written** (`work/decisions.md:91`), needs a new decision and a test carve-out, and always spends GitHub-hosted minutes (the reason for D60).

## Recommendations
- R-a: set `release.yml:205` to the exact string from line 50, including the `# D84 (amends D60): …` comment; change nothing else in the job.
- R-b: name `scripts/ci-workflows.test.ts › workflows runner choice (D84)` as the regression test (red on 6daab96, green after); no new assertion for (a).
- R-c: run `pnpm test`, `pnpm typecheck`, `pnpm format:check`; High path → Ming approves the plan.
- R-d (follow-up): make `release_log.py` work on Python 3.9 (`from __future__ import annotations`) or confirm the Mac's python3 ≥ 3.10; run it with `python3 -I`; optionally a host python3 check like risk-tier's; check whether `release_log.py` comes from a shared template (org-admin-api ADM-037 / project-kit) and fix it there.

## Risks
- (a) with `SIMAP_RUNNER=macbook` and CLT Python 3.9: releases succeed but are not recorded in the release log (only a `::warning::`). Mitigated by R-d.
- Job runs on the production host when the Mac is chosen: credential in a 0600 temp file for seconds (D60 accepted this class; `release` already holds stronger secrets). `mktemp` uses `$TMPDIR`, not `$RUNNER_TEMP` (acceptable).
- Single macbook runner: `release-log` waits for `release` (`needs`); no contention.
- (b): a permanent exception that weakens D84; needs a decisions.md entry and a test edit.

## Open questions
1. Which `python3` does the macbook-runner service user get? Decides whether R-d must land before the next Mac release.
2. What is `SIMAP_RUNNER` today? If unset, (a) changes nothing at runtime now.
3. Is `release_log.py` owned by simap or copied from a shared template?
