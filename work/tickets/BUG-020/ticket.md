# BUG-020: release.yml `release-log` job runs on `ubuntu-latest`, not the D84 runner expression (CI red on main)

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S2 |
| Priority | P0 |
| Size | XS |
| Areas | architecture |
| Gate | plan-approval |
| Found in | `main` (6daab96, local `pnpm test` and the `ci` check on main) |
| Introduced in | d14c666 (`ci: record each release in the mmlabs release log`, #305, 2026-12-06) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-07 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/318 |

## Report
Ming, 2026-12-07: "scripts/ci-workflows.test.ts: release.yml runs-on is ubuntu-latest, not the D84 runner expression".
Seen by every ticket since #305 (BUG-018, BUG-019, SIM-137, SIM-138, SIM-139 recorded it as a pre-existing failure).

## Environment
- `main` at 6daab96; `pnpm test` locally (Node 22) and the `ci` workflow's `pnpm test` step (`.github/workflows/ci.yml:48`).

## Steps to reproduce
1. On `main`: `pnpm exec vitest run scripts/ci-workflows.test.ts`.

## Expected
- Every job in `ci.yml` and `release.yml` uses the D84 runner expression (`SIMAP_RUNNER` / dispatch input, default GitHub-hosted), as D84 and the static test require; `pnpm test` and the `ci` check are green.

## Actual
- `Tests 2 failed | 18 passed`:
  - "every job's runs-on is the D84 runner expression": `release.yml` → `Received: "ubuntu-latest"`.
  - "runs-on resolves per SIMAP_RUNNER and the dispatch input": `not an expression: ubuntu-latest`.
- The `ci` check run on `main` (6daab96) concludes `failure`, so every PR's CI is red.

## Root cause
**Confirmed** (reproduced). #305 added the job `release-log` with a literal `runs-on: ubuntu-latest`
(`.github/workflows/release.yml:205`), while the other release job uses the D84 expression (`release.yml:50`).
`scripts/ci-workflows.test.ts:113-138` requires every job of `ci.yml` and `release.yml` to use that expression
(D84, SIM-065).

## Scope
- Make `release.yml` and `scripts/ci-workflows.test.ts` agree with D84 again; nothing else. The planner picks one:
  - (a) give `release-log` the same D84 expression as the `release` job (it then also runs on the macbook runner when
    `SIMAP_RUNNER=macbook`; it needs only `python3`, `curl` and git history), or
  - (b) keep it GitHub-hosted and make the test allow a documented exception for `release-log` — this departs from
    D84 ("simap's workflows … release") and needs Ming's decision.
  Default: (a).

## Out of scope
- Any other change to the release-log job (credential, body, warning-only behaviour) or to `release_log.py`.

## Acceptance criteria
- [ ] A regression test reproduces the bug: `scripts/ci-workflows.test.ts › workflows runner choice (D84)` fails on `main` before the fix and passes after (with an extra assertion naming `release-log` if option (b)).
- [ ] Every job of `release.yml` resolves per D84 (or the agreed exception is documented in the workflow and the test).
- [ ] All checks pass (`pnpm test` fully green); the PR's own `ci` check is green.

## Technical notes
- Files: `.github/workflows/release.yml` (**High path**: `.github/workflows/release*` → Gate `plan-approval`), `scripts/ci-workflows.test.ts` only if option (b).
- Test level: Vitest (`scripts/ci-workflows.test.ts` is the static workflow check); a real release run cannot be exercised locally.

## Notes / answers from Ming
Waiting for Ming: plan approval (High tier) — M-146.
- 2026-12-07, Ming: "Duyệt, chạy tiếp" — Plan approved (2026-12-07).

## Handoff

### 2026-12-07 — claude — BLOCKED
- Agent calls: 2 (software-architect×1 38k, planner×1 25k; default models)
- Done: recorded (bug batch on session branch `claude/lucid-dijkstra-i5vn9u`); consult; plan READY (option (a): copy the D84 expression from `release.yml:50` to `:205`).
- In progress / next: Ming approves the plan (M-146), then implement → review → PR.
- Gotchas: follow-up — `release_log.py` likely fails to load on the Mac's Python 3.9 (PEP 604 annotations); warning-only.

### 2026-12-07 — claude — DONE
- Agent calls: 3 more (implementer×1 21k, reviewer×1 29k, security-ai-generated-code-auditor×1 33k; default models); ticket total 5, ~146k.
- Done: attempt 1 PASS; security review no blockers; fix PR https://github.com/mmlabs-online/simap/pull/318 (tier high: Ming merges).
- In progress / next: Ming merges #318; `pnpm test` and the `ci` check go green on main.
- Gotchas: follow-ups — `release_log.py` on Python 3.9 (PEP 604), `python3 -I` and credential out of its env, temp files under `$RUNNER_TEMP`, check Environment `release` branch rule / no repo-level secret.
