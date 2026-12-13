
## Attempt 1

Test-only, as planned; no production code changed (no defect exposed).

Files touched (all tests, required by plan):
- src/lib/layout-ai/brief.test.ts: custom-row catalog/briefText cases
- src/lib/layout-ai/compile.test.ts: custom furniture/floor compile, rotation, hidden refusal
- src/lib/layout-ai/schema.test.ts: hidden custom key excluded from enums
- src/lib/validate/layout-ai.test.ts: parsePlan hidden/unknown/wrong-kind custom keys (the plan named it `layout-ai.test.ts`)

Checks (logs in scratchpad impl-SIM-140.6-*.log): format:check, typecheck, check:layers, test, build all exit 0.
Out-of-plan files: none. Follow-ups: none.
Scope self-check: only the four listed test files changed.
