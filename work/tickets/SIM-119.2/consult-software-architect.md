# Consult: software-architect — SIM-119.2

# Consult: software-architect, SIM-119.2 (provider adapters)

Read-only consult. I read the ticket, spec LAY-08, §4 and §8, D110–D117 and D190, the READY SIM-119.1 plan, the SIM-119.3 consult, the SIM-119.4 ticket, and the repo precedents: `src/server/drive/client.ts`, `src/server/presence/provider/{types,pull}.ts`, `src/server/identity/jwks.ts` and `src/lib/api/error.ts`.

**Caveat:** the provider API details below (endpoints, headers, structured-output fields, error shapes) come from what I know as of mid-2026. I checked none of them against live docs. The implementer must check each one against the current Anthropic and Gemini docs and record what they found in impl-log.

## Findings

**F1. The ticket's `LayoutAi` (`suggestSize`, `generatePlan`) clashes with the agreed prompt ownership.**
- The SIM-119.3 consult settled that 119.3 owns the plan/size JSON schemas and the catalog brief in lib, and that the prompt prose stays in `src/server/ai/`.
- But `suggestSize`/`generatePlan` can only be written with the prose and 119.3's schemas. 119.2 does not depend on 119.3 (Depends: SIM-119.1 only).
- SIM-119.4's test plan already mocks "a fake `LayoutAi`".
- So if 119.2 builds `LayoutAi` as the ticket says, 119.2 has to depend on 119.3 or ship placeholder prompts. Either breaks R4 or the ordering.

**F2. Precedents to copy.**
- `createDriveClient` injects `fetch`, `log` and `timeouts`, uses `AbortController` plus `setTimeout`, sends `cache: "no-store"`, reads bodies with a size cap, and throws an error class whose message is only the code.
- `ProviderPullError` uses a static message and never includes provider text.
- Logs follow `{event, op, code, status, reason}`, where `reason` comes from an allowlist (`client.ts:6-10, 46-72`).
- Routes map upstream failures to 502 domain codes (`drive_error`, `identity_unavailable`). `music/library.ts:62` already states "never 401/403 (R7)".
- The adapter should copy these patterns, not invent new ones.

**F3. Gemini signals a bad key with HTTP 400, not 401.** It answers 400 `INVALID_ARGUMENT` with `error.details[].reason = "API_KEY_INVALID"`. Mapping by status alone would turn a bad Gemini key into an "unavailable" or "bad request" error and fail AC4's intent. Anthropic sends 401 `authentication_error` and 403 `permission_error`. An Anthropic account that is out of credit gets 400 `invalid_request_error`, which can only be told apart by its message text.

**F4. Neither provider has a reliable "supports JSON-schema output" flag in its model list.**
- Anthropic `GET /v1/models` returns `id`, `display_name` and `created_at`, paginated with `after_id`/`has_more`.
- Gemini `GET /v1beta/models` returns `name: "models/…"`, `supportedGenerationMethods` and token limits.
- So "filtered to models with JSON-schema output" (LAY-08) has to be a rule we maintain: a family allowlist or regex per provider. No API field covers it.

**F5. The two providers express structured output differently.**
- **Claude:** either native structured outputs (`output_format`/`output_config` JSON schema; beta header status must be checked) or a forced tool call (`tools[{name, input_schema}]`, `tool_choice: {type:"tool"}`). The forced tool call is GA on every model.
- **Gemini:** `generationConfig.responseMimeType: "application/json"` plus either `responseSchema` (OpenAPI subset) or `responseJsonSchema` (JSON Schema, newer models).
- **Common subset:** object/array/string/integer/number/boolean, `properties`, `required`, `items`, `enum`, min/max, `minItems`/`maxItems`, `maxLength`, `description`. No `$ref`, `oneOf`/`anyOf`, `patternProperties` or recursion. This matches the 119.3 consult (R-b).

**F6. Two security holes in the outbound path that the plan must close.**
- **Path injection.** For Gemini the model id goes into the URL path (`/v1beta/models/{model}:generateContent`). 119.1's `AI_MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._:\/@-]{0,99}$/` accepts `/`, `:` and `..` (for example `a/../../x`). The host stays fixed, so this is not SSRF. But it can point the org's key at other endpoints on Google's host.
- **Redirects.** undici's `fetch` drops `Authorization` on a cross-origin redirect but **not** custom headers such as `x-api-key` or `x-goog-api-key`.

**F7. CSP needs no change.** All calls are server-side. `connect-src` (`src/lib/security/headers.ts`, checked by `scripts/check-headers.mjs:69`) is for the browser and must not gain the provider hosts. The browser only ever calls `/api/org/ai-settings/*`.

**F8. Node 22's `fetch` ignores `HTTPS_PROXY`.** If the home server's egress goes through a proxy, calls fail as `ai_unavailable`. Today the deployment only needs `api.mmlabs.online`, which is reached directly.

**F9. The scope needs routes and UI the ticket's file list does not name.**
- "Test connection" and the model picker need endpoints. 119.1 ships only GET/PUT/DELETE on `/api/org/ai-settings`.
- The UI parts (`src/ui/ai-settings/*`) were already flagged as a hotspot in 119.1 A5.

## Recommendations

**Rec1. Settle the scope boundary (R4, F1).** I recommend option A.
- **Option A (recommended):** 119.2 ships a generic provider port with no domain knowledge. 119.4 adds `LayoutAi` (`suggestSize`, `generatePlan`) as a thin server module that joins the prompt prose (`src/server/ai/prompts.ts`, owned by 119.4), the schemas and brief from 119.3, and the 119.2 port. 119.4's "fake `LayoutAi`" tests still work.
  - Gain: no dependency from 119.2 on 119.3, and adapters that can be tested alone.
  - Cost: the ticket's `LayoutAi` line moves to 119.4. Record it in both tickets' Handoff and in the plan's scope summary. This is not a spec conflict, because the spec never names `LayoutAi`.
- **Option B:** 119.2 declares only the `LayoutAi` TypeScript interface (types, no implementation) next to the port, and 119.4 implements it. This keeps the ticket wording at the cost of an unused type in 119.2.

**Rec2. Port shape (AC5, R1).**
- In `src/server/ai/types.ts` (server-only):
  ```ts
  export type AiFailureCode = "ai_key_invalid" | "ai_quota" | "ai_unavailable" | "ai_bad_output";
  export type AiResult<T> = { ok: true; value: T } | { ok: false; code: AiFailureCode };
  export interface AiAdapter {
    readonly provider: AiProvider;
    generateJson(req: {
      system: string; user: string;            // stateless: one system + one user text per call
      schemaName: string; schema: PortableJsonSchema;
      maxOutputTokens: number; timeoutMs?: number; signal?: AbortSignal;
    }): Promise<AiResult<unknown>>;
    listModels(o?: { signal?: AbortSignal }): Promise<AiResult<readonly AiModelOption[]>>;
    testConnection(model: string, o?: { signal?: AbortSignal }): Promise<AiResult<void>>;
  }
  export function createAiAdapter(cred: AiCredential, deps?: { fetch?: typeof fetch; log?: Log; timeouts?: Partial<Timeouts> }): AiAdapter;
  ```
- **Return a result union, do not throw**, for every provider failure. R7 mapping then shows up in the types and is easy to test. Only programmer errors throw, and `withAuth` turns those into 500.
- **Keep calls stateless.** 119.4's repair round puts the previous plan JSON and the error list into the next `user` text. This avoids tool_use/tool_result turn pairing on Claude and keeps both adapters the same.
- `value` is the parsed JSON (`unknown`): the tool `input` on Claude, or `JSON.parse` of `candidates[0].content.parts[].text` on Gemini. 119.3's `src/lib/validate/layout-ai.ts` parsers are the only consumers (AC5).
- Capture the key in the factory closure and read it only when building the header. Never store it on the returned object (this keeps 119.1's non-enumerable `apiKey` intact).

**Rec3. Shared schema type: own the portable subset in lib, not the schemas.**
- `src/lib/ai/json-schema.ts` holds the `PortableJsonSchema` type and a pure `checkPortableSchema(schema) → string[]` (unsupported keyword paths), with tests.
- 119.3 builds its schemas as plain objects. 119.4 adds one test that runs `checkPortableSchema` over 119.3's schemas, which guards against drift.
- **Claude:** I recommend the forced tool call (`input_schema` = schema; `strict: true` if available). It is GA on all models and makes "eligible" trivial for Claude. Native structured outputs is the alternative; it decodes more strictly but may need a beta header and a narrower model set. The lib validator is the real guard either way.
- **Gemini:** pass `responseJsonSchema` if every eligible model supports it. Otherwise use a small pure translator to the `responseSchema` OpenAPI form (drop `additionalProperties`), with a golden test.

**Rec4. Error mapping in one pure function per provider (AC3, AC4, R7).**
- Write `classifyAnthropic(status, bodyJson)` and `classifyGemini(status, bodyJson)`, each returning `{code, reason}` where `reason` is from an allowlist used only in logs.
- Then one `aiRefusal(code)` maps codes to statuses: `ai_key_invalid` and `ai_quota` → 422; `ai_unavailable` and `ai_bad_output` → 502 (spec "422/502").

| Provider signal | Code |
|---|---|
| Anthropic 401 / 403; Gemini 401 / 403, or 400 with reason `API_KEY_INVALID` | `ai_key_invalid` |
| 429 (Anthropic `rate_limit_error`, Gemini `RESOURCE_EXHAUSTED`); Anthropic 400 whose message has "credit balance" (classifier only, never logged) | `ai_quota` |
| 5xx, Anthropic 529 overloaded, network error, timeout, caller abort, 3xx (redirects refused), other 4xx (schema rejected, 413) | `ai_unavailable` (reason `bad_request` / `timeout` / … so a schema-complexity 400 can be diagnosed from logs) |
| 200 with no tool_use / empty candidate, `stop_reason: "max_tokens"`, Gemini `finishReason` ≠ `STOP` (SAFETY, MAX_TOKENS, RECITATION) or `promptFeedback.blockReason`, unparseable JSON, body over the cap | `ai_bad_output` |

- Never return any 401/403 from an AI path. 119.4 may write the run row after a failed call, and those codes keep that safe.
- Call the adapter outside any DB transaction, as `pull.ts:33` already states.

**Rec5. Timeouts and abort.**
- Use one shared helper `src/server/ai/http.ts`: `requestJson(fetch, url, init, { timeoutMs, signal, maxBytes })`. It combines `AbortSignal.timeout(ms)` and the caller's signal with `AbortSignal.any` (Node 22), and the timeout covers headers and body.
- It sends `redirect: "error"` (F6) and `cache: "no-store"`, and reads the body with a cap (1 MB for generation, 512 KB for model lists), copying Drive's `readCapped`.
- Default timeouts (configurable through deps, not env): list 10 s, test 15 s, generate 60 s.
- Do not retry inside the adapter: generation costs the org money and the caller owns the overall budget.
- 119.4 should pass `req.signal` so a closed browser tab stops the provider call, and should set a total deadline over its 3 calls. Note this in 119.4's Handoff.

**Rec6. Model listing (AC2).**
- Pure `src/lib/ai/models.ts`: `eligibleModels(provider, raw: unknown) → AiModelOption[]` (`{id, label}`), sorted, deduplicated and capped at 50.
  - **Anthropic:** ids matching a family allowlist regex kept next to `CURATED_MODELS`. Follow `has_more` for at most 3 pages.
  - **Gemini:** `supportedGenerationMethods` contains `generateContent`. Strip the `models/` prefix. Exclude ids containing embedding, tts, image, live, aqa or learnlm, and require gemini ≥ 2.
- Server service `listAiModels(...)` returns `{ models, source: "provider" | "curated" }`. **Any** failure (and having no key) gives the curated list with HTTP 200, never an error. The UI should still show "Couldn't load models: showing defaults" when `source` is `curated` and a key was available.
- Re-check the `CURATED_MODELS` ids in 119.1's plan against current provider ids during implementation. Tests should check shape and regex only, not specific model names.

**Rec7. Outbound model id (F6).**
- Add `providerModelId(provider, model)` in lib. Gemini: `/^[a-z0-9][a-z0-9.-]{0,63}$/` after stripping `models/`. Anthropic: `/^claude-[a-z0-9.-]{1,64}$/`. Also `encodeURIComponent` the path segment.
- A stored model that fails this check returns 422 `invalid_model` (the code exists from 119.1) and is never sent.
- Gemini's key goes only in the `x-goog-api-key` header, **never in `?key=`**, so no URL contains a key.

**Rec8. Routes (thin, Admin, `no-store`, all POST so the key stays out of URLs and access logs).**
- `POST /api/org/ai-settings/models` with body `{provider, api_key?}` → 200 `{models, source}`. With no `api_key`, use `readAiCredential`. If the stored provider differs from the requested one, or the credential is `not_configured`/`needs_reentry`, return the curated list.
- `POST /api/org/ai-settings/test` with body `{provider, model, api_key?}` → 200 `{ok:true}`, or 422/502 with an `ai_*` code. With no `api_key` and no usable stored key of that provider → 422 `invalid_api_key`.
- Test = one minimal generation on the chosen model (Claude `max_tokens: 1`; Gemini `maxOutputTokens: 1`, where a 200 counts as success even if thinking cuts it short). A plain list call cannot detect quota or model access, and AC3 needs "quota".
- Validators go in `src/lib/validate/ai-settings.ts`, reusing 119.1's key and model rules.
- Add the 4 `ai_*` codes to `API_ERROR_CODES` and give them plain-English copy in `src/ui/copy/api.ts` (AC3), for example "The API key was rejected by the provider." The `{models, source}` reader goes in lib for the UI.

**Rec9. R3 logging.**
- Log only `{event:"ai_provider", provider, op:"generate"|"list"|"test", code, status?, reason?}`.
- Never log the URL, headers, request body (prompt), response text, `err.message` or `err.cause`.
- Tests: a recording `log` sink plus `console.*` spies. Assert that neither the key string nor a sentinel prompt string appears in any log entry, response body or result object, on success, every failure class and timeout.

**Rec10. Tests with a fake fetch (R5, test plan).**
- Use `vi.fn<typeof fetch>()` returning `new Response(...)`.
- **Request shape:** URL host and path; `x-api-key` + `anthropic-version` / `x-goog-api-key`; no key in the URL; `redirect: "error"`; schema placed correctly; `max_tokens` set.
- **Classifier tables:** one case per row of Rec4, including Gemini 400 `API_KEY_INVALID` and Anthropic 529.
- **Timeout:** a fetch that waits on `init.signal` and rejects when aborted, with timeouts in single-digit ms, giving `ai_unavailable` reason `timeout`. A caller abort is a separate test.
- **Body cap:** an oversized body gives `ai_bad_output`.
- **Models:** filter fixtures, pagination stop, fallback to curated.
- **Schema:** `checkPortableSchema` rejects `$ref`/`oneOf`. Golden test for the Gemini translator if one is used.
- **Routes:** the two routes have 403 tests (Manager/User), and every `ai_*` failure gives 422/502 and never 401/403.

**Rec11. Files (proposed).**
- Server: `src/server/ai/{types,http,anthropic,gemini,adapter,models-service}.ts` plus tests.
- Lib: `src/lib/ai/{json-schema,models}.ts` plus tests.
- Routes: `src/app/api/org/ai-settings/{models,test}/route.ts` plus tests.
- Edits: `src/lib/validate/ai-settings.ts`, `src/lib/api/error.ts`, `src/ui/copy/api.ts`, `src/ui/ai-settings/*` (model picker, Test connection button, result line).
- None of these is a High path (no migration, no `.env.example`; timeouts are constants, not env).

## Risks
- **Size.** Adapters, the http helper, classifiers, the filter, the schema subset, 2 routes, UI wiring and tests come to about 600–800 product lines plus tests, which is above M. Fallback split: 119.2a = port, adapters and lib (with no routes); 119.2b = routes and the Settings UI.
- **Provider API drift.** Structured-output fields, beta headers and error shapes change. Everything provider-specific stays in `anthropic.ts`/`gemini.ts` plus their classifier tables, so a fix touches one file. Check the details against the docs at implementation time (see the caveat at the top).
- **Schema too complex.** A per-request enum schema from 119.3 (about 280 keys) may be rejected with a 400, which surfaces as `ai_unavailable`/`bad_request`. That is diagnosable from logs, but 119.3/119.4 need their string-plus-validator fallback.
- **Gemini thinking models.** `maxOutputTokens` may include thinking tokens, so output gets cut off and returns `ai_bad_output`. Set generous limits or `thinkingConfig` per call, and test this manually with a real key.
- **Fragile quota detection** on Anthropic's 400 "credit balance" depends on message text. If the match fails, the result is `ai_unavailable`, which is safe but less helpful.
- **Key-check oracle.** An Admin could use `/test` as a free key validator. Exposure is low (Admin only, BYOK). Optionally add a per-org in-memory throttle with the existing `rate_limited` code (429). This is not in scope unless Ming wants it.
- **Egress.** Production needs outbound HTTPS to both hosts, and there is no proxy support (F8). Add it to `work/ming-todo.md` with the manual test-connection check.
- **Hotspots.** `src/lib/api/error.ts`, `src/ui/copy/api.ts`, `src/ui/ai-settings/*` and `src/lib/ai-settings.ts` are also edited by 119.1 and 119.4. Rebase after 119.1 merges.

## Open questions
1. **Scope (F1):** option A (`LayoutAi` and prompt prose move to 119.4; 119.2 ships the generic port) or option B (119.2 declares the `LayoutAi` type only)? I recommend A. Either way, update the 119.2 and 119.4 scope lines and Handoff.
2. **Claude structured output:** forced tool call (recommended, GA on all models) or native structured outputs?
3. **Provider "model not found" (404) during test or generate:** reuse 422 `invalid_model` (recommended; no new code) or add `ai_model_unavailable`, which goes beyond the four codes the spec lists?
4. **Test connection:** a minimal generation of about 1 token (recommended; detects quota and model access, costs almost nothing) or a list call (free, but cannot report quota)?
5. **Test and listing with a typed-in key before saving:** allowed (recommended; the ticket says "with the entered key") or stored key only?
6. **`ai_quota` status:** 422 (recommended; matches the spec's "422/502" list) or 429?
7. Split 119.2 into a/b now, or only if the diff goes over about 800 product lines?

Key files read:
- `/home/user/wt-SIM-119.2/work/tickets/SIM-119.2/ticket.md`
- `/home/user/wt-SIM-119.2/work/tickets/SIM-119.4/ticket.md`
- `/home/user/wt-SIM-119.2/docs/spec-v1.md` (lines 147–149, 838–878, 2716–2730)
- `/home/user/wt-SIM-119.2/work/decisions.md` (lines 117–124, 197)
- `/home/user/wt-SIM-119.1/work/tickets/SIM-119.1/plan.md`
- `/home/user/wt-SIM-119.3/work/tickets/SIM-119.3/consult-software-architect.md`
- `/home/user/wt-SIM-119.2/src/server/drive/client.ts`
- `/home/user/wt-SIM-119.2/src/server/presence/provider/types.ts`
- `/home/user/wt-SIM-119.2/src/server/presence/provider/pull.ts`
- `/home/user/wt-SIM-119.2/src/server/music/library.ts` (line 62)
- `/home/user/wt-SIM-119.2/src/lib/api/error.ts`
- `/home/user/wt-SIM-119.2/scripts/check-headers.mjs` (lines 69–70)
