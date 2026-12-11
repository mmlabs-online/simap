
# Attempt 1

## Files touched
- `src/server/layout-ai/generate.ts`: split deadline and renew checks; lease_lost degraded and run reason (plan scope bullet 1).
- `src/lib/layout-ai/api.ts`: `lease_lost` added to `AI_DEGRADED` (scope bullet 2).
- `src/ui/copy/layout-ai.ts`: `lease_lost` note (typed record keyed by AI_DEGRADED).
- `src/server/layout-ai/generate.test.ts`: replaced the renew-false test; added lease_lost best-effort and deadline-wins tests.
- `src/lib/layout-ai/api.test.ts`, `src/ui/roomlayout/LayoutAiDialog.test.tsx`: `lease_lost` added to the degraded lists.

## Checks
- format:check: all files formatted. typecheck: ok. check:layers: 2267 files, no violations.
- test: 893 files passed, 1 skipped; 9242 tests passed, 7 skipped. build: ok.

## Out-of-plan files
None.

## Follow-ups
- Round-0 `bad_request` fallback renew (generate.ts ~153) does not record lease_lost (plan open question 2).

## Scope self-check
Only plan files changed; no migration; no High path.
