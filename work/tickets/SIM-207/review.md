# Review — SIM-207

## Attempt 1

Verdict: PASS

### Checks (run by reviewer in /home/user/wt-SIM-207; pnpm headers show this path)
- format:check: exit 0 (2382 files)
- typecheck: exit 0
- check:layers: exit 0 (2267 files, no violations)
- test: exit 0
- build: exit 0

### Acceptance criteria
1. Met. generate.ts:144-168 splits the fallback: `renew()` false sets `leaseLost`, no second call, refusal `refuse("provider_error","lease_lost",{status: aiFailureStatus, code})`, response unchanged. Test generate.test.ts:433-445 asserts one call, one renew, `{ok:false,status:502,code:"ai_unavailable"}`, recorded `provider_error`/`lease_lost`/`reasonIsCode:true`, one release. Reverting generate.ts to origin/main makes exactly this test fail (1 failed, 46 passed); restored afterwards.
2. Met. Existing retry tests (bad_request + renew ok) pass unchanged.
3. Met. All checks green.

### Scope and rules
- Changed src files: generate.ts and generate.test.ts only, both in plan. No migration (reason check allows `lease_lost`), no High path. Matches D196.
- Guard order preserved: `renew()` is not called when aborted or time short; the extended "15 s left" test (generate.test.ts:429-430) asserts this and reason `ai_unavailable`.
- R5 ok, R6/R7 untouched (no new 401/403), R4 ok.

### Ming verification after merge
None.

### Nits
- Untracked `work/tickets/SIM-207/review-security.md` exists in the worktree; not part of this commit.

### Follow-ups
None.
