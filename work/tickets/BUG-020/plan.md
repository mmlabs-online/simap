Status: READY

# Plan — BUG-020: release.yml `release-log` job runs on `ubuntu-latest`, not the D84 runner expression (CI red on main)

## Scope summary
Scope reference is the bug report in `ticket.md`, option (a) (the ticket's default):

> "(a) give `release-log` the same D84 expression as the `release` job (it then also runs on the macbook runner when
> `SIMAP_RUNNER=macbook`; it needs only `python3`, `curl` and git history) … Default: (a)." (ticket.md, Scope)

Decision it restores, `work/decisions.md:91` (D84):

> "simap's workflows (ci: ci + image, risk-tier, release) can run on GitHub-hosted `ubuntu-latest` or on
> `[self-hosted, macbook-runner]`. A repository variable `SIMAP_RUNNER` (`github` / `macbook`) picks the runner; unset =
> GitHub-hosted. `ci.yml` and `release.yml` also take a manual-run input that overrides it."

Root cause **confirmed** (file:line): `.github/workflows/release.yml:205` has `runs-on: ubuntu-latest` on job
`release-log` (lines 202-248, added in d14c666 / #305), while job `release` uses the D84 expression at
`release.yml:50`. `scripts/ci-workflows.test.ts:113-121` requires every job's `runs-on` (comment stripped by
`runsOn()`, lines 39-40) to equal `RUNS_ON_DISPATCH` (lines 33-34) for `release.yml`, and `:122-138` feeds each
`runs-on` into `evalExpr`, which throws `not an expression: ubuntu-latest` (line 57). Both tests fail on 6daab96.

Option (b) is not chosen: it contradicts D84 as written and would need a new Ming decision.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A regression test reproduces the bug: `scripts/ci-workflows.test.ts › workflows runner choice (D84)` fails on `main` before the fix and passes after | `git stash` (or check out 6daab96) → `pnpm exec vitest run scripts/ci-workflows.test.ts` shows 2 failures ("every job's runs-on is the D84 runner expression", "runs-on resolves per SIMAP_RUNNER and the dispatch input"); on the branch the same command is fully green |
| 2 | Every job of `release.yml` resolves per D84 | `grep -n 'runs-on:' .github/workflows/release.yml` shows exactly two lines (50 and 205), byte-identical (including the `# D84 (amends D60): …` comment); test from #1 passes; `git diff main -- .github/workflows/release.yml` is a one-line change at line 205 |
| 3 | All checks pass (`pnpm test` fully green); the PR's own `ci` check is green | `pnpm test`, `pnpm typecheck`, `pnpm format:check`, `pnpm check:layers` all pass locally; PR `ci` check concludes `success` |

## Ming verification after merge
- The next real release run: job `release-log` starts on the runner chosen by `SIMAP_RUNNER` / the dispatch input
  (GitHub-hosted while `SIMAP_RUNNER` is unset or `github`). If it runs on the macbook runner, check whether the release
  log entry was written or only a `::warning::` appeared (see consult finding 2 / follow-up below).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `.github/workflows/release.yml` | Line 205 only: replace `runs-on: ubuntu-latest` with the exact text of line 50 (`runs-on: ${{ ((inputs.runner != 'default' && inputs.runner) \|\| vars.SIMAP_RUNNER) == 'macbook' && fromJSON('["self-hosted","macbook-runner"]') \|\| 'ubuntu-latest' }} # D84 (amends D60): SIMAP_RUNNER or the dispatch input; default GitHub-hosted`), same 4-space indent. Nothing else in the job changes. | D84; makes the existing D84 tests pass | **Yes** (`.github/workflows/release*`) |

`scripts/ci-workflows.test.ts` is **not** modified (option (a) needs no test change).

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `scripts/ci-workflows.test.ts › workflows runner choice (D84) › every job's runs-on is the D84 runner expression` (existing; regression test) | Red on 6daab96 (`Received: "ubuntu-latest"` for `release.yml`), green after: `release-log` carries `RUNS_ON_DISPATCH` and the count of `runs-on` lines equals `jobCount` |
| `scripts/ci-workflows.test.ts › workflows runner choice (D84) › runs-on resolves per SIMAP_RUNNER and the dispatch input` (existing; regression test) | Red on 6daab96 (`not an expression: ubuntu-latest`), green after: `release-log` resolves to `ubuntu-latest` by default / for `github`, to `[self-hosted, macbook-runner]` for `macbook` (variable or input) |

No new test: the existing static tests already reproduce the bug exactly (consult R-b). The implementer records the
red run on `main` and the green run on the branch in `impl-log.md`.

## Approach
1. On branch `ticket/BUG-020` from `main`, run `pnpm exec vitest run scripts/ci-workflows.test.ts`; record the 2
   failures in `impl-log.md`.
2. Edit `.github/workflows/release.yml:205` as in the files table (copy line 50 verbatim, keep indentation).
3. Re-run the test file (green), then `pnpm test`, `pnpm typecheck`, `pnpm format:check`, `pnpm check:layers`.
4. Commit `BUG-020: run release-log on the D84 runner expression`.

Rules: R4 (only line 205 changes; the `release_log.py` Python-version issue goes to follow-ups), R5 (checks green;
behaviour is covered by the existing static test). R1/R2/R3/R6/R7 not touched. High path → Gate `plan-approval`
(Ming approves this plan before implementation).

## Specialist input used
- consult-software-architect R-a (option (a), copy line 50 verbatim incl. comment): **adopted**.
- R-b (existing D84 tests are the regression test, no new assertion): **adopted**.
- R-c (checks + plan approval for High path): **adopted**.
- R-d (`release_log.py` on macOS Python 3.9: `from __future__ import annotations`, run with `python3 -I`, check
  shared-template origin): **not in this ticket** (out of scope per ticket "Out of scope"); record as a follow-up in
  `impl-log.md` / handoff. Impact is limited: with `SIMAP_RUNNER=macbook` and Python < 3.10 the job only emits a
  `::warning::` and the release is unaffected.
- Consult finding 1 (job steps are runner-neutral, bash 3.2-safe, no macOS-only commands): accepted as evidence that
  (a) is safe.

## Assumptions
- `SIMAP_RUNNER` is unset or `github` today (consult open question 2); if so the fix changes nothing at runtime now.
  Not blocking either way: the job is `continue-on-error: true`.
- No other open ticket (`IN_PROGRESS` / `REVIEW` / `DONE`) edits `.github/workflows/release.yml`; the board has no
  rows in those states, so no rebase expected.
- Follow-up (not done here): make `.github/scripts/release_log.py` load on Python 3.9 or confirm the macbook runner's
  `python3` is >= 3.10; run it with `python3 -I`; check whether it comes from a shared template (consult open
  questions 1 and 3).

## Blocking questions
None.

## Split proposal
None.
