
## Attempt 1 — 2026-12-14

### Files touched
| File | Required because |
|---|---|
| `src/app/api/rooms/plan-suggest/route.ts` | the endpoint (Admin; body, image 422s, then service) |
| `src/server/layout-ai/plan-suggest.ts` | `suggestNewRoom`: credential, limiter, catalog, reserved id, `runSizeStep`, `codeTaken` |
| `src/server/layout-ai/size.ts` | `runSizeStep` newRoom branch (parse code/name, fit to 3x4, record suggest) |
| `src/server/layout-ai/runs.ts` | `roomCode` nullable; `newRoom` adds meta `newRoom`, `roomId`, `suggest` |
| `src/server/layout-ai/context.ts` | `loadAiCatalogContext` (empty-room context) |
| `src/server/ai/layout-ai.ts`, `prompts.ts` | `suggestSize` newRoom: `SIZE_SYSTEM_NEW_ROOM` + new schema |
| `src/lib/layout-ai/schema.ts` | `SIZE_NEW_ROOM_JSON_SCHEMA` |
| `src/lib/validate/layout-ai.ts` | `parseNewRoomSuggestion` |
| `src/lib/validate/room.ts` | export `cleanRoomCode` / `cleanRoomName` |
| `src/lib/validate/plan-suggest.ts` | `parsePlanSuggestBody`, `parseImageField`, body/base64 caps (stable for 7b) |
| `src/lib/layout-ai/api.ts` | request/response types and `readAiPlanSuggestResponse` |
| `src/server/request/read-json.ts` | `readJsonBody(req, max)` with reasons; `readJson` is a wrapper |
| `docs/spec-v1.md` | SYS-03 and LAY-08 phase 3 audit lines amended (D204) |

### Tests added / changed
- `plan-suggest-route.test.ts` (7b-relevant: auth, 400s, image 422s before pool, stripped bytes + sha, mappings), `plan-suggest.test.ts` (server unit), `plan-suggest.db.test.ts` (9 DB tests: run row, exact audit meta, refused, codeTaken, shared 30/h bucket, no AI setting, lease counts for generate, R6, no bytea), `lib/validate/plan-suggest.test.ts`, `size.test.ts` (newRoom cases), `room.test.ts`, `layout-ai.test.ts` (validate + server/ai), `schema.test.ts`, `prompts.test.ts`, `api.test.ts`, `static-image.test.ts` (strip determinism), `read-json.test.ts`.

### Checks (actual output summary)
- format:check: all files correct. typecheck: ok. check:layers: 2315 files, no violations.
- test: exit 0. build: exit 0. schema:check: "schema check ok". test:db (all): exit 0.

### Differences from the plan
- 6d's real seam: `runSizeStep(..., { roomId, roomCode, prompt, brief, image }, signal)` already existed; `roomCode` became `string | null` (union with `newRoom: true`, image required). `SizeStepResult` ok gains optional `newRoom`.
- `loadPlanImageForAi` is unused here (image comes from the request). The sha256 is computed in the route over the stripped bytes.
- `AiRunInput.newRoom` is `{ suggest }`; `roomId` in meta comes from the run's `roomId`.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- The size route checks credentials after the limiter; suggest checks before (D204). Consider aligning.
- Production proxy must accept request bodies >= 3 MB (about 2.8 MB base64 at worst).

### Scope self-check
- Could the diff be smaller? No; each file is in the plan.

## Attempt 2 (REWORK)

### Fixed
- Security 🟡: `parseNewRoomSuggestion` now runs the model name through `cleanAiText` (via a small string guard) before `cleanRoomName`. `cleanAiText` already strips C0/C1 controls, newlines, bidi U+202A-202E / U+2066-2069 and zero-width characters (turned into spaces), so it was not extended.
- Review nit 3: `docs/spec-v1.md` (~line 1005) now says the response returns `reason` and `sizeReason`.

### Files touched
- `src/lib/validate/layout-ai.ts`, `src/lib/validate/layout-ai.test.ts` (new test: "A<RLO>B\nC<ZWSP>" gives "A B C"; an all-control name gives ""), `docs/spec-v1.md`.

### Checks
- format, format:check, typecheck, check:layers, test: all exit 0.

### Out-of-plan files / follow-ups
None.
