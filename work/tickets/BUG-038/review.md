## Attempt 1 — 2026-12-17
Verdict: PASS

### Checks (run by reviewer)
- `pnpm typecheck && pnpm check:layers && pnpm format:check` — exit 0 (all clean)
- `pnpm test` — exit 0 (10511 passed | 7 skipped)
- `pnpm build` — not run (change is a pure lib function; no route, config or build-affecting edit)

### Acceptance criteria
- [x] Regression test fails on main, passes after — evidence: `bulk-send.test.ts › a Retry-After above the cap does not sleep longer than BULK_MAX_WAIT_S`. impl-log records 2 failed before the fix (sleep 86400000). On main the 429 branch (bulk-send.ts:110-112) has no bound, so it would sleep 86400 s. Passes now.
- [x] Waits at or below the cap behave as before — evidence: existing 7 s and 30 s fallback tests pass unchanged; new boundary test at exactly 300 s still waits (`sleep:300000`, `waiting` event, row sent). Check is `>` at bulk-send.ts:114.
- [x] All checks pass — see Checks.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. The change is only in `src/lib`, with no logging added (R3) and no files outside the plan (R4). New logic has tests (R5).

### Blockers from review agents
None

### Nits (do not block)
- The over-cap path skips the `attempt >= BULK_MAX_RETRIES` ordering question: the retry-exhausted check runs first, so that case still ends as rateLimited without a `stopped` event. This is intended and unchanged.
- The ticket and plan allowed stopping the batch rather than continuing. Stopping is justified: Identity has said it will refuse for more than 5 minutes, so continuing would only collect one 429 per remaining row. "Retry failed" re-queues the Rate limited and Not sent rows. The stop banner renders through `authErrorMessage({code:"rate_limited"})`, checked per impl-log.

### Follow-ups (out of scope)
- Ming: this narrows spec AUT-07 (`docs/spec-v1.md:287`) and OQ-307, which say a 429 pauses the batch for `Retry-After`. Add one sentence: a `Retry-After` above 300 s does not pause; the row is marked Rate limited and the batch stops. Flag this in the PR.

### Ming verification after merge
None.
