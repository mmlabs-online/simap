Status: READY

# Plan — SIM-119.2b: AI settings routes for model listing and test connection, plus the Settings → AI model picker

Gate: plan-approval (ticket Gate field, inherited from SIM-119.2). No file in this plan matches a High path, so the
predicted risk tier is **medium** (`.github/risk-tiers.yml` default; tests and `work/**` are low). Ming approves in the
batch round.

## Scope summary
Sources quoted:

- Spec LAY-08 (`docs/spec-v1.md` lines 846-849): "Settings → AI (Admin, clean UI kit, D52): provider (Claude / Gemini),
  model (listed from the provider with the org's key, filtered to models with JSON-schema output; fallback curated
  list), API key (write-only; shows `…last4`), "Test connection", remove key. The key is ... never returned and never
  logged (D111)."
- Spec LAY-08 (lines 877-878): "Provider errors map to 422/502 domain codes (`ai_key_invalid`, `ai_quota`,
  `ai_unavailable`, `ai_bad_output`), never 401/403 (R7). Keys never reach logs or the client".
- D111: "each org's Admin picks a provider ... and a model (listed from the provider with the org's key) ... never
  returns it (only `last4`), never logs it."
- D112 / D190: REST with `fetch`, hosts `api.anthropic.com`, `generativelanguage.googleapis.com` (already built in
  SIM-119.2; this ticket only calls the port).
- D114: "No usage quota for AI layout generation (Admin-only feature, org's own key)." (Keeps a limiter out of scope.)
- D191: "Splits accepted: SIM-119.2b, ..." and "theo mặc định" (the SIM-119.2 plan defaults stand).
- SIM-119.2 `plan.md` line 375 (`## Split proposal`, slice B), the full contract: "`POST /api/org/ai-settings/models`
  `{provider, api_key?}` → 200 `{provider, source, models, reason?}` (always 200, curated on failure); `POST
  /api/org/ai-settings/test` `{provider, model, api_key?}` → 200 `{ok:true}` or `aiFailureStatus(code)` with the `ai_*`
  code; both `withAuth(…, {tier:"admin"})`, `no-store`, POST so keys stay out of URLs; validators in
  `src/lib/validate/ai-settings.ts` reusing SIM-119.1's key/model rules, no extra keys; key source = typed key, else the
  stored key via `readAiCredential` only if its provider equals the request's (else 422 `invalid_api_key`;
  `not_configured`/`needs_reentry` → test 422 `invalid_api_key`, models → curated); Settings → AI model picker ("Load
  models" button / key blur, never per keystroke), "Test connection" button and result line, "showing defaults" note
  when `source` is curated; keep the typed key in form state after a list/test response until Save or Remove (explicit
  exception to SIM-119.1's clear rule); route tests: Manager/User 403 from `withAuth`, every `ai_*` → 422/502 never
  401/403, key in no body or log".
- SIM-119.2 ticket ACs that this slice finishes (ticket.md lines 39-41): "The model picker on Settings → AI lists the
  provider's eligible models, or the curated list when listing fails."; ""Test connection" reports success, invalid key,
  quota or unavailable in plain English."; "A provider 401/403 maps to 422 `ai_key_invalid`, never to a simap 401/403."

Note on the ticket's summary: the ticket says models returns `{models, source}`; the split proposal (the contract the
ticket points to) says `{provider, source, models, reason?}`. This plan uses the split proposal's shape, which is a
superset (no conflict).

Out of scope: provider port and adapters (SIM-119.2, merged); any rate limiter (follow-up F1); any change to Save/Remove
semantics beyond what is listed; auto-loading models on page open or provider change.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | `POST /api/org/ai-settings/models` and `/test` are Admin-only: Manager and User get 403 `forbidden` from `withAuth`, before any DB or provider call; D86 super-admin is allowed. | `models/route.test.ts` and `test/route.test.ts` › "user and manager -> 403 forbidden, no credential read, no provider created"; "D86 super-admin -> 200". |
| 2 | No handler returns 401 or 403 itself (R7); every `ai_*` failure maps to 422 or 502. | `test/route.test.ts` › "each AiFailureCode -> aiFailureStatus(code) with {error:{code}}; never 401/403" (table over `AI_FAILURE_CODES`). `models/route.test.ts` › "every provider failure -> 200 curated + reason". Code review: the only 401/403 come from `withAuth`. |
| 3 | Models: always 200 `{provider, source, models, reason?}` for valid input; provider list when it works, curated list (`source:"curated"`, `reason` an `ai_*` code) when listing fails, no key is usable, or the stored key is for another provider. | `models/route.test.ts` › "typed key, listing ok -> source provider"; "typed key, listing fails -> curated + reason"; "no typed key, stored ok same provider -> uses stored key"; "stored not_configured / needs_reentry / other provider -> curated, reason ai_key_invalid, no provider created". |
| 4 | Test: 200 `{ok:true}` on success; `aiFailureStatus(code)` + `{error:{code}}` on failure; 422 `invalid_api_key` when no key is typed and the stored key is missing, undecryptable or for another provider; 422 `invalid_model` before any DB or network call when the model fails `providerModelId`. | `test/route.test.ts` › "typed key ok -> 200 {ok:true}"; "stored key missing / needs_reentry / other provider -> 422 invalid_api_key, no provider created"; "model 'gemini-x' for anthropic -> 422 invalid_model, no credential read, no provider created". |
| 5 | Typed key wins; with a typed key the DB is never read (test-before-save works in a DB outage); without one, the stored key is used only when its provider equals the request's (never sends org A's key to another provider). | `src/server/ai/key-source.test.ts` › "typed key -> ok, getDb never called"; "stored provider differs -> invalid_api_key"; "stored ok same provider -> stored key". Route tests assert `createAiProvider` received the expected provider. |
| 6 | Validators: exactly `{provider, api_key?}` / `{provider, model, api_key?}`; unknown keys → 400 `invalid_request`; bad provider / model / key → 422 `invalid_provider` / `invalid_model` / `invalid_api_key`; `api_key: ""` or `null` is invalid (only an absent key means "use stored"). | `src/lib/validate/ai-settings.test.ts` › new `describe("validateAiModelsRequest")` and `describe("validateAiTestRequest")` cases; route tests › "malformed -> 400; bad fields -> 422; no provider created". |
| 7 | Both routes send `Cache-Control: no-store` on every response, including errors. | Route tests assert the header on 200, 400, 422, 502 and 503 responses (`apiError` already sets it, `src/server/http/respond.ts:6`). |
| 8 | R3: the key never appears in a URL, response body or log line (routes and UI client). | Route tests › "the key appears in no response body and no console call" (sentinel key, success and every failure path). `ai-settings-api.test.ts` › "listModels/testConnection: POST, key only in the JSON body, path has no key". |
| 9 | Settings → AI: "Load models" button (and blur of the key field after typing) fills the picker from the route; options show `label (id)` when they differ; a curated result shows "showing the built-in list" (with the reason when there is one) and is not an error; the picker is never empty. | `ai-settings-state.test.ts` › `applyModels` cases; `AiSettingsView.test.tsx` › "provider source: options with labels, no defaults note"; "curated with reason: note text with apiErrorMessage(reason)". |
| 10 | "Test connection" button with a result line: "Testing…" (`aria-busy`), success text (`role="status"`), failure text via `apiErrorMessage` (`role="alert"`), separate from the Save footer. | `AiSettingsView.test.tsx` › "test ok / error / testing render"; `ai-settings-state.test.ts` › `runTest` ok/err. |
| 11 | Test and Load are enabled only when a key is typed, or the saved key is usable for the selected provider (`configured && !needs_reentry && saved.provider === provider`); a hint shows otherwise. All controls are disabled while any job runs. | `ai-settings-state.test.ts` › "canTest / canLoadModels truth table"; `AiSettingsView.test.tsx` › "no usable key: Test and Load disabled, hint shown"; "busy: every control has `disabled`". |
| 12 | The typed key stays in form state after a list or test response (success or failure) and is cleared by Save (any outcome) and Remove; a provider change resets the model list to curated and clears the test result; typing a key or changing the model clears the test result. | `ai-settings-state.test.ts` › "runLoadModels and runTest keep apiKey"; "save/remove still clear the key" (existing test kept); "selectProvider resets models and test"; "onKey/onModel clear test result". |
| 13 | A late result for an old provider/key/model is dropped. | `ai-settings-state.test.ts` › "applyModels / applyTest ignore a result whose request no longer matches the form". |

Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. No SQL, no DB tests.

## Ming verification after merge
- On production Settings → AI, with a real key of **each** provider (Claude and Gemini): "Load models" shows the
  provider's list (no "built-in list" note), "Test connection" reports success, and a deliberately wrong key reports
  "The AI provider rejected this API key." This is also the real check of the **unverified Gemini facts** (model-list
  filter and test call; SIM-119.2 plan Approach step 5).
- Production egress to `https://api.anthropic.com` and `https://generativelanguage.googleapis.com`: if both providers
  report "did not answer" with valid keys, check egress first (Node's `fetch` ignores `HTTPS_PROXY`).
- These are the items the SIM-119.2 plan already queued for "after SIM-119.2b merges"; the orchestrator makes sure they
  are in `work/ming-todo.md`.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/validate/ai-settings.ts` | modify | Add `validateAiModelsRequest(body)` and `validateAiTestRequest(body)` next to `validateAiSettingPut` (lines 10-29), reusing `API_KEY_RE` (line 4), `AI_PROVIDERS`, `AI_MODEL_RE` and `providerModelId` (`src/lib/ai/models.ts:13`). | No |
| `src/lib/validate/ai-settings.test.ts` | modify | New cases for both validators. | No (low) |
| `src/lib/ai-settings.ts` | modify | Add `AiModelList` type and `readAiModelList(body): AiModelList \| undefined` (defensive parser for the client, next to `readAiSettingView`, lines 33-50). | No |
| `src/lib/ai-settings.test.ts` | modify | Parser cases. | No (low) |
| `src/server/ai/key-source.ts` | create | `resolveAiKey(...)`: typed key, else the stored key via `readAiCredential` only for the same provider. Shared by both routes. Starts with `import "server-only"`. | No (not `auth*`, not `src/server/http/**`) |
| `src/server/ai/key-source.test.ts` | create | Resolution table. | No (low) |
| `src/server/ai/models.ts` | modify | Export `curatedModels(provider, reason)` (extract lines 27-32) so the models route can answer "no usable key" without building a port; `listModelsWithFallback` calls it. | No |
| `src/server/ai/models.test.ts` | modify | One case for `curatedModels`. | No (low) |
| `src/app/api/org/ai-settings/models/route.ts` | create | `POST` handler. | No |
| `src/app/api/org/ai-settings/models/route.test.ts` | create | Route tests. | No (low) |
| `src/app/api/org/ai-settings/test/route.ts` | create | `POST` handler. | No |
| `src/app/api/org/ai-settings/test/route.test.ts` | create | Route tests. | No (low) |
| `src/ui/ai-settings/ai-settings-api.ts` | modify | Generalize `call` (lines 21-38) to `(path, init, parse)`; add `listModels` and `testConnection`. | No |
| `src/ui/ai-settings/ai-settings-api.test.ts` | modify | Body shape, path, error mapping for the two new calls. | No (low) |
| `src/ui/ai-settings/ai-settings-state.ts` | modify | `AiForm.models` and `AiForm.test` sub-states; `modelOptions` returns `AiModelOption[]`; `canTest`, `canLoadModels`, `isBusy`, `runLoadModels`, `runTest`, `applyModels`, `applyTest`; `selectProvider`/key/model change resets; update the `apiKey` comment (line 14). | No |
| `src/ui/ai-settings/ai-settings-state.test.ts` | modify | New state cases; adjust the existing `modelOptions` case to the option type. | No (low) |
| `src/ui/ai-settings/AiSettingsPage.tsx` | modify | Wire `onLoadModels`, `onKeyBlur`, `onTest`, `onModel`/`onKey` resets; staleness-safe apply (lines 72-102). | No |
| `src/ui/ai-settings/AiSettingsView.tsx` | modify | Load models button, labelled options, source note, Test connection button, test result line, key-field `onBlur`, unified busy (lines 75-200). | No |
| `src/ui/ai-settings/AiSettingsView.test.tsx` | modify | Render cases for the new states; add new props to `render` (lines 10-23). | No (low) |
| `src/ui/copy/ai-settings.ts` | modify | New copy keys (D36). | No |

Not touched: `src/ui/copy/api.ts` (every code used already has a message: lines 169-177), `src/lib/api/error.ts`
(no new code), `src/server/http/**`, `.env.example` (no new env).

Estimate: about 480 product lines and 550 test lines. That is a little above the split proposal's ~420 but still one
implement/review cycle (most of the product delta is UI state and view); no further split.

## Data model / migration
None.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/org/ai-settings/models` | JSON `{ provider: "anthropic"\|"gemini", api_key?: string }`, exactly these keys | 200 `{ provider, source: "provider"\|"curated", models: {id,label}[], reason?: "ai_key_invalid"\|"ai_quota"\|"ai_unavailable"\|"ai_bad_output" }`, `no-store` | 400 `invalid_request` (not JSON, not an object, unknown or missing keys); 422 `invalid_provider`, `invalid_api_key`; 503 `unavailable` (no pool, only when no key is typed); 401/403 only from `withAuth` | Admin (`withAuth(..., {tier:"admin"})`, D86 super-admin included) |
| POST | `/api/org/ai-settings/test` | JSON `{ provider, model: string, api_key?: string }`, exactly these keys | 200 `{ ok: true }`, `no-store` | 400 `invalid_request`; 422 `invalid_provider`, `invalid_model`, `invalid_api_key` (bad key, or no typed key and no usable stored key for this provider); 422 `ai_key_invalid`, `ai_quota`, `invalid_model` (provider said so); 502 `ai_unavailable`, `ai_bad_output`; 503 `unavailable` (no pool, only when no key is typed); 401/403 only from `withAuth` | Admin |

Rules shared by both:
- `export const dynamic = "force-dynamic"`; `readJson(req)` (16 KB default cap, `src/server/request/read-json.ts:6`)
  → 400 on failure; validate → map `field` exactly like the PUT handler (`route.ts` lines 26-31).
- Order: auth (wrapper) → body → validation → key resolution (DB only without a typed key) → provider call. No writes,
  no audit rows (read-only checks; nothing to audit, the spec audits "set/change/remove" only).
- Provider call: `createAiProvider({ provider, apiKey })` then `listModelsWithFallback(port, { signal: req.signal })` or
  `port.testConnection(model, { signal: req.signal })`; default adapter timeouts (15 s list, 20 s test).
- Test failure body is only `{error:{code}}`; `reason` from `AiResult` is not forwarded. Models `reason` is forwarded
  (an allowlisted `ai_*` code, already typed as such in `listModelsWithFallback`). Clients must tolerate new `reason`
  values (the parser accepts any string and the UI falls back to the generic message).

Server helper:

```ts
// src/server/ai/key-source.ts
export type AiKeySource =
  | { ok: true; credential: { provider: AiProvider; apiKey: string } } // apiKey non-enumerable, like AiCredential
  | { ok: false; code: "invalid_api_key" | "unavailable" };
export async function resolveAiKey(
  input: { provider: AiProvider; apiKey?: string },
  scope: OrgScope,
  deps: { getDb: () => Db | null; readCredential?: typeof readAiCredential },
): Promise<AiKeySource>;
// typed key → ok (getDb never called); no db → unavailable; not_configured / needs_reentry → invalid_api_key;
// stored provider !== input.provider → invalid_api_key; else ok with the stored key.
```

```ts
// src/server/ai/models.ts (extracted from lines 27-32)
export function curatedModels(provider: AiProvider, reason: FallbackReason): {
  provider: AiProvider; source: "curated"; models: AiModelOption[]; reason: FallbackReason };
```

Models route with `resolveAiKey` → `invalid_api_key`: 200 `curatedModels(provider, "ai_key_invalid")`, no provider call.
With `unavailable`: 503 `unavailable`.

## Tests to write
All route tests copy the harness of `src/app/api/org/ai-settings/route.test.ts` (lines 1-82: `fakeAuth`, console spies,
`vi.mock` of `@/server/db/pool`, `@/server/ai/settings`) and add `vi.mock("@/server/ai/provider")` returning a fake
port with `listModels` / `testConnection` spies. Sentinel key `sk-test-SENTINEL-0123456789abcdef`.

| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/ai-settings.test.ts` › `validateAiModelsRequest` "accepts {provider} and {provider, api_key}" | AC6 |
| › "non-object, array, extra key, missing provider -> body" | AC6 |
| › "bad provider -> provider; api_key '' / null / short / 513 chars / with space / non-ASCII -> api_key, never echoed" | AC6, R3 |
| › `validateAiTestRequest` "accepts with and without api_key" | AC6 |
| › "model failing AI_MODEL_RE or providerModelId (wrong family, `a/../../x`, uppercase) -> model" | AC4, AC6 |
| › "extra / missing keys -> body; bad provider -> provider; bad key -> api_key" | AC6 |
| `src/lib/ai-settings.test.ts` › `readAiModelList` "valid body -> value; reason optional" | AC9 |
| › "bad source, non-array models, item without id/label, id failing AI_MODEL_RE, empty models -> undefined" | AC9 (picker never empty) |
| › "more than 50 models -> first 50" | pagination bound (Domain focus) |
| `src/server/ai/key-source.test.ts` › "typed key -> ok with the typed key; getDb and readCredential never called" | AC5 |
| › "no typed key, no db -> unavailable" | API contract |
| › "not_configured -> invalid_api_key"; "needs_reentry -> invalid_api_key" | AC4, AC5 |
| › "stored provider differs from the request -> invalid_api_key" | AC5 (cross-provider leak) |
| › "stored ok same provider -> ok; credential.apiKey not enumerable (JSON.stringify has no key)" | AC5, R3 |
| `src/server/ai/models.test.ts` › "curatedModels(provider, reason) -> curated list for that provider with labels = ids" | AC3 |
| `src/app/api/org/ai-settings/models/route.test.ts` › "user and manager -> 403 forbidden, no credential read, no provider created" | AC1, R7 |
| › "D86 super-admin -> 200" | AC1 |
| › "typed key, listing ok -> 200 source provider, no-store; createAiProvider got {provider, typed key}; readAiCredential not called" | AC3, AC5, AC7 |
| › "typed key, each listing failure -> 200 curated + reason" | AC2, AC3 |
| › "no typed key, stored ok same provider -> stored key used" | AC3, AC5 |
| › "no typed key, stored not_configured / needs_reentry / other provider -> 200 curated, reason ai_key_invalid, no provider created" | AC3, AC5 |
| › "no typed key, no pool -> 503 unavailable; typed key, no pool -> 200" | API contract |
| › "malformed -> 400 invalid_request; bad fields -> 422 codes; no provider created" | AC6 |
| › "req.signal is passed to the port" | contract |
| › "the key appears in no response body and no console call" | AC8 |
| `src/app/api/org/ai-settings/test/route.test.ts` › "user and manager -> 403 forbidden, no credential read, no provider created" | AC1, R7 |
| › "D86 super-admin -> 200" | AC1 |
| › "typed key ok -> 200 {ok:true}, no-store; testConnection got the model and req.signal" | AC4, AC7 |
| › "each AiFailureCode -> aiFailureStatus(code), body exactly {error:{code}} (no reason), no-store; never 401/403" | AC2, AC4, AC7 |
| › "no typed key: stored missing / needs_reentry / other provider -> 422 invalid_api_key, no provider created" | AC4, AC5 |
| › "no typed key, stored ok -> stored key used" | AC5 |
| › "model valid by format but wrong family -> 422 invalid_model before any credential read or provider call" | AC4 |
| › "malformed -> 400; bad fields -> 422; no pool without typed key -> 503" | AC6, contract |
| › "the key appears in no response body and no console call" | AC8 |
| `src/ui/ai-settings/ai-settings-api.test.ts` › "listModels: POST /api/org/ai-settings/models, body {provider} or {provider, api_key}, URL has no key" | AC8 |
| › "testConnection: POST /api/org/ai-settings/test, body {provider, model, api_key?}; 200 -> ok" | AC8, AC10 |
| › "listModels bad body -> internal; error body -> code; ApiAccessError mapped; never throws" | AC9 |
| `src/ui/ai-settings/ai-settings-state.test.ts` › "initialForm: models curated for the provider, source curated, test idle" | AC9 |
| › "modelOptions: options plus the stored model (label = id) when missing; never empty" | AC9 |
| › "canTest / canLoadModels truth table (typed key; saved usable same provider; needs_reentry; other provider; no model; busy)" | AC11 |
| › "runLoadModels and runTest keep apiKey on ok and on error" | AC12 |
| › "applyModels: provider source replaces options; current model kept if listed or equal to the saved model, else first option" | AC9 |
| › "applyModels: curated + reason stores reason; error result keeps the current options and stores the code" | AC9 |
| › "applyTest: ok / error code" | AC10 |
| › "applyModels / applyTest ignore a result whose provider, key or model no longer match" | AC13 |
| › "selectProvider resets models to curated and the test result; key and model changes clear the test result" | AC12 |
| › "the key is cleared after save success and failure, and after remove" (existing test kept) | AC12 |
| `src/ui/ai-settings/AiSettingsView.test.tsx` › "provider source: labelled options `label (id)`, no defaults note" | AC9 |
| › "curated without reason: 'built-in list' note; with reason: note includes apiErrorMessage(reason)" | AC9 |
| › "test ok: role=status text; test error: role=alert with apiErrorMessage(code); testing: aria-busy and 'Testing…'" | AC10 |
| › "no usable key: Test and Load disabled, hint shown" | AC11 |
| › "busy (loading models / testing / saving): provider, model, key, Load, Test, Save, Remove all disabled" | AC11 |

## Approach
1. **Validators (lib).** In `src/lib/validate/ai-settings.ts` add `validateAiModelsRequest` and `validateAiTestRequest`
   returning `Validated<{ provider; apiKey?: string }>` / `Validated<{ provider; model; apiKey?: string }>`. Keys: the
   object must contain `provider` (and `model` for test), may contain `api_key`, nothing else → else `field:"body"`.
   `api_key` present but not a string matching `API_KEY_RE` (including `""` and `null`) → `field:"api_key"`. Model: must
   pass `AI_MODEL_RE` and `providerModelId(provider, model) !== null`, else `field:"model"`. Order: body shape →
   provider → model → api_key (same as PUT). Never echo the key.
2. **Client parser (lib).** `readAiModelList` in `src/lib/ai-settings.ts`: provider via `isProvider`, `source` in
   `{"provider","curated"}`, `models` a non-empty array of `{id: string matching AI_MODEL_RE, label: string 1..100}`
   (first 50), `reason` absent or a string (unknown values are kept; the view uses `apiErrorMessage`, which already
   falls back for unknown codes). Returns `undefined` on any mismatch.
3. **Server helper.** `src/server/ai/key-source.ts` as in the API contract. With a typed key, return a credential object
   whose `apiKey` is non-enumerable (same pattern as `settings.ts:60-65`). Never call the DB in that branch. Extract
   `curatedModels` in `src/server/ai/models.ts`.
4. **Routes.** Copy the pattern of `src/app/api/org/ai-settings/route.ts` (lines 1-39). Models: validate → `resolveAiKey`
   → on `invalid_api_key` return `curatedModels(provider, "ai_key_invalid")`; on `unavailable` 503; else
   `listModelsWithFallback(createAiProvider(cred), { signal: req.signal })`; `Response.json(result, { headers: NO_STORE })`.
   Test: validate (model checked here, before any DB/network) → `resolveAiKey` → `invalid_api_key` 422 / `unavailable`
   503 → `port.testConnection(model, { signal: req.signal })` → `{ok:true}` or `apiError(aiFailureStatus(r.code), r.code)`.
   Do not log anything in the routes (the adapters already log allowlisted fields only).
   R1: routes import `@/server/**` and `@/lib/**` only. R7: no 401/403 in handlers. R3: key only in the body, no logs.
5. **UI client.** In `ai-settings-api.ts`, `call<T>(path, init, parse: (b: unknown) => T | undefined)`; keep `get`,
   `put`, `remove` behaviour. Add `listModels({provider, apiKey?})` (body omits `api_key` when no key) and
   `testConnection({provider, model, apiKey?})` with parse `b => b?.ok === true ? null : undefined`.
6. **UI state.** In `ai-settings-state.ts`:
   - `AiForm.models: { provider; options: AiModelOption[]; source: "provider" | "curated"; reason: string | null; status: "idle" | "loading"; errorCode: string | null; dirty: boolean }`
     (`dirty` = key typed since the last load; drives the blur trigger without storing the key twice).
   - `AiForm.test: { status: "idle" | "testing" | "ok" | "error"; code: string | null }`.
   - `isBusy(f)` = saving, removing, models loading or testing. `canSave` also requires `!isBusy(f)`.
   - `keyUsable(f)` = `f.apiKey !== ""` or (`saved.configured && !saved.needs_reentry && saved.provider === f.provider`);
     `canLoadModels = !isBusy && keyUsable`; `canTest = canLoadModels && f.model !== ""`.
   - `runLoadModels(f, list)` / `runTest(f, test)` return results tagged with the request `{provider, apiKey, model}`;
     `applyModels(current, req, r)` / `applyTest(current, req, r)` drop the result when `current` no longer matches
     `req` (AC13) and never touch `apiKey`.
   - After a `provider` source load, keep `f.model` if listed or equal to `saved.model` (same provider), else choose the
     first option. A failed call (non-200) keeps the current options and sets `models.errorCode`.
   - `selectProvider` also resets `models` to curated for the new provider and `test` to idle. New `setKey(f, k)` /
     `setModel(f, m)` helpers clear `test` (and `setKey` sets `models.dirty`).
   - Comment on `apiKey`: "Only ever in component state; kept after model-list and test responses, cleared by Save
     (any outcome) and Remove." `runSave`/`runRemove` unchanged except they come back with fresh `models`/`test` via
     `initialForm`.
7. **Container.** `AiSettingsPage.tsx`: reuse the `busy` ref gate. Load/Test set the starting sub-status, await the
   call, then `setForm(f => applyX(f, req, r))` when mounted (functional update, so the staleness guard sees the latest
   form). `onKeyBlur` runs Load only when `models.dirty && apiKey !== "" && !isBusy`. Models never load per keystroke,
   on page open or on provider change.
8. **View.** `AiSettingsView.tsx`: new props `onLoadModels`, `onTest`, `onKeyBlur` (pass `noop` in the forbidden/loading
   `idle` set). Next to the model select, a tonal "Load models" button (`aria-busy` while loading). Options render
   `label === id ? id : \`${label} (${id})\``. Under the select, a source note: provider → "Loaded from the provider.";
   curated without reason → "Showing the built-in list."; curated with reason → "Could not load the provider's list:
   <apiErrorMessage(reason)> Showing the built-in list."; call error → the same note with `apiErrorMessage(errorCode)`.
   After the key field, a row with a "Test connection" button (`aria-busy`, label "Testing…") and a result line: an
   always-mounted `<p role="status" aria-live="polite">` for testing/ok text and a `<p role="alert">` only on error.
   When `!keyUsable`, a hint "Enter an API key to load models or test the connection." Every control uses the real
   `disabled` attribute with `isBusy(form)`. Text, not colour alone, carries ok/fail.
9. **Copy.** `src/ui/copy/ai-settings.ts`: `loadModels: "Load models"`, `loadingModels: "Loading models…"`,
   `modelsProvider`, `modelsCurated`, `modelsFallback: (msg) => ...`, `test: "Test connection"`, `testing: "Testing…"`,
   `testOk: "Connection works."`, `testNoKey`. No change to `copy/api.ts`.
10. Run the checks; `pnpm check:layers` covers R1.

## Specialist input used
api-platform-engineer (`consult-api-platform-engineer.md`):
- Adopted: Rec 1 (paths, POST, `force-dynamic`, Admin wrapper); Rec 2 (validators, field mapping, `""`/`null` invalid,
  model check with `providerModelId` before DB/network); Rec 3 (typed key first, no DB with typed key, provider-equality
  check, `invalid_api_key` for missing/undecryptable stored key); Rec 4 (always 200, forward `reason`, no provider call
  without a key); Rec 5 (no `reason` in test failures, `req.signal`, default timeouts); Rec 6 and 7 (R7/R3 route tests);
  Rec 8 (no limiter, follow-up keyed on org with 429 + `Retry-After`); Rec 9 (`source` values, tolerate new `reason`).
- Corrected: "apiError does not add no-store". It does (`src/server/http/respond.ts:6`); the tests still assert the
  header on every response.
- Open questions 1-5 taken with their defaults (see Assumptions A1-A4, Follow-up F1).

frontend-developer (`consult-frontend-developer.md`):
- Adopted: Rec 1 (generalized `call`, two new methods, defensive lib parser); Rec 2 (independent `models`/`test`
  sub-states, `canTest`, resets, key kept on list/test); Rec 3 (shared busy gate, stale-result guard, extended to key
  and model as well as provider); Rec 4 (Load button, Test button with `aria-busy`, separate result line with
  status/alert roles, curated note not an error, non-empty select, real `disabled`); Rec 5 (copy keys); Rec 6 (light
  state/view/API tests, no container test).
- Rejected: `source: "live"`. The server returns `"provider"` (`src/server/ai/models.ts:14`); the client uses the same
  value. Rejected: new `ai_*` copy in `copy/api.ts`; every code already has a message (lines 169-178).
- Changed: Rec 4 "label Refresh when no key". With no usable key the route can only return the curated list, so Load is
  disabled with a hint instead (simpler, no pointless call).
- Changed: OQ3 "load only on button press". The split proposal accepted by Ming (D191) says "Load models button / key
  blur, never per keystroke", so blur after typing a key also loads (once per typed key, via `models.dirty`).
- Open questions 1, 2, 4, 5, 6 taken with their defaults.

## Assumptions
- A1 `ai_not_configured` is **not** used by these routes. The split proposal fixes test → 422 `invalid_api_key` and
  models → curated for a missing stored key, and the existing copy ("AI layout is off...", `copy/api.ts:178`) is about
  layout generation (409, SIM-119.4). The ticket lists it only as "possible". The UI also disables Test/Load in that
  case, so the code is reachable only in a race.
- A2 Test accepts any model id that passes `providerModelId`, not only listed/curated ids; the provider decides.
- A3 The body cap is `readJson`'s default (16 KB); the payload is under 1 KB.
- A4 No pool and no typed key → 503 `unavailable` (same as the existing AI settings route), not curated. The ticket's
  "falls back to the curated list on any failure" still holds for the user: the page keeps showing its current
  (curated) options and shows the note with the error message. Provider failures always give 200 curated.
- A5 Save still requires a typed key (write-only key; `canSave` unchanged apart from the busy check) and still clears
  the key on any outcome; that is the "until Save" in the ticket.
- A6 No audit rows for model listing or test connection: they change nothing, and LAY-08 audits "set/change/remove".
- A7 Hotspots: none of the files listed is edited by another open ticket. SIM-119.5 (PLANNING) and SIM-119.4b/4c
  (BACKLOG) work in `src/server/layout-ai/**`, `src/app/api/rooms/**` and the editor UI; if SIM-119.4b/4c also touch
  `src/server/ai/models.ts`, expect a small rebase around `curatedModels`.
- A8 Board state: the worktree's `work/backlog.md` still shows SIM-119.2b as BACKLOG; the board changes only on `main`
  (orchestrator's job).

## Blocking questions
None.

Open questions (non-blocking, each with the default this plan uses):
1. Use `ai_not_configured` anywhere in these routes? Default: no (A1).
2. Forward `reason` in the models body? Default: yes, allowlisted `ai_*` codes only.
3. Load models on key blur as well as the button? Default: yes, once per typed key (split proposal, D191).
4. When the provider list does not contain the current model, switch to the first listed model? Default: yes, unless
   it is the saved model (kept so the stored setting stays visible).
5. No pool without a typed key: 503 or curated? Default: 503 `unavailable` (A4).

## Follow-ups (not in scope)
- F1 Per-org rate limiter for `/models` and `/test` (and later AI routes): key on `ctx.scope.orgId`, not IP; answer 429
  with `Retry-After`; check the error catalog for an existing code before adding one (consult Rec 8; SIM-119.2 plan A6;
  D114 says no generation quota, so this needs Ming's decision).
- F2 If Ming's manual check shows the Gemini filter returns an empty or odd list, a BUG ticket against
  `src/lib/ai/models.ts` (SIM-119.2 code), not this ticket.

## Split proposal
None. This ticket is slice B of the SIM-119.2 split (accepted, D191); about 480 product lines, one cycle.
