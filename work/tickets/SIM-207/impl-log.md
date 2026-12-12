# Impl log — SIM-207

## Attempt 1

### Files touched
- `src/server/layout-ai/generate.ts` — split the round-0 fallback condition; a false `renew()` sets `leaseLost`, and the refusal is recorded with reason `lease_lost` (outcome `provider_error`, response unchanged). Required because: plan scope.
- `src/server/layout-ai/generate.test.ts` — new lease_lost test; the "15 s left" test also asserts `renewLease` not called and reason `ai_unavailable`. Required because: criterion 1.

### Tests added
- "bad_request on round 0 and renewLease false -> no retry, run reason lease_lost, same 502 ai_unavailable"
- Extended "bad_request with 15 s left -> no retry".

### Checks
- format:check: pass (2382 files)
- typecheck: pass
- check:layers: 2267 files, no violations
- test: pass (generate.test.ts 47 passed)
- build: pass

### Out-of-plan files
None.

### Follow-ups
None.

### Scope self-check
Only the two planned files changed; no migration; repair-loop renew and TTL untouched.
