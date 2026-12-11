Verdict: PASS

# Review — SIM-206 (attempt 1, head 6b5b0e36)

## Checks (run by reviewer)
- `pnpm format:check`: exit 0, all files formatted.
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: exit 0, 2267 files, no violations.
- `pnpm test`: exit 0, 893 files passed / 1 skipped; 9242 tests passed / 7 skipped (matches impl-log). The first run's tail showed a stray "1 failed | 2 failed" summary line despite exit 0 (likely output of a nested test-spawned run); the re-run was clean.
- `pnpm build`: exit 0.

## Acceptance criteria
1. Lease false -> `ok` / `lease_lost` / `degraded: "lease_lost"` / audit code: `generate.ts:177-184` (renew false sets `lease_lost`), `generate.ts:209-214` (reason = degraded), `reasonIsCode: degraded !== null` (unchanged), `runs.ts:68` maps reason to `meta.code`. Test `generate.test.ts:339-352` asserts `outcome ok, reason lease_lost, reasonIsCode true`.
2. Real deadline stays `deadline`: `generate.ts:177-180` checks the deadline first; new test `generate.test.ts:363-369` asserts `deadline`, `renewLease` not called. Existing deadline tests green.
3. Reader and dialog: `api.ts:64` adds `lease_lost` (reader uses the const); `api.test.ts:73`; copy `layout-ai.ts:82-83`; `LayoutAiDialog.test.tsx:218`.
4. All checks pass: see above.

## Scope and rules
- Changed src files are exactly the plan's list; no out-of-plan files; no High path; no migration (plan verified `reason` has no value constraint).
- R1 holds (check:layers). R2/R3/R6/R7 not touched. R4 holds: round-0 fallback renew left alone (D195). R5: tests added.
- Not a bug ticket.

## Ming verification after merge
None.

## Issues
None (no blockers or should-fix).

## Nits
- 💭 The "still returns the last compile and releases the lease" test (`generate.test.ts:355`) overlaps the previous test; harmless.

## Follow-ups
- Round-0 `bad_request` fallback renewal (generate.ts ~153) does not record `lease_lost` (plan open question 2; D195 says unchanged).
