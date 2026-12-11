# Consult — api-platform-engineer — SIM-119.2

## SIM-119.2 consult: API contract for model listing and test connection

Sources read: the ticket, SIM-119.1 plan.md (READY), D110–D117 and D190, spec LAY-08. I also checked repo precedents: `rate_limited` already exists in `src/lib/api/error.ts:83`, and `src/server/drive/client.ts` has a fetch-with-timeout precedent (10 s meta). The provider endpoint details below come from my own knowledge and are NOT verified.

### Findings
1. SIM-119.1 gives one Admin-only route, `/api/org/ai-settings` (GET/PUT/DELETE). Its PUT requires `{provider, model, api_key}`, with no model-only update.
2. That PUT shape creates a chicken-and-egg problem. The Admin must pick a model, but the list needs a key. Two flows are possible:
   - **(A) Stored key:** save first, then list. The model must be chosen before the first save, so the Admin would pick a curated model, save, list, then re-enter the key to change the model. That is poor.
   - **(B) Key in the request:** list and test accept the key typed in the form before saving. This is what the ticket says: "Test connection ... with the entered key", and the picker lists models "with the org's key". It matches the 119.1 PUT, which always re-sends the key.
3. `readAiCredential` returns `{provider, model, apiKey}` or `not_configured` / `needs_reentry`. It can supply a fallback key for list/test when the form key is empty (a model change on a saved key), without the key ever going to the browser.
4. Rate limiting: there is no generic limiter in the repo (`rate_limited` is only used for Identity passthrough in `members/sync`). D114 says there is no quota for generation. A small guard on these probe routes is still sensible, because each call spends the org's money or quota and can probe keys.
5. R7: `withAuth` is the only source of 401/403. Provider 401/403 must never reach `apiError(401|403)`. `apiFetch` re-sends once on 401/403, which would repeat the provider call.

### Recommendations

**Routes (both `withAuth(..., {tier:"admin"})`, `no-store`, `force-dynamic`, under `src/app/api/org/ai-settings/`). Use POST for both because they send a key and are not cacheable or idempotent.**

| Route | Request | 200 response |
|---|---|---|
| `POST /api/org/ai-settings/models` | `{ provider, api_key? }` | `{ provider, source: "provider" \| "curated", models: [{id, label}], reason?: "ai_key_invalid" \| "ai_quota" \| "ai_unavailable" }` |
| `POST /api/org/ai-settings/test` | `{ provider, model, api_key? }` | `{ ok: true, provider, model }` |

- `api_key` is optional. If present, validate it with the 119.1 validator (20–512 printable ASCII, error `invalid_api_key` 422). If absent, call `readAiCredential`.
  - On `not_configured` or `needs_reentry`, return 409 `ai_not_configured`. 409 is a domain refusal, never 401/403.
  - The stored key is used only if the stored provider equals the request provider. Otherwise return 422 `invalid_api_key` ("enter the key"). This stops a Claude key from being sent to Gemini.
- Validate the body with `readJson`, then a validator in `src/lib/validate/ai-settings.ts` that rejects extra keys. The model must match `AI_MODEL_RE`. Order is validate, then resolve the key, then the provider call. Nothing is written, so nothing can be refused after a side effect.
- Model listing should degrade, not fail. Per the ticket ("curated fallback list when listing fails"), on any provider error the route returns 200 with `source:"curated"`, the `CURATED_MODELS[provider]` list and `reason`. Using 200 lets the picker always render, and `reason` lets the UI show "could not list models: <plain English>".
  - Exception: a bad key should be shown clearly. Return `reason:"ai_key_invalid"` with the curated list. Do not hide it.
  - Never merge the curated list into a successful provider list. Offer the stored model as an extra option, as 119.1 already does.
- Test connection returns 200 `{ok:true}` on success. On failure it returns a domain error with the standard error body (below), because the test has no useful fallback.
- Test connection uses the chosen model, and sends one minimal structured-output request with a tiny `max_tokens`. That proves the key, the model and JSON-schema support together, and it is the only way to reveal a model or schema mismatch.
  - For Anthropic, a free `count_tokens` call is an alternative for key validity only, but it does not prove structured output. Prefer one real minimal call, with the cost documented.

**Error mapping, shared by both adapters (one function `mapProviderError(status, body) -> code`). Never forward the provider's raw message or body, because it can echo key fragments.**

| Provider outcome | simap status + code |
|---|---|
| 401, 403 (Gemini often returns 400 `API_KEY_INVALID` or 403 `PERMISSION_DENIED`) | 422 `ai_key_invalid` |
| 402, billing/credit exhausted (Anthropic `invalid_request_error` with a credit message, 400) | 422 `ai_quota`. Verify the exact shape. |
| 429, or Gemini `RESOURCE_EXHAUSTED` | 429 `ai_quota`? Prefer **502 `ai_quota`**, so the client's own rate-limit handling is not confused with ours. Include `retry_after` seconds in `details`, parsed from `Retry-After` and clamped. |
| 5xx, 529 (Anthropic `overloaded_error`), network error, timeout | 502 `ai_unavailable` (timeout may use 504 but 502 is simpler; keep one code) |
| 404 for model, or 400 for an unsupported model or schema | 422 `invalid_model` (reuse the 119.1 code) |
| 200 with unparsable or schema-failing content | 502 `ai_bad_output` (the ticket says 422/502; use 502 because it is the provider's fault) |

- Add the codes `ai_key_invalid`, `ai_quota`, `ai_unavailable`, `ai_bad_output`, `ai_not_configured` to `API_ERROR_CODES` and `src/ui/copy/api.ts`. Hotspot with 119.1 and 119.4; expect a rebase.
- Suggested messages:
  - `ai_key_invalid`: "The provider rejected this API key."
  - `ai_quota`: "The provider says this key is out of quota or rate limited. Try again later."
  - `ai_unavailable`: "The AI provider did not answer. Try again."
- Adapters return a discriminated result and never throw into the route: `{ok:true, value: unknown} | {ok:false, code}`. The route maps the result to a status. `ai_bad_output` stays inside the adapters and the validator.
- Do not auto-retry in the adapters. A provider 429 or 5xx on the test route is reported at once. A user-facing retry is cheap. Retrying generation (119.4) is a separate decision.

**Timeouts:** use `AbortSignal.timeout` on every call, covering headers and body (the Drive client precedent). Suggested: list 10 s, test 20 s, and generation values left to 119.4. Cap response bytes read (for example 1 MB for lists). `redirect: "error"`. Fix the hosts as constants (`https://api.anthropic.com`, `https://generativelanguage.googleapis.com`). Never build the URL from user input. Check `model` against `AI_MODEL_RE` before it goes into a Gemini path, which has no `/` problem only because the regex allows `/`. In the Gemini URL path use the model id with `encodeURIComponent` and reject a `/` in the id.

**Never echo or log the key:**
- Send the key only in headers: Anthropic `x-api-key`, and Gemini `x-goog-api-key`. Do NOT use Gemini's `?key=` query form, because URLs end up in logs and error strings.
- Keep a small fetch wrapper that never puts the Request, URL or headers into an error message. A caught error is logged as `{event:"ai_call", provider, op, code, status}` only.
- Reuse the 119.1 test pattern: the key string appears in no response body (200, 4xx, 5xx) and no `console.*` call. Also test a fake provider that echoes the key in its error body, and assert the key is absent from the simap response.
- The request key is held in a local variable only. It is not stored on a module singleton and not cached.

**Rate limiting (my recommendation, small and R6-safe):**
- Keep an in-memory sliding window per `(org_id, route)`, for example 10 requests per minute across list and test, with a 429 `rate_limited` plus `Retry-After`. The in-memory counter is per instance, so it is best effort. That is acceptable for an Admin-only probe.
- 429 `rate_limited` already exists in `error.ts`. It is not an auth code, so R7 is satisfied. Reject before any provider call.
- If you want no new infrastructure, skip the limiter and document it as a risk. An Admin cannot reach another org's data, so the only exposure is the org's own quota. I would still add it, because UI loops (the picker refetching on every keystroke) are the likely cause.
- UI: list on provider change and on an explicit "Load models" button or after the key field blurs, never per keystroke. Debounce. Disable Test while a request is in flight.

**Fit with the 119.1 PUT:**
- The PUT is unchanged. It does not require that the model came from the list, because 119.1 validates only the model format (`AI_MODEL_RE`) and not membership. Keep that: the picker is guidance, not a gate.
- Form flow: choose provider, type key, "Load models" (POST models with the typed key), pick a model, "Test connection" (POST test with typed key and model), Save (PUT). The key is held in component state, cleared after every response (119.1 rule). That means after Test the key field is cleared and Save needs it again. Resolve this: either the UI keeps the key until Save or Remove succeeds, or Test leaves the key in state. The 119.1 plan says "cleared after every response", so SIM-119.2 must carve out an exception for list/test success and say so in the plan, or the user types the key twice.
- Optionally, PUT could run a test automatically, but do not. It would make saving depend on provider availability.
- Order of work: 119.2 owns `CURATED_MODELS` from then on and may change the list. The adapters use `readAiCredential`, never read the table.

**External provider endpoints (from knowledge, NEED VERIFICATION against current docs before coding; today is 2026-12-11 and these may have changed):**

Anthropic (`https://api.anthropic.com`):
- Headers: `x-api-key: <key>`, `anthropic-version: 2023-06-01`, `content-type: application/json`.
- List models: `GET /v1/models?limit=1000` (paginated with `after_id`, `has_more`). Items: `{id, display_name, created_at, type:"model"}`. Capability fields may exist now (verify whether a capabilities object reports structured-output support). If the list gives no capability data, filter by an allowlist of ID prefixes (`claude-`) combined with a curated minimum set.
- Messages: `POST /v1/messages` with `{model, max_tokens, messages:[{role:"user", content:"..."}]}`. Response `content:[{type:"text", text}]`, `stop_reason`, `usage`.
- Structured output: historically via a forced tool call (`tools:[{name, description, input_schema}]`, `tool_choice:{type:"tool", name}`), reading `content[].type=="tool_use"` and `.input`. A native JSON-schema `output_format` (beta header) may exist for newer models. VERIFY which is GA. The forced tool is the safer baseline.
- Errors: `{type:"error", error:{type, message}}`. Types include `authentication_error` (401), `permission_error` (403), `not_found_error` (404), `rate_limit_error` (429), `api_error` (500), `overloaded_error` (529), and `invalid_request_error` (400, also used for credit balance). `retry-after` header on 429.

Gemini (`https://generativelanguage.googleapis.com`):
- Header: `x-goog-api-key: <key>`.
- List models: `GET /v1beta/models?pageSize=1000` (paginated with `nextPageToken`). Items: `{name:"models/gemini-2.5-flash", displayName, supportedGenerationMethods:[...], inputTokenLimit, ...}`. Filter by `supportedGenerationMethods` containing `generateContent`, strip the `models/` prefix for the stored id, and drop embedding, image-generation, TTS and similar variants by name or capability. JSON-schema support has no flag here, so filter with a name allowlist (`gemini-` and version >= 2.x) plus the curated set. VERIFY.
- Generate: `POST /v1beta/models/{model}:generateContent` with `{contents:[{role:"user", parts:[{text}]}], generationConfig:{responseMimeType:"application/json", responseSchema:{...}, maxOutputTokens}}`. Response `candidates[0].content.parts[0].text` (a JSON string to parse), plus `finishReason` and `promptFeedback.blockReason`. Newer `responseJsonSchema` also exists, and `responseSchema` supports only an OpenAPI subset (no `$ref` or `additionalProperties`; unions via `anyOf` differ). The shared JSON schema may need a per-provider downgrade. VERIFY.
- Errors: `{error:{code, message, status}}`. Statuses include `INVALID_ARGUMENT` (400, also bad key as `API_KEY_INVALID`), `PERMISSION_DENIED` (403), `NOT_FOUND` (404), `RESOURCE_EXHAUSTED` (429), `INTERNAL` (500), `UNAVAILABLE` (503), `DEADLINE_EXCEEDED` (504). A safety block comes back as a 200 with empty candidates, so map it to `ai_bad_output`.

### Risks
- A cloud Gemini bad key arrives as 400, not 401. A mapper keyed only on 401/403 will report `ai_unavailable` or `invalid_model`. Parse the provider error code/status (`API_KEY_INVALID`).
- Provider error bodies can echo the key. Never pass them through.
- The 119.1 clear-key-after-every-response rule conflicts with list-then-test-then-save (see above).
- A list/test fallback that returns 200 hides outages. Make the `reason` visible in the UI.
- `apiFetch` re-sends 401/403 once. A provider 401 mapped to a simap 401 would double the paid call. The mapping above avoids it, and a unit test should assert no simap 401/403 is ever emitted from the AI routes except by `withAuth`.
- An in-memory limiter resets on restart and does not span instances (best effort).
- The pending-save SIM-119.1 plan is not merged. The names `readAiCredential`, `CURATED_MODELS`, `AI_MODEL_RE` and the error codes could shift. Rebase hotspots: `src/lib/api/error.ts`, `src/ui/copy/api.ts`, `src/lib/ai-settings.ts`, `src/ui/ai-settings/*`.
- Provider model lists change often. The filter should be tolerant, with a unit test over a recorded fixture of each list shape (marked as unverified).
- Cost: Test connection spends a few tokens on the org's key. Tell the Admin.

### Open questions
1. List/test key source: the typed key (B, recommended) with a stored-key fallback, or stored key only (A)? Is the fallback allowed to differ from the request provider? (I say no.)
2. Does the picker need a stored-key "Test" with no typing, for a configured org? (I say yes, via the same route with `api_key` omitted.)
3. Should the UI keep the typed key after a successful list or test (until Save)? This changes the 119.1 "cleared after every response" rule, so the plan must say so.
4. Is 502 or 429 right for provider rate limits (`ai_quota`)? I recommend 502, with `details.retry_after`.
5. Is a per-org limiter wanted (10/min suggested), or accepted as a risk because D114 says "no usage quota"?
6. Should the ticket's "422/502" for `ai_bad_output` be fixed to 502 for provider-side failures and 422 only for refusals such as `ai_prompt_invalid`?
7. Anthropic structured output: forced tool use or native `output_format`? Same for Gemini `responseSchema` vs `responseJsonSchema`. Needs a doc check (or a manual call with a real key, M-127 is answered) before the plan is final.
8. Which model-listing capability data can the filter trust ("filtered to models with JSON-schema output")? If neither list gives it, is an ID allowlist merged with the curated list acceptable?

Files: /home/user/wt-SIM-119.2/work/tickets/SIM-119.2/ticket.md, /home/user/wt-SIM-119.1/work/tickets/SIM-119.1/plan.md, /home/user/wt-SIM-119.2/src/lib/api/error.ts, /home/user/wt-SIM-119.2/src/server/drive/client.ts (timeout precedent), /home/user/wt-SIM-119.2/docs/spec-v1.md (LAY-08, lines 838–870).
