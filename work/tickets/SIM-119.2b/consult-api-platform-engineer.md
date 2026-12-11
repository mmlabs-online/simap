# Consult: api-platform-engineer (SIM-119.2b)

Consult report: SIM-119.2b API contract (models + test routes). Read-only. I read the ticket, the SIM-119.2 plan "Split proposal" (plan.md line 375), `src/app/api/org/ai-settings/route.ts`, `src/server/ai/{models,provider,types,request,settings}.ts`, `src/lib/ai/failure.ts` and `src/lib/api/error.ts`.

## Findings
- **The SIM-119.2 split proposal is the fuller contract, and the ticket's Scope is a summary of it.** The ticket says models returns `{models, source}`. The plan says `{provider, source, models, reason?}`. `listModelsWithFallback` already returns exactly that shape, so the route can return its result as-is.
- **No new error codes are needed except possibly `ai_not_configured`.** `ApiErrorCode` in `src/lib/api/error.ts` (lines 157-168) already has `invalid_provider`, `invalid_model`, `invalid_api_key`, `ai_key_invalid`, `ai_quota`, `ai_unavailable`, `ai_bad_output` and `ai_not_configured`. The last one is already in the catalog.
- **Status mapping is already built.** `aiFailureStatus(code)` in `src/lib/ai/failure.ts` returns 502 for `ai_unavailable` and `ai_bad_output`, and 422 for the rest. `AiFailureCode` also contains `invalid_model`, which maps to 422.
- **`apiError` takes only a status and a code.** The body is `{error:{code}}`, so no provider text can reach the client.
- **Existing route pattern.** `/api/org/ai-settings` uses `withAuth(..., {tier:"admin"})`, a `NO_STORE` header, `readJson` → 400 `invalid_request`, a validator that returns `v.field`, and 503 `unavailable` when there is no pool. The new routes should copy this.
- **Provider calls are already safe.**
  - Adapters never return provider text. They return an allowlisted `code` and `reason`.
  - Logs go through `failure()` and contain only provider, op, code, status and reason.
  - Timeouts, `redirect:"error"`, body caps and no retries are already in `request.ts`.
- **`readAiCredential` returns `not_configured`, `needs_reentry` or `ok`.** It can return a different provider than the request's. It does not throw on keyring or crypto problems, but DB errors propagate.

## Recommendations
1. **Paths and methods.** Use `POST /api/org/ai-settings/models` and `POST /api/org/ai-settings/test`, in `src/app/api/org/ai-settings/models/route.ts` and `test/route.ts`. Use POST so keys stay out of URLs and logs. Each route needs `export const dynamic = "force-dynamic"`, `withAuth(..., {tier:"admin"})` and `no-store` on every response, including errors. `apiError` does not add `no-store` as far as I saw, so check it, or set the header on error responses too.
2. **Request validation in `src/lib/validate/ai-settings.ts`.**
   - `validateAiModelsRequest` takes `{provider, api_key?}`.
   - `validateAiTestRequest` takes `{provider, model, api_key?}`.
   - Reuse SIM-119.1's provider, model and key rules. Reject unknown keys, as the PUT validator does.
   - Mapping: provider → 422 `invalid_provider`, model → 422 `invalid_model`, api_key → 422 `invalid_api_key`, other → 400 `invalid_request`.
   - Treat `api_key: ""` or `null` as invalid. Only an absent key means "use the stored key".
   - Do the model check once, with `providerModelId`, so the test route returns 422 `invalid_model` before any DB or network call.
3. **Key resolution (a shared server helper).**
   - Use the typed key when present.
   - Otherwise call `readAiCredential`.
   - If the stored provider differs from the request's, return 422 `invalid_api_key`. Never send org A's stored key to another provider.
   - If the status is `not_configured` or `needs_reentry`, the test route returns 422 `invalid_api_key`, per the split proposal.
   - `ai_not_configured` fits the stored-key-absent case better semantically. Use it only if copy exists for it and the UI distinguishes it. Otherwise use `invalid_api_key`.
   - Do not call the DB when a typed key is given, so a DB outage does not break "test before save".
4. **Models response.** Always return 200. Return `{provider, source, models, reason?}` from `listModelsWithFallback`. `reason` is an allowlisted `ai_*` code, which is safe. A missing or unusable stored key gives curated models with `reason:"ai_key_invalid"`. Do not make a provider call without a key.
5. **Test response.**
   - Success is 200 `{ok:true}`.
   - Failure is `apiError(aiFailureStatus(code), code)`.
   - Do not forward `reason` in the body.
   - Pass `req.signal` as the abort signal and use the default adapter timeouts.
6. **R7.** Every domain refusal in these routes is 400, 422, 502 or 503. Never return 401 or 403 from a handler. Route tests should assert that Manager and User get 403 from `withAuth` and that no `ai_*` code maps to 401 or 403. Auth runs before any provider call or side effect.
7. **R3.**
   - The key goes in the body only. Never log the body, and never include it in an error.
   - Build the provider with `createAiProvider({provider, apiKey})` and drop the key afterwards.
   - Route tests should spy on `console.error` and assert that the key string appears in no response body and no log line.
8. **Abuse and rate limiting.** Both routes make outbound calls on behalf of an authenticated Admin. This is bounded by Admin-only access, the provider timeout and body caps, and no retries.
   - Do not build a limiter here. Record the per-org limiter as a follow-up.
   - A cheap guard now is a request body cap through `readJson`.
   - The follow-up should key on org (`ctx.scope.orgId`), not IP, and answer 429 with `Retry-After`. 429 is a new status in this API, so check the error catalog for an existing code before adding one.
9. **Contract hygiene.**
   - `source` is `"provider"` or `"curated"`.
   - Document that clients must tolerate new `reason` values.
   - Add `ai_not_configured` copy to `src/ui/copy/api.ts` only if it is used.
   - The UI should treat curated as "showing defaults" and call Load models only on a button press or key blur.

## Risks
- **Cross-provider key send** if the provider-equality check is skipped. This would send a stored Anthropic key to Gemini, which is a key leak to a third party.
- **Typed key lingering in form state.** The ticket deliberately makes this an exception to the SIM-119.1 "clear after every response" rule. It must still be cleared on Save, Remove and unmount, and never persisted in localStorage or the URL.
- **Gemini facts are unverified.** Model-list filtering may return an empty or odd list. The empty case already falls back to curated (`ai_bad_output`). Ming's manual check covers it.
- **Provider-side cost and abuse.** A compromised Admin account could use Test to burn the org's quota. Mitigated by the follow-up limiter.
- **Error responses without `no-store`.** `apiError` does not set the header, so a proxy could cache a 422/502. Set it explicitly.
- **`apiFetch` re-sends once on 401/403.** Not a concern here, because the routes have no writes. It does confirm that late 401/403 must never be returned.

## Open questions
1. Use `ai_not_configured` for "no stored key and none typed"? **Default:** no. Use 422 `invalid_api_key` for test and curated for models, as the split proposal says. This avoids new copy and UI branches, and the ticket's "possible" code stays unused.
2. Should models include `reason` in the body? **Default:** yes, an allowlisted `ai_*` code only. It lets the UI say why defaults are shown.
3. Should the body cap be tighter than the global one? **Default:** use `readJson`'s existing cap. The payload is under 1 KB, so a dedicated cap is optional.
4. Should Test accept a model that is not in the listed or curated set? **Default:** accept any id that passes `providerModelId`. The provider decides, and a wrong id returns `ai_unavailable` or `invalid_model`.
5. Add a 429 per-org limiter now? **Default:** no. Record it as a follow-up ticket per scope (Ming's A6 note).
