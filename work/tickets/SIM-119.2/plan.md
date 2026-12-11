Status: READY

# Plan — SIM-119.2: AI provider adapters for Claude and Gemini, model listing and test connection (slice A: provider port, adapters, lib)

Gate: plan-approval (ticket Gate field). No file in this slice is a High path. Ming approves in the batch round
(batch 2026-12-11-1).

## Scope summary
Sources quoted:

- Spec LAY-08 (lines 841-844): "Settings → AI (Admin, clean UI kit, D52): provider (Claude / Gemini), model (listed from
  the provider with the org's key, filtered to models with JSON-schema output; fallback curated list), API key
  (write-only; shows `…last4`), "Test connection", remove key. The key is ... never returned and never logged (D111)."
- Spec LAY-08 (lines 872-873): "Provider errors map to 422/502 domain codes (`ai_key_invalid`, `ai_quota`,
  `ai_unavailable`, `ai_bad_output`), never 401/403 (R7). Keys never reach logs or the client".
- Spec LAY-08 (lines 877-878): "Providers are called over REST with `fetch` (no SDK, no new dependency); outbound hosts
  `api.anthropic.com` and `generativelanguage.googleapis.com` (D112, approved by Ming 2026-12-11, D190)."
- Spec §8 (lines 2712, 2729-2730): "No secrets, tokens, raw claims or personal data in logs or client bundles. Logs
  carry only fixed error codes." / "The app needs outbound network access ... for LAY-08 to `api.anthropic.com` and
  `generativelanguage.googleapis.com`".
- D111: "each org's Admin picks a provider (Anthropic Claude or Google Gemini) and a model (listed from the provider
  with the org's key) ... never logs it."
- D112 (approved, D190): "simap calls the AI providers over REST with `fetch` (no SDK, no new dependency). New outbound
  hosts: `api.anthropic.com`, `generativelanguage.googleapis.com`."
- D114: "No usage quota for AI layout generation (Admin-only feature, org's own key)." (Used to keep a rate limiter out
  of scope, see Assumptions A6.)
- Ticket Scope: "`anthropic.ts` and `gemini.ts` adapters over REST with `fetch` (no SDK, D112), structured JSON output
  with one shared JSON schema"; "Model listing ... filtered to models with JSON-schema output; curated fallback list
  when listing fails"; "Provider errors mapped to domain codes ... (422/502), never 401/403 (R7). Timeouts on every
  call."

**Scope moves for Ming to see in the approval round:**
1. **`LayoutAi` moves to SIM-119.4** (architect consult Rec1, option A). The ticket's line "interface `LayoutAi`
   (`suggestSize`, `generatePlan`)" cannot be written without the prompt prose (SIM-119.4) and the plan/size schemas
   (SIM-119.3, `buildPlanJsonSchema`, `SIZE_JSON_SCHEMA`), and this ticket depends on neither. So SIM-119.2 ships a
   **generic provider port** with no layout knowledge: `generateJson`, `listModels`, `testConnection`. SIM-119.4 builds
   `LayoutAi` as a thin module that joins its prompt prose, SIM-119.3's schemas and this port; its "fake `LayoutAi`"
   tests are unaffected. The spec never names `LayoutAi`, so this is not a spec conflict.
2. **Split** (planner rule 2; see `## Split proposal`): this plan covers **slice A** (port, both adapters, request
   helper, model filter, curated fallback, error codes and copy). **Slice B, new ticket SIM-119.2b**, covers the two
   Admin routes `POST /api/org/ai-settings/models` and `/test`, their validators and key resolution, and the Settings
   → AI model picker and "Test connection" UI.

Out of scope (this slice): routes and UI (SIM-119.2b); plan/size schemas, brief, validators and compiler (SIM-119.3/3b);
prompt prose, `LayoutAi` and generation routes (SIM-119.4); a per-org rate limiter (follow-up, A6).

## Acceptance criteria → verification
Ticket ACs as they apply to slice A. The parts that need a route or the page are marked and move to SIM-119.2b.

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | (Ticket AC1) Both adapters send the key only server-side, only in a request header, and the key never appears in a URL, a log entry, a result object or the port object. | `src/server/ai/anthropic.test.ts` and `gemini.test.ts` › "key only in `x-api-key` / `x-goog-api-key`; URL has no key and no `key=`"; "key absent from every log entry and result (success, each failure class, timeout)"; "provider error body that echoes the key → key absent from result and logs". `src/server/ai/provider.test.ts` › "JSON.stringify / util.inspect / Object.keys of the port do not contain the key". Code review: every file under `src/server/ai/` starts with `import "server-only"`; no `console.*` outside the default log sink. |
| 2 | (Ticket AC2, lib + server part) Model listing returns the provider's eligible models, or the curated list when listing fails. Picker rendering is SIM-119.2b. | `src/lib/ai/models.test.ts` › "Anthropic: keeps only `capabilities.structured_outputs.supported === true`", "Gemini: generateContent + family filter, strips `models/`". `src/server/ai/models.test.ts` › "listing ok → source provider", "any failure → source curated + reason", "empty eligible list → curated". |
| 3 | (Ticket AC3, codes + copy part) Test connection reports success, invalid key, quota or unavailable, with plain-English messages. The button and result line are SIM-119.2b. | `anthropic.test.ts` / `gemini.test.ts` › "testConnection: 200 (even `stop_reason: max_tokens`) → ok; 401 → ai_key_invalid; 402/429 → ai_quota; 5xx/timeout → ai_unavailable". `src/ui/copy/api.ts` has a message for each new code (`satisfies Record<ApiErrorCode, string>` makes `pnpm typecheck` fail otherwise). |
| 4 | (Ticket AC4) A provider 401/403 maps to `ai_key_invalid` → 422, and no AI failure code ever maps to 401 or 403. | Classifier tables in `anthropic.test.ts` / `gemini.test.ts` (401, 403, Gemini 400 `API_KEY_INVALID`). `src/lib/ai/failure.test.ts` › "every AI failure code maps to 422 or 502; none to 401/403". |
| 5 | (Ticket AC5) Adapter output is returned as `unknown` and is parsed by a lib validator before use. | `provider.test.ts` › `expectTypeOf(result.value).toEqualTypeOf<unknown>()` on `generateJson`. The consumers are SIM-119.3's `src/lib/validate/layout-ai.ts` parsers, called by SIM-119.4 (A3). |
| 6 | (Ticket Scope) Timeouts on every call; redirects refused; no retries; body caps. | `src/server/ai/request.test.ts` › "timeout → failed/timeout", "caller abort → failed/aborted", "`redirect: \"error\"` and `cache: \"no-store\"` passed", "body over cap → failed/too_large", "fetch called exactly once on 429 and 5xx". |
| 7 | The outbound model id is checked per provider before any request (no path injection). | `models.test.ts` › "providerModelId rejects `a/../../x`, `models/x:y`, uppercase, 65+ chars, wrong family"; `gemini.test.ts` › "invalid model → `invalid_model`, fetch never called"; "path uses the checked id". |
| 8 | Schemas sent to providers use only the portable subset. | `src/lib/ai/json-schema.test.ts` › "rejects minimum/maxLength/pattern/$ref/oneOf/anyOf, object without `additionalProperties: false`, depth > 32"; adapters › "non-portable schema → throws (programmer error), fetch never called". |

Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. No DB tests (no SQL in
this slice).

## Ming verification after merge
- After **SIM-119.2b** merges (this slice has no route or page to click): on production Settings → AI, with a real
  key of **each** provider: "Load models" shows the provider's list (not the curated fallback), "Test connection"
  reports success; a deliberately wrong key reports "rejected". This is the real check of the **Gemini facts, which
  were not verified against live docs** while planning (see Approach step 5).
- Production egress: the home server must reach `https://api.anthropic.com` and
  `https://generativelanguage.googleapis.com` directly (Node's `fetch` ignores `HTTPS_PROXY`; architect F8). If the
  test reports "did not answer" for both providers with valid keys, check egress first.
- The orchestrator adds both items to `work/ming-todo.md` (the planner edits only this file).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/ai/json-schema.ts` | create | `PortableJsonSchema` type (superset-compatible with SIM-119.3's `JsonSchemaNode`) and pure `checkPortableSchema(schema): string[]`. | No |
| `src/lib/ai/json-schema.test.ts` | create | Allowed / rejected keywords, `additionalProperties`, depth. | No |
| `src/lib/ai/models.ts` | create | `AiModelOption`, `providerModelId(provider, model)`, `eligibleAnthropicModels(raw)`, `eligibleGeminiModels(raw)` (pure filters over `unknown` page bodies). | No |
| `src/lib/ai/models.test.ts` | create | Filter fixtures, id checks, curated ids pass `providerModelId`. | No |
| `src/lib/ai/failure.ts` | create | `AI_FAILURE_CODES`, `AiFailureCode`, `aiFailureStatus(code): 422 \| 502` (used by SIM-119.2b and SIM-119.4 routes). | No |
| `src/lib/ai/failure.test.ts` | create | Status table, never 401/403. | No |
| `src/lib/ai-settings.ts` | modify | `CURATED_MODELS.anthropic` → current exact ids (step 6). SIM-119.2 owns this list from now on (SIM-119.1 plan step 5). | No |
| `src/lib/api/error.ts` | modify | Add `ai_key_invalid`, `ai_quota`, `ai_unavailable`, `ai_bad_output` to `API_ERROR_CODES` (array ends line 154). `invalid_model` already comes from SIM-119.1. | No |
| `src/ui/copy/api.ts` | modify | Plain-English messages for the four codes (record closes line 165). | No |
| `src/server/ai/types.ts` | create | Port types: `AiResult<T>`, `AiJsonRequest`, `AiProviderPort`, `AiDeps`, `AiTimeouts`, log entry type. | No |
| `src/server/ai/request.ts` | create | `requestJson(...)`: one fetch, `AbortSignal.any([AbortSignal.timeout(ms), caller])`, `redirect: "error"`, `cache: "no-store"`, capped body read, JSON parse, never throws. Named `request.ts`, not `http.ts`, to avoid confusion with the High path `src/server/http/**`. | No (not under `src/server/http/`) |
| `src/server/ai/request.test.ts` | create | Timeout, abort, redirect flag, caps, network error. | No |
| `src/server/ai/anthropic.ts` | create | Anthropic adapter: `generateJson`, `listModels`, `testConnection`, `classifyAnthropic(status, body)`. | No |
| `src/server/ai/anthropic.test.ts` | create | Request shape, classifier table, response checks, pagination, key hygiene. | No |
| `src/server/ai/gemini.ts` | create | Gemini adapter: same three ops, `classifyGemini(status, body)`. | No |
| `src/server/ai/gemini.test.ts` | create | Same coverage; fixtures marked "unverified shape". | No |
| `src/server/ai/provider.ts` | create | `createAiProvider({ provider, apiKey }, deps?)` factory; picks the adapter; key captured in closure only. | No |
| `src/server/ai/provider.test.ts` | create | Factory dispatch, key not on the port, `unknown` output type. | No |
| `src/server/ai/models.ts` | create | `listModelsWithFallback(port)` → `{ provider, source: "provider" \| "curated", models, reason? }`. | No |
| `src/server/ai/models.test.ts` | create | Fallback rules. | No |

No file matches a High path (`src/server/ai/**` is not `src/server/http/**` or `src/server/**/auth*`; no
`config.*`, no `.env.example`: timeouts are constants with deps overrides, not env).

## Data model / migration
None.

## API contract
None in this slice (no route). The internal port for SIM-119.2b and SIM-119.4:

```ts
// src/lib/ai/failure.ts
export const AI_FAILURE_CODES = ["ai_key_invalid", "ai_quota", "ai_unavailable", "ai_bad_output", "invalid_model"] as const;
export type AiFailureCode = (typeof AI_FAILURE_CODES)[number]; // each is an ApiErrorCode (compile-time check)
export function aiFailureStatus(code: AiFailureCode): 422 | 502;
// ai_key_invalid 422, ai_quota 422, invalid_model 422, ai_unavailable 502, ai_bad_output 502

// src/lib/ai/models.ts
export type AiModelOption = { id: string; label: string };
export function providerModelId(provider: AiProvider, model: string): string | null;

// src/server/ai/types.ts (server-only)
export type AiResult<T> = { ok: true; value: T } | { ok: false; code: AiFailureCode };
export type AiJsonRequest = {
  model: string;               // checked with providerModelId; bad id → { ok:false, code:"invalid_model" }, no fetch
  system: string; user: string; // stateless: one system + one user text per call
  schema: PortableJsonSchema;  // non-portable → throws (programmer error → withAuth 500)
  maxOutputTokens: number;     // integer 1..64000, else throws
  timeoutMs?: number;          // default 60_000
  signal?: AbortSignal;        // SIM-119.4 passes req.signal
};
export interface AiProviderPort {
  readonly provider: AiProvider;
  generateJson(req: AiJsonRequest): Promise<AiResult<unknown>>;
  listModels(o?: { signal?: AbortSignal }): Promise<AiResult<readonly AiModelOption[]>>;
  testConnection(model: string, o?: { signal?: AbortSignal }): Promise<AiResult<null>>;
}
export type AiDeps = {
  fetch?: typeof fetch;
  log?: (entry: AiLogEntry) => void; // default: console.error(JSON.stringify(entry)), like src/server/drive/drive.ts:72
  timeouts?: Partial<{ list: number; test: number; generate: number }>; // defaults 15_000 / 20_000 / 60_000
};
export type AiLogEntry = {
  event: "ai_provider"; provider: AiProvider; op: "generate" | "list" | "test";
  code: AiFailureCode; status?: number; reason?: AiLogReason; // reason from a fixed allowlist
};

// src/server/ai/provider.ts
export function createAiProvider(cred: { provider: AiProvider; apiKey: string }, deps?: AiDeps): AiProviderPort;
// A SIM-119.1 AiCredential (non-enumerable apiKey) can be passed as is.

// src/server/ai/models.ts
export function listModelsWithFallback(port: AiProviderPort, o?: { signal?: AbortSignal }): Promise<{
  provider: AiProvider; source: "provider" | "curated"; models: AiModelOption[];
  reason?: "ai_key_invalid" | "ai_quota" | "ai_unavailable" | "ai_bad_output";
}>;
```

## Tests to write
All provider tests use `vi.fn<typeof fetch>()` returning `new Response(...)`, a recording `log` sink, and `console.*`
spies. The key under test is a sentinel string like `sk-test-SENTINEL-0123456789abcdef`.

| Test (file › name) | Covers |
|---|---|
| `src/lib/ai/json-schema.test.ts` › accepts a schema using type/description/enum/properties/required/items/`additionalProperties: false` (object, array, string, integer, number, boolean) | AC8 |
| `json-schema.test.ts` › reports the path of `minimum`, `maximum`, `multipleOf`, `minLength`, `maxLength`, `pattern`, `format`, `$ref`, `$defs`, `oneOf`, `anyOf`, `allOf`, `patternProperties`, `minItems`, `maxItems`; an object without `additionalProperties: false`; an empty `enum`; depth > 32; unknown `type` | AC8 (verified Anthropic limits) |
| `src/lib/ai/models.test.ts` › `providerModelId`: anthropic `claude-opus-5-5` ok; `gpt-4`, `Claude-x`, `claude-`, 66-char id → null. gemini `gemini-2.5-flash` ok, `models/gemini-2.5-flash` → stripped and ok; `a/../../x`, `gemini-2.5:flash`, `gemini 2`, `GEMINI-2.5`, `gemini-1.5-pro`, `gemini-2.5-flash/x`, 65+ chars → null; Vietnamese `mô-hình` → null | AC7, domain focus |
| `models.test.ts` › `eligibleAnthropicModels`: fixture page (verified fields `id`, `display_name`, `created_at`, `max_input_tokens`, `max_tokens`, `capabilities.structured_outputs.supported`) keeps `supported === true` only; missing `capabilities`, `supported: "true"` (string), non-claude id, bad id → dropped; label = `display_name`, falls back to id; dedup; non-object / missing `data` → `[]` | AC2 |
| `models.test.ts` › `eligibleGeminiModels` (fixture marked unverified): keeps `supportedGenerationMethods` containing `generateContent`, strips `models/`; drops embedding, tts, image, live, aqa, learnlm, gemma, `gemini-1.x`, ids failing `providerModelId`; label = `displayName` or id | AC2 |
| `models.test.ts` › every `CURATED_MODELS[provider]` id passes `providerModelId(provider, id)`; anthropic curated is non-empty and its first entry is the default (shape only, no hard-coded names beyond the first-entry check) | curated list |
| `src/lib/ai/failure.test.ts` › table: `ai_key_invalid`/`ai_quota`/`invalid_model` → 422, `ai_unavailable`/`ai_bad_output` → 502; for every code status ∉ {401, 403}; every code is in `API_ERROR_CODES` | AC4, R7 |
| `src/server/ai/request.test.ts` › passes `redirect: "error"`, `cache: "no-store"`, a signal; 200 JSON → `{ kind: "response", status, json }`; non-JSON body → `json: undefined` | AC6 |
| `request.test.ts` › fetch that waits on `init.signal` with `timeoutMs: 5` → `{ kind: "failed", reason: "timeout" }`; caller `AbortController.abort()` → `reason: "aborted"`; fetch rejects (TypeError, incl. a refused redirect) → `reason: "network"`; `content-length` over cap → `too_large` without reading; streamed body over cap → `too_large` and stream cancelled | AC6 |
| `request.test.ts` › never throws; the returned object and thrown-then-caught errors carry no URL, headers or body text | R3 |
| `src/server/ai/anthropic.test.ts` › generateJson request: `POST https://api.anthropic.com/v1/messages`; headers `x-api-key`, `anthropic-version: 2026-10-21`, `content-type: application/json`; body `{ model, max_tokens, system, messages: [{ role: "user", content }], output_config: { format: { type: "json_schema", schema } } }`; body has no `temperature`, `top_p`, `top_k`, `thinking`, `tools`, `tool_choice`, `output_format`; no beta header | AC1, verified API |
| `anthropic.test.ts` › 200 `stop_reason: "end_turn"` with a thinking block then a text block holding JSON → `{ ok: true, value }` deep-equal to the parsed JSON | AC5 |
| `anthropic.test.ts` › 200 with `stop_reason: "refusal"` (with `stop_details.explanation` sentinel text) / `"max_tokens"` / no text block / text not JSON → `ai_bad_output`; the explanation text appears in no result or log | response checks, R3 |
| `anthropic.test.ts` › classifier table (status + `error.type`): 401 `authentication_error`, 403 `permission_error` → `ai_key_invalid`; 402 `billing_error` → `ai_quota`; 429 `rate_limit_error` → `ai_quota` (reason `rate_limit`); 429 with `error.details.error_code: "enforced_spend_limit_reached"` → `ai_quota` (reason `spend_limit`); 404 `not_found_error` on messages → `invalid_model`; 400 `invalid_request_error` → `ai_unavailable` (reason `bad_request`); 413 → `ai_unavailable` (`too_large`); 500, 529 `overloaded_error`, 503 → `ai_unavailable` (`server` / `overloaded`); unparseable error body → by status only | AC3, AC4 |
| `anthropic.test.ts` › timeout / network failure → `ai_unavailable` with reason `timeout` / `network`; over-cap 200 body → `ai_bad_output` (`too_large`); fetch called exactly once on 429 and 529 (no retry) | AC6 |
| `anthropic.test.ts` › listModels: `GET https://api.anthropic.com/v1/models?limit=100`, same headers; follows `has_more` with `after_id=<last_id>` (URLSearchParams), stops after 5 pages; result = eligible models; 401 → `ai_key_invalid` | AC2 |
| `anthropic.test.ts` › testConnection: body has `max_tokens: 1`, a one-property portable schema, the chosen model; 200 with `stop_reason: "max_tokens"` → `{ ok: true, value: null }`; 401 → `ai_key_invalid`; 402 → `ai_quota`; 529 → `ai_unavailable`; invalid model id → `invalid_model` with no fetch | AC3 |
| `anthropic.test.ts` › key hygiene: key only in the `x-api-key` header; URL contains no key; a 401 body that echoes the key → result `{ ok:false, code }` only, and no log entry or `console.*` call contains the key or the echoed message; log entries have exactly the allowed keys | AC1, R3 |
| `src/server/ai/gemini.test.ts` › generateJson request (shape unverified, see Approach 5): `POST https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`; header `x-goog-api-key`; no `key=` in the URL; body `{ systemInstruction: { parts: [{ text }] }, contents: [{ role: "user", parts: [{ text }] }], generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema, maxOutputTokens } }` | AC1 |
| `gemini.test.ts` › 200 `finishReason: "STOP"`, parts text (skipping parts with `thought: true`) joined and parsed → ok; `finishReason` `SAFETY`/`MAX_TOKENS`/`RECITATION`/other, `promptFeedback.blockReason`, empty `candidates`, bad JSON → `ai_bad_output` | AC5 |
| `gemini.test.ts` › classifier: 400 with `error.details[].reason: "API_KEY_INVALID"` → `ai_key_invalid`; 401, 403 `PERMISSION_DENIED` → `ai_key_invalid`; 429 / `RESOURCE_EXHAUSTED` → `ai_quota`; 404 `NOT_FOUND` → `invalid_model`; other 400 → `ai_unavailable` (`bad_request`); 500/503/504 → `ai_unavailable` | AC3, AC4 |
| `gemini.test.ts` › invalid model id (`a/../../x`, `gemini-2.5:flash`) → `invalid_model`, fetch never called; valid id is `encodeURIComponent`-ed into the path | AC7 |
| `gemini.test.ts` › listModels: `GET .../v1beta/models?pageSize=100`, follows `nextPageToken` (URLSearchParams `pageToken`), max 5 pages; testConnection: `maxOutputTokens: 1`, 200 → ok whatever `finishReason`; key hygiene as for Anthropic | AC1-AC3 |
| `src/server/ai/provider.test.ts` › `createAiProvider` returns the Anthropic / Gemini port by `provider`; unknown provider throws; `JSON.stringify(port)`, `util.inspect(port)`, `Object.keys(port)` do not contain the key; works with an object whose `apiKey` is non-enumerable (SIM-119.1 `AiCredential`); `expectTypeOf` of `generateJson` value is `unknown` | AC1, AC5 |
| `provider.test.ts` › generateJson with a non-portable schema or `maxOutputTokens` 0 / 64001 / 1.5 throws, fetch never called | AC8 |
| `src/server/ai/models.test.ts` › port list ok with ≥ 1 model → `source: "provider"`, no `reason`, curated not merged; ok with 0 models → curated, `reason: "ai_bad_output"`; failure `ai_key_invalid` / `ai_quota` / `ai_unavailable` → curated + same `reason`; `invalid_model` from list (should not happen) → curated + `ai_unavailable`; curated items are `{ id, label: id }` | AC2 |

## Approach
1. **Lib first (pure, rule 6).**
   - `src/lib/ai/json-schema.ts`: `PortableJsonSchema = { type: "object"|"array"|"string"|"integer"|"number"|"boolean";
     description?: string; enum?: readonly string[]; properties?: Record<string, PortableJsonSchema>; required?:
     readonly string[]; additionalProperties?: false; items?: PortableJsonSchema }`. SIM-119.3's `JsonSchemaNode`
     (its plan §2) is assignable to it. `checkPortableSchema` walks the value as `unknown` (so it also catches extra
     keys at runtime) and returns error paths: any key outside the type, every `object` without
     `additionalProperties: false` (Anthropic requires it), empty `enum`, depth > 32 (no recursion is possible with
     plain objects, but a cycle guard via a `Set` of visited nodes is cheap). Numeric and string constraints are
     excluded on purpose: Anthropic structured output does not support them (verified), so limits stay in
     descriptions and in SIM-119.3's validators.
   - `src/lib/ai/models.ts`: `ANTHROPIC_MODEL_RE = /^claude-[a-z0-9][a-z0-9.-]{0,63}$/`; `GEMINI_MODEL_RE =
     /^gemini-[0-9][a-z0-9.-]{0,62}$/` applied after stripping one leading `models/`; Gemini eligibility additionally
     needs major version ≥ 2 (`/^gemini-(?:[2-9]|[1-9][0-9])(?:\.[0-9]+)?-/`) and no token in
     `embedding|tts|image|live|aqa|learnlm` (split on `-`). Anthropic eligibility is the API flag
     `capabilities.structured_outputs.supported === true` plus `ANTHROPIC_MODEL_RE` (verified: no family regex
     needed). Both filters read `unknown`, never throw, dedup by id, keep provider order, cap at 50.
   - `src/lib/ai/failure.ts`: the table in the API contract. Add a type-level check
     `AiFailureCode extends ApiErrorCode` (e.g. `const _check: readonly ApiErrorCode[] = AI_FAILURE_CODES`).
2. **Error codes and copy.** Append the four codes to `API_ERROR_CODES` (`src/lib/api/error.ts`, before line 154) and
   messages to `src/ui/copy/api.ts` (before line 165):
   - `ai_key_invalid`: "The AI provider rejected this API key."
   - `ai_quota`: "The AI provider says this key is out of credit or rate limited. Try again later."
   - `ai_unavailable`: "The AI provider did not answer. Try again later."
   - `ai_bad_output`: "The AI provider returned an answer simap could not use. Try again."
   (`invalid_model` exists from SIM-119.1: "Choose a model from the list.")
3. **Request helper** `src/server/ai/request.ts` (`import "server-only"`):
   `requestJson(doFetch, url, init, { timeoutMs, signal?, maxBytes })` →
   `{ kind: "response"; status: number; json: unknown }` or `{ kind: "failed"; reason: "timeout" | "aborted" |
   "network" | "too_large" }`. Signal = `AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])])`
   (Node 22; precedent `AbortSignal.timeout` in `src/server/identity/jwks.ts:60`). The timeout covers headers and
   body. Fetch init always adds `redirect: "error"` (undici keeps custom key headers on cross-origin redirects,
   architect F6) and `cache: "no-store"` (Next's patched fetch). The body is read with a byte cap, copying
   `readCapped` (`src/server/drive/client.ts:172-199`): content-length precheck, streamed count, `reader.cancel()`.
   Caps: generate 1 MB, list page 512 KB, test 64 KB, error bodies 16 KB. Timeout vs abort is told apart by
   `signal.reason?.name === "TimeoutError"`. The helper catches everything and never puts the URL, headers, body or
   `err.message` into its result. **No retries** anywhere (each call may spend the org's money; the caller owns the
   budget).
4. **Anthropic adapter** `src/server/ai/anthropic.ts` (facts verified against the Claude API reference, 2026-12-11):
   - Constants: `BASE = "https://api.anthropic.com"`, `VERSION = "2026-10-21"`. Headers `x-api-key`,
     `anthropic-version`, `content-type: application/json`. No beta header.
   - `generateJson`: `providerModelId` → `checkPortableSchema` (throw if errors) → POST `/v1/messages` with
     `{ model, max_tokens: maxOutputTokens, system, messages: [{ role: "user", content: user }], output_config:
     { format: { type: "json_schema", schema } } }`. **Never** send `temperature`/`top_p`/`top_k` (400 on version
     2026-10-21), `thinking` or `budget_tokens` (400 on Opus 5.5, thinking always on), or `tools`/`tool_choice`
     (forced tool choice is 400 on Opus 5.5, Sonnet 5.5, Fable). `output_config.effort` is not sent (provider default;
     SIM-119.4 may add an `effort` option to the port later if it needs one).
   - Response: accept only `stop_reason === "end_turn"`; `refusal` and `max_tokens` (and anything else) →
     `ai_bad_output` with reason `refusal` / `max_tokens` / `stop_other`. Never read `stop_details` into results or
     logs. Join the `content[]` blocks of `type === "text"` (thinking blocks ignored, never logged) and `JSON.parse`;
     failure → `ai_bad_output` (`not_json`).
   - `classifyAnthropic(status, body: unknown) → { code, reason }`: by status, refined by `body.error.type` and
     `body.error.details.error_code`: 401/403 → `ai_key_invalid`; 402 (`billing_error`) → `ai_quota`; 429 →
     `ai_quota` (`spend_limit` if `enforced_spend_limit_reached`, else `rate_limit`); 404 → `invalid_model` for
     generate/test, `ai_unavailable` for list; 400 → `ai_unavailable` (`bad_request`; covers schema rejected, CMEK
     orgs where structured outputs are unavailable for Fable/Mythos, and unsupported model features); 413 →
     `ai_unavailable` (`too_large`); 5xx/529 → `ai_unavailable` (`server`/`overloaded`); any other status (incl. a
     3xx that slipped through) → `ai_unavailable` (`other`). `error.message` is never read.
   - `listModels`: GET `/v1/models?limit=100`, then `?limit=100&after_id=<last_id>` while `has_more === true`, at most
     5 pages; one timeout (`timeouts.list`) shared by all pages via one signal; result = `eligibleAnthropicModels` of
     each page, merged, dedup, cap 50.
   - `testConnection(model)`: POST `/v1/messages` with `max_tokens: 1`, `messages: [{ role: "user", content: "ping" }]`,
     and `output_config.format` with the fixed schema `{ type: "object", properties: { ok: { type: "boolean" } },
     required: ["ok"], additionalProperties: false }`, so a model or org that cannot do structured output fails here.
     **Any 200 is success** (it may stop at `max_tokens`), body not parsed beyond the cap. Cost: a few input tokens
     on the org's key (SIM-119.2b tells the Admin).
   - Failure log: `log({ event: "ai_provider", provider: "anthropic", op, code, status?, reason? })` once per failed
     op; nothing on success. Reasons come from one allowlist in `types.ts`.
5. **Gemini adapter** `src/server/ai/gemini.ts`. **Every Gemini fact below is UNVERIFIED** (the docs host was blocked
   while planning; it comes from the consults). The implementer must **verify each item against the current Gemini
   API docs at implementation time** and record the result, item by item, in impl-log; a mismatch changes only this
   file, its classifier and its test fixtures:
   - (verify) Base `https://generativelanguage.googleapis.com/v1beta`; key header `x-goog-api-key` (never `?key=`).
   - (verify) List: GET `/v1beta/models?pageSize=100`, `nextPageToken` → `pageToken`, max 5 pages; items `name:
     "models/…"`, `displayName`, `supportedGenerationMethods`.
   - (verify) Generate: POST `/v1beta/models/${encodeURIComponent(id)}:generateContent` (id already passed
     `providerModelId`, so it has no `/` or `:`) with `systemInstruction`, `contents`, and `generationConfig:
     { responseMimeType: "application/json", responseJsonSchema: schema, maxOutputTokens }`. If the docs show
     `responseJsonSchema` is unsupported on the eligible models, use `responseSchema` with a small pure translator in
     `gemini.ts` that drops `additionalProperties` (golden test), and record it.
   - (verify) Response: `candidates[0].finishReason === "STOP"`; text = `candidates[0].content.parts[]` with string
     `text` and not `thought: true`, joined; `promptFeedback.blockReason` or empty candidates → `ai_bad_output`.
   - (verify) Errors `{ error: { code, message, status, details } }`: bad key = 400 with `details[].reason ===
     "API_KEY_INVALID"` → `ai_key_invalid`; 401/403 → `ai_key_invalid`; 429 or `status: "RESOURCE_EXHAUSTED"` →
     `ai_quota`; 404 → `invalid_model` (generate/test) / `ai_unavailable` (list); other 4xx → `ai_unavailable`
     (`bad_request`); 5xx → `ai_unavailable`. `message` is never read.
   - (verify) Test: generateContent with `maxOutputTokens: 1` and the same tiny schema; any 200 is success (thinking
     models may stop at `MAX_TOKENS`). If the docs show `maxOutputTokens: 1` is rejected on thinking models, use the
     smallest accepted value and record it.
6. **Curated list** (`src/lib/ai-settings.ts`, SIM-119.1's constant): anthropic → `claude-opus-5-5` (first = the
   default the SIM-119.1 form selects on provider change), `claude-sonnet-5-5`, `claude-haiku-5-5`, exact ids, no
   date suffix. The implementer confirms each has `capabilities.structured_outputs.supported` in the models
   reference and drops any that does not. `claude-fable-5-2` is left out of the fallback because structured outputs
   are unavailable for Fable in CMEK orgs (the provider list still offers it when the flag says so). Gemini stays
   `gemini-2.5-pro`, `gemini-2.5-flash` unless the Gemini docs check (step 5) shows they are retired.
7. **Factory and fallback service.** `src/server/ai/provider.ts`: `createAiProvider(cred, deps)` reads
   `cred.provider` and `cred.apiKey` once into closure variables of the chosen adapter; the returned object has only
   `provider` and the three methods (key never a property). No module-level state, no caching (stateless calls; a
   SIM-119.4 repair round puts the previous output into the next `user` text). `src/server/ai/models.ts`:
   `listModelsWithFallback` as in the API contract; curated ids become `{ id, label: id }`; a successful provider list
   is never merged with the curated one.
8. Run all checks; record line counts and the Gemini verification results in impl-log.

Rules: **R1** server files start with `import "server-only"`; lib files are pure and import only lib; nothing in UI or
pages imports `src/server/ai`. **R3** keys only in headers, never in URLs, results, errors or logs; logs are
`{event, provider, op, code, status, reason}` with allowlisted values only; provider message, refusal explanation,
prompt and response text are never logged; no new env names. **R6** no DB access in this slice (the adapter gets the
key from its caller; SIM-119.2b/119.4 read it with SIM-119.1's org-scoped `readAiCredential`). **R7** no route in this
slice; `aiFailureStatus` returns only 422/502 and its test pins that. **R5** tests above. **R4** routes, UI and
`LayoutAi` are excluded. No CSP change: all calls are server-side, `connect-src` (`src/lib/security/headers.ts`) is for
the browser (architect F7).

## Specialist input used
- consult-software-architect:
  - Adopted: Rec1 option A (generic port; `LayoutAi` to SIM-119.4); Rec2 result union, stateless calls, key in
    closure; Rec3 portable subset in lib with `checkPortableSchema` (SIM-119.3 builds the schemas); Rec4 one classifier
    per provider, reason allowlist for logs only, 422/502 only; Rec5 shared helper with `AbortSignal.any`,
    `redirect: "error"`, `cache: "no-store"`, body caps, no retries; Rec6 pure filters + curated fallback with 200;
    Rec7 per-provider outbound id check + `encodeURIComponent`, Gemini key header only; Rec9 logging; Rec10 test list;
    F7 no CSP change; Q3 reuse 422 `invalid_model` for a provider 404; Q4 test = minimal generation; Q6 `ai_quota`
    422.
  - Rejected (overridden by the verified Claude API reference): forced tool call for Claude (forced `tool_choice` is
    400 on Opus 5.5 / Sonnet 5.5 / Fable) → native `output_config.format`; "min/max are in the common subset" →
    excluded (unsupported by Anthropic structured output); F4 "no capability flag" / family regex for Anthropic →
    `capabilities.structured_outputs.supported`; F3/Rec4 "credit balance" message match → 402 `billing_error`.
  - Changed: helper file named `src/server/ai/request.ts` instead of `http.ts` (avoids confusion with the High path
    `src/server/http/**`); `model` is a per-call argument, not part of the credential (list and test run with a model
    the Admin has not saved yet); timeouts list 15 s (shared across pages), test 20 s, generate 60 s.
  - Deferred to SIM-119.2b: Rec8 routes and validators, the UI half of Rec6 ("Couldn't load models: showing defaults").
- consult-api-platform-engineer:
  - Adopted: never forward provider messages; keys only in headers; one fixed host constant per provider; no retries;
    body caps; echo-the-key test; logs `{event, provider, op, code, status}`; plain-English messages (reworded).
  - Rejected: `anthropic-version: 2023-06-01` and forced tool call (superseded by verified facts); 502 for `ai_quota`
    (spec groups it with 422 codes; the architect's 422 is used); `details.retry_after` (`apiError` takes no details,
    `src/server/http/respond.ts:5`, and that file is a High path); the in-memory per-org limiter (no source asks for
    it, D114 says no quota → follow-up, A6).
  - Deferred to SIM-119.2b: open questions 1-3 (typed key with stored-key fallback of the same provider only; stored-key
    test; keep the typed key in form state until Save, which needs an exception to SIM-119.1's "cleared after every
    response" rule), `ai_not_configured`, UI "Load models" on blur/button with no per-keystroke calls.

## Assumptions
- **A1 Builds on SIM-119.1 (READY plan, batch 2026-12-11-1, not merged).** Uses from
  `/home/user/wt-SIM-119.1/work/tickets/SIM-119.1/plan.md`: `AI_PROVIDERS`/`AiProvider`, `CURATED_MODELS`,
  `AI_MODEL_RE` (`src/lib/ai-settings.ts`), the `invalid_model` API code, and (for callers) `readAiCredential` /
  `AiCredential` with a non-enumerable `apiKey` (`src/server/ai/settings.ts`). This slice does not call
  `readAiCredential`; SIM-119.2b and SIM-119.4 do. The `/api/org/ai-settings` route and `src/ui/ai-settings/*` are
  untouched here. If SIM-119.1's names shift before merge, the implementer follows the merged names and records it.
  Implementation starts only after SIM-119.1 is merged (Depends on).
- **A2 SIM-119.3 (BLOCKED on D113 Q1, unrelated).** `/home/user/wt-SIM-119.3/work/tickets/SIM-119.3/plan.md` owns
  `buildPlanJsonSchema`, `SIZE_JSON_SCHEMA`, `JsonSchemaNode` (`src/lib/layout-ai/schema.ts`) and the validators.
  Its allowed keywords (type, properties, required, items, enum, description, `additionalProperties: false`) are a
  subset of `PortableJsonSchema`, so its schemas pass `checkPortableSchema`. SIM-119.4 adds the drift test that runs
  `checkPortableSchema` over SIM-119.3's schemas. SIM-119.4 owns the prompt prose.
- **A3 AC5 consumer.** "Parsed by a validator in `src/lib/` before use" is met by the type (`unknown`) here and by
  SIM-119.4 calling SIM-119.3's parsers. No layout validator is written in this slice.
- **A4 Hotspots** (expect rebases): `src/lib/api/error.ts` and `src/ui/copy/api.ts` (SIM-119.1, SIM-119.4);
  `src/lib/ai-settings.ts` (SIM-119.1 creates it). `src/server/ai/` is shared as a directory with SIM-119.1
  (`keyring.ts`, `settings.ts`) but no file overlaps. SIM-119.4 will add `src/server/ai/prompts.ts` and the
  `LayoutAi` module. No other ticket is IN_PROGRESS, REVIEW or DONE on these files today.
- **A5 Verified vs unverified.** Anthropic facts come from the official Claude API reference bundled with the
  planning session (2026-12-11). Gemini facts are unverified (step 5); Ming's real-key check after SIM-119.2b is the
  final proof.
- **A6 No rate limiter.** No source asks for one (D114: "No usage quota"); the platform consult's per-org limiter on
  the list/test routes becomes a follow-up for SIM-119.2b to propose ("best-effort per-org limit on
  `/api/org/ai-settings/{models,test}` with the existing `rate_limited` code").
- **A7 `maxOutputTokens` and thinking.** Opus 5.5 always thinks and Gemini thinking models may count thinking tokens,
  so `max_tokens`/`maxOutputTokens` cap total output. SIM-119.4 must set generous limits; too small a limit surfaces
  as `ai_bad_output` (`max_tokens`), never as a crash.
- **A8 Size of slice A.** About 620 product lines (lib ~180, request ~90, anthropic ~150, gemini ~160, types/provider/
  models ~60, codes/copy ~10) plus about 850 test lines (mostly classifier and fixture tables). That is above the
  ~400 guide, like SIM-119.1/119.3 slices; most of it is per-provider tables. If the diff passes ~800 product lines,
  the implementer stops and records it; the fallback is to move `gemini.ts` and its tests to SIM-119.2c.

## Blocking questions
None. M-127/OQ-90 are answered (D190). The consults' open questions are settled above from the spec, decisions, the
verified Claude API reference or repo precedent; the ones about routes and UI move to SIM-119.2b with the defaults
listed under Specialist input. The scope move of `LayoutAi` to SIM-119.4 and the split are shown under Scope summary
for Ming's approval round; if Ming prefers option B (119.2 declares a `LayoutAi` type only), it is a one-file
addition (`src/server/ai/layout-ai.ts`, types only) and does not change the rest of this plan.

## Split proposal
About 1,050 product lines in total (architect Risk "Size"), more than one implement/review cycle. Two slices, like
SIM-119.3:

| Slice | Contents | Ticket ACs | Estimate |
|---|---|---|---|
| **A: this plan (SIM-119.2)** | `src/lib/ai/{json-schema,models,failure}.ts`, `src/server/ai/{types,request,anthropic,gemini,provider,models}.ts`, error codes + copy, curated list update, tests | AC1, AC4, AC5; AC2 and AC3 for lib/server (filter, fallback, test op, codes, copy) | ~620 product + ~850 test |
| **B: new ticket SIM-119.2b** (depends on SIM-119.2 and SIM-119.1) | `POST /api/org/ai-settings/models` `{provider, api_key?}` → 200 `{provider, source, models, reason?}` (always 200, curated on failure); `POST /api/org/ai-settings/test` `{provider, model, api_key?}` → 200 `{ok:true}` or `aiFailureStatus(code)` with the `ai_*` code; both `withAuth(…, {tier:"admin"})`, `no-store`, POST so keys stay out of URLs; validators in `src/lib/validate/ai-settings.ts` reusing SIM-119.1's key/model rules, no extra keys; key source = typed key, else the stored key via `readAiCredential` only if its provider equals the request's (else 422 `invalid_api_key`; `not_configured`/`needs_reentry` → test 422 `invalid_api_key`, models → curated); Settings → AI model picker ("Load models" button / key blur, never per keystroke), "Test connection" button and result line, "showing defaults" note when `source` is curated; keep the typed key in form state after a list/test response until Save or Remove (explicit exception to SIM-119.1's clear rule); route tests: Manager/User 403 from `withAuth`, every `ai_*` → 422/502 never 401/403, key in no body or log | AC2 and AC3 (UI and route part), AC4 at route level | ~420 product + ~500 test |

The orchestrator creates SIM-119.2b (Areas api, ui, security; Gate plan-approval is not required by High paths but
follows the parent's gate) and records the moves in Handoff (see the report).
