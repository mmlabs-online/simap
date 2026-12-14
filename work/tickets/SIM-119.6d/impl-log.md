## Attempt 1 — 2026-12-14

### Files touched
| File | Required because |
|---|---|
| db/migrations/20261214090000_ai_layout_runs_image.sql | New: nullable image_sha256/width/height + all-or-none check NOT VALID (R2 expand) |
| db/migrations/20261214090100_ai_layout_runs_image_validate.sql | New: validate the check (chat_images precedent) |
| db/migrations/README.md | Entry for both migrations |
| scripts/schema-check.mjs | Check 1 (both files apply), check 42 (columns, good/bad image cases, constraint name, convalidated) |
| src/server/layout/plan-image.ts | `loadPlanImageForAi` + `PlanImageForAi` (one statement, R6) |
| src/server/layout-ai/runs.ts | `AiRunImage`, insert $11..$13, audit meta `image: true`, `readSizeRun` (was `readSizeRunPrompt`) |
| src/server/layout-ai/size.ts | `runSizeStep` seam for SIM-119.7; `suggestRoomSize` takes `{ prompt, imageVersion }`, 409 `plan_image_changed` |
| src/server/layout-ai/generate.ts | `imageVersion`, binding to the size run by sha256, image in every call and record |
| src/server/ai/layout-ai.ts | `AiImageInput`; image to `generateJson` only when given |
| src/server/ai/prompts.ts | `SIZE_SYSTEM_IMAGE`, `PLAN_SYSTEM_IMAGE`, IMAGE block (phase 1 output unchanged) |
| src/lib/layout-ai/image-fit.ts | New pure `containFit` (no helper from SIM-119.6b on main) |
| src/lib/layout-ai/api.ts | `AiSizeRequest`, `AiGenerateRequest` types |
| src/lib/validate/layout-ai-run.ts | `imageVersion` in both body parsers |
| src/app/api/rooms/[id]/layout/ai/size/route.ts, .../generate/route.ts | Pass `imageVersion` |
| src/lib/api/error.ts, src/ui/copy/api.ts | `plan_image_changed` code and copy |
| src/ui/audit/audit-state.ts, AuditView.tsx, src/ui/copy/audit.ts | "with floor plan image" label |
| tests: prompts, layout-ai, image-fit, layout-ai-run, size, generate, size-routes, generate-route, audit-state, AuditView, plan-image.db, layout-ai.db, generate.db | Plan test list |

### Tests added / changed
- prompts.test: byte-identical phase 1 inline snapshots (captured before the change), image wording, IMAGE block
- layout-ai.test: image passed / not passed (both methods)
- image-fit.test: 4 cases
- layout-ai-run.test: imageVersion cases for both parsers
- size.test: image load order, 409, 404/occupied first, no image, valid:false with image, ai_image_unsupported, bytes never leak, runSizeStep seam
- generate.test: image on round 0, enums retry and repairs; no image; both 409 mismatches; sha/load null; every record carries the image; no bytes leak
- size-routes.test / generate-route.test: pass-through, 400 field imageVersion, 409 body
- audit-state.test / AuditView.test: label
- plan-image.db.test, layout-ai.db.test, generate.db.test: load + R6, columns/audit meta, 409s, sha binding, no bytea but image_sha256
- Bug-ticket "regression first" does not apply; the phase 1 prompt snapshots were written before the code change.

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: ok (next typegen + tsc)
- check:layers: 2291 files, no violations
- test: Test Files 901 passed | 1 skipped; Tests 9414 passed | 7 skipped
- migrate:smoke: migrate smoke ok
- schema:check: schema check ok (throwaway DB)
- test:db: 79 files, 1234 tests passed
- build: ok

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- A 409 `plan_image_changed` on size uses one size-check slot (plan Q2 default); a pre-limiter check is a possible follow-up.
- SIM-119.6e maps `plan_image_changed` in the dialog.

### Scope self-check
- Could the diff be smaller? No; mostly tests and schema-check cases.
- Diff size: about +1230 / -123 lines across 29 modified files plus 4 new files (incl. tests).
