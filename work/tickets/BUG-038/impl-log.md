## Attempt 1 — 2026-12-17

### Files touched
| File | Required because |
|---|---|
| `src/lib/invitations/bulk-send.ts` | Root cause: added `BULK_MAX_WAIT_S = 300`; a `Retry-After` above it marks the row Rate limited, emits `stopped` (`rate_limited`) and marks the rest Not sent, with no sleep. Doc comment updated |
| `src/lib/invitations/bulk-send.test.ts` | Regression and boundary tests |

### Tests added / changed
- `bulk-send.test.ts › a Retry-After above the cap does not sleep longer than BULK_MAX_WAIT_S` (regression)
- `bulk-send.test.ts › a Retry-After of exactly BULK_MAX_WAIT_S still waits`
- `bulk-send.test.ts › an over-cap Retry-After on a retry attempt also stops without waiting`
- Failed before the fix (constant added, behaviour not yet): 2 failed | 19 passed. The regression test failed on "no sleep above the cap" (it slept 86400000 ms) and the retry-attempt test failed on `sleep:5000000`. The boundary test passes on both sides, as expected.

### Stop message check
`BulkInviteDialog.tsx:238` calls `authErrorMessage({code:"rate_limited"})` with no `retryAfterSeconds`. `waitText(NaN)` gives "a few minutes", so it renders "Too many attempts. Try again in a few minutes." followed by `c.stopped`. That reads sensibly, so no copy change.

### Checks (actual output summary)
- typecheck: exit 0 (types generated, tsc clean)
- format:check: exit 0 ("All matched files use the correct format")
- check:layers: exit 0 ("2529 files, no violations")
- test: exit 0 (Test Files 998 passed | 1 skipped; Tests 10511 passed | 7 skipped)
- build: not run (not in the requested checks)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Ming: add one sentence to `docs/spec-v1.md:287` (AUT-07) and OQ-307: a `Retry-After` above 300 s does not pause; the row is marked Rate limited and the batch stops.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +70 / -2 lines (mostly tests)
