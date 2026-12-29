## Attempt 1 — 2026-12-29
Verdict: PASS

### Checks (run by reviewer)
- format: `pnpm format:check` — exit 0, "All matched files use the correct format" (3206 files).
- lint / typecheck: `pnpm typecheck` exit 0; `pnpm check:layers` exit 0, "3037 files, no violations".
- test: `pnpm test` — exit 0, 1195 files passed, 1 skipped; 13248 tests passed, 7 skipped (no skip added by this diff). Run twice, the second time beside repeated runs of `runner.test.ts`, with the same counts.
- build: `pnpm build` — exit 0.
- db integration: not run, no DB or server change.

These match impl-log.md. All deliberate breakage was done in a copy under the session scratchpad; the tracked files are unchanged.

### Acceptance criteria
- [x] Regression check, clock-free, fails before the fix — evidence: new test file with the loop unbounded again (counter and assertion kept): 10 fuzz cases failed in each of two runs, with `seed 4: expected 63 to be less than or equal to 50` and `seed 36: expected 92 ...`. The value is a count from a seeded generator. The unmodified `origin/main` file has no such assertion; alone it passes with cases of 134 to 3503 ms, and under load 6 of them time out at 5000 ms.
- [x] Every "50 seeds" case under 0.5 s alone, same 50 seeds, 5 opponents, 2 modes — evidence: `--reporter=verbose`, 8 to 50 ms, 33 passed. The seed loop, `cases` and `setup` are unchanged in the diff.
  - Beside a full `pnpm test` (six runs, load 1.2 to 2.8 on 4 cores): 7 to 117 ms.
  - With 12 busy loops added (load about 6 and rising): new file 7 to 150 ms, 33 passed; old file 6 failed with "timed out in 5000ms".
- [x] As strong as before — evidence, measured independently over the 500 fuzz matches (unbounded → 50):
  - member / machine wins 125/375 → 124/376; full list 41 → 41 (tap 21 → 22, hold 20 → 19); shared tick 447 → 447; press before Go 480 → 480; matches with a stall 497 → 497.
  - 12 mutations of `runner.ts` / `match.ts`, each run with the old and the new test file: no test that failed with the old file passes with the new one. Fuzz cases that failed before (M1, M2, M9, M12: 10 each) still fail.
  - The new coverage test can fail: with `MAX_PRESSES = 1` it fails (the full list is gone).
  - Assertions, `eager`, gaps and stall chance are unchanged.
- [x] No timeout raised, no test skipped — evidence: no `timeout`, `.skip`, `.only` or `.todo` in the test file or `vitest.config.ts`; the diff does not touch the config.
- [x] All checks pass — see above.

### Issues
None.

### Scope
`git diff origin/main...HEAD`: `src/lib/tug/runner.test.ts` (in the plan), `work/backlog.md` (one board row) and the ticket folder. No High path. Priority moved from P1 to P2 in the plan commit, which is what the bug rule gives for S3 (`.claude/commands/bug.md:20`); the gate stays `none`.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None.

### Nits (do not block)
- `runner.test.ts:105`: the assertion catches the loop losing its bound, not `MAX_PRESSES` being raised to a large value, since both read the same constant.
- `plan.md` Assumptions still says the ticket has `Priority: P1`; it is now P2.

### Follow-ups (out of scope)
- `src/server/identity/verify.test.ts` can fail at random (already listed out of scope in the ticket).
