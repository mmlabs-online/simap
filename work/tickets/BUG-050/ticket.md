# BUG-050: Tug-of-war fuzz test runs past its 5 s limit and turns CI red

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | XS |
| Areas | — |
| Gate | none |
| Found in | CI on [PR 633](https://github.com/mmlabs-online/simap/pull/633) and on `main` |
| Introduced in | SIM-294 (d8b8073c) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/637 |

## Report
Ming, 2026-12-29: "Ghi bug & sửa test". No member sees this, so S3 and P2 by the bug rules; a red CI hides real failures, so it is fixed at once.

## Environment
- GitHub Actions, `ubuntu-latest`, `pnpm test`. Also seen locally when the machine is busy.

## Steps to reproduce
1. Run `pnpm vitest run src/lib/tug/runner.test.ts --reporter=verbose` and read the times of "live match equals tugReplay: …, 50 seeds".
2. Run the whole suite on a busy or slow machine.

## Expected
- The test finishes far inside the 5 s limit on any runner, with the same strength.

## Actual
- Each hold case takes about 2 to 4 s alone and more under load. On PR 633 one case passed 5 s, on `main` (59abdf6c or d56d53e9) eight did.
- CI stops at `pnpm test`, so `schema:check`, `test:db`, `format:check` and `build` are skipped. PR 633 and SIM-303 were merged with a red CI.

## Root cause
**Confirmed** by timing every seed. In `live()` (`src/lib/tug/runner.test.ts:41-79`) `const eager = rnd()` is the chance of one more press in `while (rnd() < eager)`. For seed 43 it is 0.9998, so each step makes thousands of presses. That one match takes about 2.2 s of a case's 2.2 s; the other 49 take milliseconds. The replay and the comparison take about 10 ms.

| Case | live | server | compare | seed 43 |
|---|---|---|---|---|
| cat, tap | 2197 ms | 8 ms | 12 ms | 2159 ms |
| cat, hold | 2216 ms | 6 ms | 4 ms | 2179 ms |
| dragon, hold | 2188 ms | 5 ms | 2 ms | 2183 ms |

## Scope
- Bound how many presses the test's player makes between two steps, in the test helper only.

## Out of scope
- A longer timeout, fewer seeds, a skipped test, or any change to `runner.ts`, `match.ts` or the game rules.
- The other test that can fail at random, `src/server/identity/verify.test.ts`.

## Acceptance criteria
- [ ] A regression check reproduces the bug: it fails on `main` before the fix and passes after, and does not depend on the clock (for example, a bound on the presses of any seed used).
- [ ] Every "50 seeds" case runs in under 0.5 s alone, on the same 50 seeds, 5 opponents and 2 modes.
- [ ] The test is as strong as before: both sides still win some matches, presses before Go, several events in one tick, stalls, and a list that reaches `TUG_MAX_EVENTS` are still covered (here or in another named test).
- [ ] No timeout is raised and no test is skipped.
- [ ] All checks pass.

## Technical notes
- Files: `src/lib/tug/runner.test.ts`.
- Test level: unit.

## Notes / answers from Ming
Ming 2026-12-29: "Ghi bug & sửa test": record it and fix it now, in one PR.

## Handoff
### 2026-12-29 — claude — DONE
- Agent calls: 3, about 151k tokens (planner ×1 sonnet 43k, implementer ×1 default model 49k, reviewer ×1 sonnet 59k)
- Done: attempt 1, review PASS, checks green (DB checks not run, no server change); PR https://github.com/mmlabs-online/simap/pull/637.
- In progress / next: Ming merges.
- Gotchas: `src/server/identity/verify.test.ts` can also fail at random; not part of this ticket.
