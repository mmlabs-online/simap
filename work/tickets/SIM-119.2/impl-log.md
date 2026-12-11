## Attempt 1 — 2026-12-11

### Files touched
| File | Required because |
|---|---|
| `src/lib/ai/json-schema.ts`, `.test.ts` | `PortableJsonSchema`, `checkPortableSchema` (plan Approach 1). |
| `src/lib/ai/models.ts`, `.test.ts` | `AiModelOption`, `providerModelId`, Anthropic/Gemini eligibility filters. |
| `src/lib/ai/failure.ts`, `.test.ts` | `AI_FAILURE_CODES`, `aiFailureStatus` (422/502), plus `AI_FAILURE_REASONS` allowlist (see adaptations). |
| `src/lib/ai-settings.ts` | `CURATED_MODELS.anthropic` -> `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5` (plan step 6); comment updated. |
| `src/lib/api/error.ts` | Four `ai_*` codes appended to `API_ERROR_CODES`. |
| `src/ui/copy/api.ts` | Plain-English messages for the four codes. |
| `src/server/ai/types.ts` | Port, result, deps and log types. |
| `src/server/ai/request.ts`, `.test.ts` | `requestJson` (one fetch, timeout, abort, `redirect: "error"`, `cache: "no-store"`, byte caps), shared `callProvider`/`failure`/`assertGenerateRequest`, `TEST_SCHEMA`. |
| `src/server/ai/anthropic.ts`, `.test.ts` | Anthropic adapter and `classifyAnthropic`. |
| `src/server/ai/gemini.ts`, `.test.ts` | Gemini adapter and `classifyGemini`. |
| `src/server/ai/provider.ts`, `.test.ts` | `createAiProvider` factory (key only in closure). |
| `src/server/ai/models.ts`, `.test.ts` | `listModelsWithFallback`. |

### Adaptations to merged SIM-119.1 / requirements
- Names matched the merged code: `AiProvider`, `CURATED_MODELS`, `invalid_model`, `AiCredential` (non-enumerable `apiKey`, accepted by `createAiProvider`; tested). No rename was needed.
- Added `reason?` to the failure branch: `{ ok:false, code, reason? }` (user requirement). `AI_FAILURE_REASONS` / `AiFailureReason` live in `src/lib/ai/failure.ts` (not `types.ts` as the plan said) so lib/route code such as SIM-119.4b can import the type without touching server code. Allowlist: bad_request, timeout, aborted, network, too_large, refusal, max_tokens, stop_other, not_json, no_text, rate_limit, spend_limit, server, overloaded, other. Never provider text. The same reason goes into the log entry.
- Shared helpers `callProvider`, `failure`, `assertGenerateRequest`, `asRecord`, `TEST_SCHEMA` live in `request.ts` (plan listed only `requestJson`) to avoid duplicating the op/log/classify flow in both adapters; no extra file.
- Reasons added beyond the plan's examples: `aborted`, `no_text`, `other`. Gemini `SAFETY` and `promptFeedback.blockReason` map to reason `refusal`.
- `invalid_model` on a bad id is also logged (one entry per failed op).
- Error bodies (non-2xx) are capped at 16 KB; over the cap the status is still classified (json undefined).
- Gemini 429 uses reason `rate_limit`; no spend-limit distinction.
- Listing uses one shared signal (timeout covers all pages); each page also passes the same timeout value to its own call.
- The 119.1 UI test and settings tests use literal old model ids (`claude-sonnet-4-5`); they are format-only and still pass, so they were not touched.

### Gemini assumptions (UNVERIFIED; docs not fetched, kept as the plan describes)
- G1 Base `https://generativelanguage.googleapis.com/v1beta`; key only in header `x-goog-api-key`, never `?key=`.
- G2 List `GET /models?pageSize=100`, `nextPageToken` sent as `pageToken`, max 5 pages; items `name: "models/..."`, `displayName`, `supportedGenerationMethods` including `generateContent`; family filter (major >= 2, no embedding/tts/image/live/aqa/learnlm/gemma tokens) is a heuristic.
- G3 Generate `POST /models/{id}:generateContent`, id `encodeURIComponent`-ed after `providerModelId`.
- G4 Body `systemInstruction.parts[].text`, `contents[{role:"user",parts}]`, `generationConfig {responseMimeType:"application/json", responseJsonSchema, maxOutputTokens}`. `responseJsonSchema` (not `responseSchema`) is assumed supported; no translator written.
- G5 Response `candidates[0].finishReason === "STOP"`, text parts without `thought: true` joined; `promptFeedback.blockReason` or empty candidates -> `ai_bad_output`.
- G6 testConnection uses `maxOutputTokens: 1` and the tiny schema; any 200 is success. If thinking models reject 1, raise it.
- G7 Error body `{ error: { code, status, details[] } }`: 400 with `details[].reason === "API_KEY_INVALID"` -> key invalid; 401/403 -> key invalid; 429 or `RESOURCE_EXHAUSTED` -> quota; 404 -> invalid_model (generate/test); other 4xx -> bad_request.
- G8 Curated Gemini list left as `gemini-2.5-pro`, `gemini-2.5-flash`.
- Anthropic curated ids (`claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`) follow the plan; I could not confirm each against the models reference here, so the `structured_outputs.supported` check on the curated ids is not done (the plan asked the implementer to confirm). Ming's real-key check after SIM-119.2b covers it.

### Tests added / changed
- `src/lib/ai/json-schema.test.ts`, `models.test.ts`, `failure.test.ts` (filters, id checks, curated ids pass, 422/502 only).
- `src/server/ai/request.test.ts` (flags, JSON, timeout, abort, network, caps, cancel).
- `anthropic.test.ts`, `gemini.test.ts` (request shape, response checks incl. refusal text not leaked, classifier tables, pagination, no retry, key sentinel in headers only and absent from URL/result/log/console, default log sink entry).
- `provider.test.ts` (dispatch, key not on the port, `unknown` output type, throws without fetch), `models.test.ts` (fallback).
- All with a fake `fetch`; no network.

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: clean (next typegen + tsc).
- check:layers: 2197 files, no violations.
- test: full run 864 files passed, 1 skipped; 8856 tests passed, 7 skipped. New slice: 11 files, 124 tests.
- build: exit 0.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- SIM-119.2b: routes, Settings UI, per-org limiter proposal (plan A6); decide whether `AiFailureReason` is exposed to clients.
- Verify the Gemini assumptions and the curated Anthropic ids with real keys.

### Scope self-check
- Could the diff be smaller? No; mostly per-provider tables and tests.
- Diff size: about 753 product lines (formatted, incl. comments) and 798 test lines, under the 800 stop threshold.

## Attempt 2 — review fixes

### Files touched
- `src/server/ai/request.ts`: `clampTimeoutMs` / `resolveTimeoutMs` (integer 1..120000, NaN or non-number uses the op default); `requestJson` builds the signal inside the try and clamps; `assertGenerateRequest` refuses a `req.timeoutMs` outside 1..120000 (programmer error, like `maxOutputTokens`); `callProvider` resolves through `resolveTimeoutMs`. Required by security 🟡.
- `src/server/ai/anthropic.ts`, `gemini.ts`: `listModels` uses `resolveTimeoutMs` for the list signal and the call. Required: same finding (deps timeouts).
- `src/lib/ai/models.ts`: label used only if `/^[\x20-\x7E]{1,100}$/` and not blank, else the id (security 🟢 2).
- `src/lib/ai-settings.ts`: `// G8 unverified` on the curated Gemini ids (reviewer nit 3).
- Tests: `src/server/ai/request.test.ts` (NaN, negative, zero, Infinity, too large do not throw; clamp and resolve tables; assert refuses bad `timeoutMs`), `src/lib/ai/models.test.ts` (non-ASCII, control, long, blank labels fall back to id).

### Checks
- format:check, typecheck, check:layers (2197 files, no violations), test, build: all exit 0.

### Out-of-plan files
None.
