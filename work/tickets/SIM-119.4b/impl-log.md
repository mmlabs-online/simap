## Attempt 1 — 2026-12-11

### Files touched
| File | Required because |
|---|---|
| src/lib/validate/layout-ai.ts | `cleanText` exported as `cleanAiText` (rename only) |
| src/lib/validate/layout-ai-run.ts | `AI_TRIED_MAX`, `parseAiGenerateBody` |
| src/lib/validate/layout-ai-run.test.ts | generate body cases |
| src/lib/layout-ai/api.ts | `AI_DEGRADED`, `AiGenerateResponse`, `readAiGenerateResponse` (4c's additions reused) |
| src/lib/layout-ai/api.test.ts | reader cases |
| src/server/ai/prompts.ts | `PLAN_SYSTEM`, `PREVIOUS_MAX`, `planUserMessage` |
| src/server/ai/prompts.test.ts | snapshot and block hygiene |
| src/server/ai/layout-ai.ts | `LayoutAi.generatePlan`, plan token/timeout constants |
| src/server/ai/layout-ai.test.ts | `generatePlan` request assembly |
| src/server/layout-ai/runs.ts | `insertRun` extracted, `recordLayoutRun` (stale guard), `readSizeRunPrompt` |
| src/server/layout-ai/size.ts | `SizeDeps.layoutAi` returns `Pick<LayoutAi, "suggestSize">` |
| src/server/layout-ai/layout-ai.db.test.ts | same `Pick` type (typecheck only) |
| src/server/layout-ai/generate.ts | the POST service |
| src/server/layout-ai/generate.test.ts | service unit tests (41) |
| src/server/layout-ai/generate.db.test.ts | run lookup, recording, stale guard, no-write, audit atomicity |
| src/app/api/rooms/[id]/layout/ai/generate/route.ts | the route |
| src/app/api/rooms/[id]/layout/ai/generate/generate-route.test.ts | route tests (6) |

`src/lib/api/error.ts` not touched: `min?` was already added by SIM-119.4c.

### Tests added / changed
- generate.test.ts (41), generate-route.test.ts (6), generate.db.test.ts (5), plus cases in layout-ai-run, api, prompts and layout-ai tests, as listed in the plan.
- Stale guard DB test uses a direct `update rooms` inside the fake `generatePlan` (the plan's default), not `saveRoomSize`.

### Checks (actual output summary)
- typecheck: clean; check:layers: 2249 files, no violations
- format:check: exit 0
- test: 885 files passed, 1 skipped; 9138 tests passed, 7 skipped
- build: exit 0, route `/api/rooms/[id]/layout/ai/generate` listed
- test:db: 75 files, 1182 tests passed

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- M-193: `T_TOTAL_MS` stays 120 s until the proxy timeout is known.

### Scope self-check
- Could the diff be smaller? No: every part is needed for the route.
