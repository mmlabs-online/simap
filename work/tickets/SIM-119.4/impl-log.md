
## Attempt 1 — 2026-12-11

Slice A, taken to the plan's fallback: the PUT size route (D116 save) is NOT built here; it moves to SIM-119.4c.

### Required changes from the plan (applied)
- Migration named `20261211170000_ai_layout_runs.sql` (plan said `...140000`, which sorts before `20261211160000_org_ai_settings.sql` on main). Rechecked after `git fetch origin main`: the newest file on main is still `20261211160000_org_ai_settings.sql`, so `...170000` sorts after it.
- Schema-check section is 42 (40 chat images, 41 org ai settings are taken), with the "1 later run applies ai_layout_runs" line next to the other `laterOnly` checks.
- Adapted to merged code: `AiResult` failure already has the optional `reason` (SIM-119.2), so no `types.ts` change; `readAiCredential` (SIM-119.1); `parseSizeSuggestion` is in `src/lib/validate/layout-ai.ts`; `buildBrief`/`briefText`/`SIZE_JSON_SCHEMA`/`buildPlanJsonSchema` from SIM-119.3/3b.
- Product diff passed about 900 lines (about 1,100 with the schema-check section, about 920 after the fallback), so the PUT size route was moved out (fallback in the plan).

### Deviations from the plan
- Fallback applied (see above): not built here, left for SIM-119.4c: `src/server/layout/resize.ts` (`saveRoomSize`) and its DB test, the `PUT` handler and its tests, `AiSizeSaveResponse`/`readAiSizeSaveResponse`, `parseAiSizeSaveBody`, `resizeFloors` and the `draft.ts` refactor, the `min?` field on `ApiErrorBody`, the `room.layout_resize` audit action. AC3 (confirm saves the size) is therefore open until SIM-119.4c; the POST answer already carries `room.minW/minH/layoutVersion` for it.
- `src/lib/layout-editor/resize.ts` keeps only `minimumGridSize` (the POST needs the room minimum); `resizeFloors` goes with the PUT.
- `docs/spec-v1.md` §4 row `AiLayoutLease` not added (plan: "only if Ming approves Q1"; the orchestrator owns the spec edit). Follow-up.
- POST 400 body carries `field` (`{error:{code:"invalid_request",field}}`), as the plan's contract says; built in the route like `kudos/route.ts`.
- `ai_not_configured` was not yet in `API_ERROR_CODES`; added with copy (plan: "only if not present").
- `recordRun` takes an extra optional `reasonIsCode` flag so only simap codes (never model text) go into audit meta as `code`.
- `fitSuggestedSize` ignores unsaved-room special cases beyond `min = 1x1` (context supplies it).

### Files touched
| File | Required because |
|---|---|
| db/migrations/20261211170000_ai_layout_runs.sql | `ai_layout_runs` and `ai_layout_leases` (High path: db/migrations, *.sql) |
| db/migrations/README.md | R2 entry |
| scripts/schema-check.mjs | section 42, later-run line |
| src/lib/api/error.ts | codes `ai_not_configured`, `ai_prompt_invalid`, `room_occupied`, `ai_run_in_progress`; body fields `reason`, `runId` |
| src/ui/copy/api.ts | copy for the four codes |
| src/lib/layout-ai/api.ts, size-fit.ts | DTO and reader, size clamp |
| src/lib/validate/layout-ai-run.ts | prompt cleaning and body parser |
| src/lib/layout-editor/resize.ts | `minimumGridSize` |
| src/server/ai/prompts.ts, layout-ai.ts | size prompt prose, `LayoutAi.suggestSize` |
| src/server/layout-ai/lease.ts, runs.ts, context.ts, size.ts | D114 lease, run + audit, room context, POST service |
| src/app/api/rooms/[id]/layout/ai/size/route.ts | POST handler |

### Tests added
- `src/lib/validate/layout-ai-run.test.ts`, `src/lib/layout-ai/{size-fit,api,portable}.test.ts`, `src/lib/layout-editor/resize.test.ts`
- `src/server/ai/{prompts,layout-ai}.test.ts`
- `src/server/layout-ai/size.test.ts` (incl. fake pool: 0 clients open during the provider call; lease released on every path; no key/prompt in console, response)
- `src/server/layout-ai/lease.db.test.ts`, `layout-ai.db.test.ts`
- `src/app/api/rooms/[id]/layout/ai/size/size-routes.test.ts`
- `scripts/schema-check.mjs` section 42 (30 checks)
- Not written because the PUT moved: `resize.db.test.ts` and the PUT route tests.

### Checks (actual output summary, local DB `simap@127.0.0.1`)
- format:check: All matched files use the correct format.
- typecheck: ok. check:layers: 2221 files, no violations.
- test: Test Files 873 passed | 1 skipped; Tests 8930 passed | 7 skipped.
- build: exit 0.
- migrate:smoke: migrate smoke ok. schema:check: schema check ok.
- test:db: Test Files 74 passed; Tests 1165 passed. (A first run before the trim had one failure in `src/server/points/ranking.db.test.ts` "EXPLAIN ... uses points_ledger_org_month_member_idx", a planner-choice test unrelated to this ticket; it passed on re-run.)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- SIM-119.4c: PUT size route (list above).
- `docs/spec-v1.md` §4 `AiLayoutLease` row.
- `renewLease` is unused in slice A (slice B).

### Scope self-check
- Could the diff be smaller? No further without dropping plan tests.
- Diff size: see commit.
- Orchestrator: added the spec §4 `AiLayoutLease` row (Q1 was approved in D191).

## Attempt 2 — security notes
- `src/server/ai/prompts.ts`: catalog brief goes through `neutralise` and sits in its own `<<<CATALOG ... CATALOG>>>` block; one `SIZE_SYSTEM` line says catalog and description are data. Test in `prompts.test.ts` (snapshot updated, item name with `CATALOG>>>`/`DESCRIPTION>>>` cannot close a block).
- `src/lib/validate/layout-ai.ts` `cleanText`: also strips U+200B-200F, U+202A-202E, U+2060-2069, U+FEFF. Test in `layout-ai.test.ts` (bidi override, zero-width space; diacritics intact).
- `src/app/api/rooms/[id]/layout/ai/size/route.ts`: `BODY_MAX = AI_PROMPT_MAX * 4 + 256`. Test in `size-routes.test.ts` (2,000 emoji passes the cap).
- Out-of-plan files: none (test files of the touched modules only).
- Checks: format:check ok; typecheck ok; check:layers 2219 files, no violations; test 873 files passed | 1 skipped, 8933 tests passed | 7 skipped; build exit 0; schema:check ok; test:db 73 files, 1165 tests passed.
