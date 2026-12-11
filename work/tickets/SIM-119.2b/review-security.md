# Security review: security-ai-generated-code-auditor (SIM-119.2b)

## Security review: SIM-119.2b (AI models / test routes and key UI)

Verdict: **no 🔴 findings.** There are two 🟡 should-fix items and a few 🟢 notes. I read the code in `/home/user/wt-SIM-119.2b` with Read/Grep only. I had no Bash, so I couldn't run `git diff` or the checks myself. I covered the files listed in `impl-log.md` and the shared code they call.

### Findings

**🟡 1. Abuse: both routes work as an Admin-gated outbound proxy, with no rate limit.**
- Where: `src/app/api/org/ai-settings/models/route.ts:15-38` and `src/app/api/org/ai-settings/test/route.ts:15-37`.
- Risk 1: any org Admin, or a stolen Admin token, can use simap to check whether arbitrary provider keys are valid (Gemini's 401/403 handling is at `gemini.ts:24`, and Anthropic's mapping is the same kind). Responses come from the simap server's IP.
- Risk 2: the same caller can loop `/test` with no typed key and run up cost on the org's stored key. Each call is small (`maxOutputTokens: 1`) but there is no limit. The 15s/20s timeouts and `req.signal` cap how long one call runs, not how many calls are made.
- Fix: do follow-up F1 before release. Use a per-org and per-`sub` token bucket in `src/server/**`, checked right after validation and before `resolveAiKey`. Something like 10 calls/min per org across both routes. When it trips, return `429 rate_limited`, never 401/403 (R7). Log each typed-key call as `{event:"ai_key_probe", org, op}` with no key, so abuse shows up in logs.

**🟡 2. A typed key can go to the wrong provider.**
- Where: `src/ui/ai-settings/ai-settings-state.ts:75-84` (`selectProvider` keeps `apiKey`), plus the auto-load on blur at `src/ui/ai-settings/AiSettingsPage.tsx:123-125`.
- Risk: an Admin pastes an Anthropic key, then switches to Gemini (or pastes with the wrong provider selected). Load models, Test, or the blur auto-load then sends the Anthropic secret to Google. The server sends a typed key to whatever provider the body names (`key-source.ts:27-28`). This is the typed-key version of the "stored key never goes to another provider" rule.
- Fix (either or both):
  - (a) Clear the key on provider change: `apiKey: ""` in `selectProvider`.
  - (b) In `validateAiModelsRequest` / `validateAiTestRequest`, reject a typed key whose shape plainly belongs to the other provider with 422 `invalid_api_key`. For example, `provider === "gemini" && key.startsWith("sk-ant-")`, and `provider === "anthropic" && key.startsWith("AIza")`. Keep this as a deny-list of known prefixes, not a strict allow-list, since the format of new keys is not verified.

**🟢 3. Stored key is scoped and provider-bound: correct.**
- `src/server/ai/key-source.ts:30-36` reads the stored key only through `ctx.scope`, which `withAuth` builds from the verified `org` claim (`readAiCredential`: `where org_id = $1`). It refuses when `credential.provider !== input.provider`, so a stored key never goes to another provider.
- A typed key skips the DB read completely.
- The key is held as a non-enumerable property, and `createAiProvider` keeps it only in a closure.

**🟢 4. The key never appears in URLs, logs or responses.**
- Both routes are POST and the key travels only in the JSON body (`ai-settings-api.ts:66-91`).
- Adapters send the key in a header (`x-api-key` in `anthropic.ts:43`, `x-goog-api-key` in `gemini.ts:37`), never as `?key=`.
- `requestJson` returns no URL, header, body text or error message. `failure()` logs only allow-listed fields (`request.ts:100-115`).
- Response bodies carry only provider, source, models and reason, or `{ok:true}`, or `{error:{code}}`.
- The key regex `/^[\x21-\x7E]{20,512}$/` (`validate/ai-settings.ts:5`) blocks CR/LF and spaces, so header injection isn't possible.
- The UI uses `type="password"`, `autoComplete="new-password"`, no storage APIs and no console calls. It clears the key after Save or Remove, success or failure (`ai-settings-state.ts:205-217`).

**🟢 5. R7 holds.**
- Both routes use `withAuth(..., { tier: "admin" })`. Every 401/403 comes from `with-auth.ts:73-95`, before the handler runs.
- Domain failures are 400/422/502/503. `aiFailureStatus` returns only 422 or 502 (`lib/ai/failure.ts:37-39`).
- A provider's 401/403 is mapped to `ai_key_invalid` (422). That matters because `apiFetch` retries on 401/403.

**🟢 6. no-store is on every response path.**
- `NO_STORE` is set on the 200 responses in both routes, and `apiError` always sets `Cache-Control: no-store` (`respond.ts:6`). Both routes are also `force-dynamic`.

**🟢 7. Input validation, SSRF and redirects are fine.**
- Bodies are capped at 16 KB and must be `application/json` (`read-json.ts`).
- Body keys are exact-set; `""` and `null` keys are rejected.
- The model passes both `AI_MODEL_RE` and the per-provider `providerModelId` regex, and is `encodeURIComponent`'d into the path (`gemini.ts:50`).
- Hosts are fixed constants (`anthropic.ts:16`, `gemini.ts:16`).
- `redirect: "error"`, response size caps and `AbortSignal` timeouts are in `request.ts:73`.
- The Gemini `pageToken` comes from the provider but goes through `URLSearchParams`, and paging is capped at 5 pages.
- Provider model labels are limited to printable ASCII (max 100 chars) and rendered by React, which escapes them.

**🟢 8. Minor information signal.** With no typed key, the models route returns the curated list with `reason: "ai_key_invalid"` when the stored key is missing or belongs to the other provider (`models/route.ts:28`). This tells an Admin which provider the org's stored key is for. The existing GET already shows that, so there is no new exposure. If you want it clearer, use a distinct reason such as `no_stored_key`.

### Follow-ups (out of scope)
- F1: the per-org rate limiter (see 🟡 1). It is already listed in `impl-log.md`.
- The Gemini adapter is marked unverified against live docs (`gemini.ts:15`). Before release, confirm against Google's docs that the `x-goog-api-key` header is honoured, so nobody falls back to `?key=`.

Files reviewed (all under `/home/user/wt-SIM-119.2b/src/`): `app/api/org/ai-settings/models/route.ts`, `app/api/org/ai-settings/test/route.ts`, `server/ai/key-source.ts`, `server/ai/models.ts`, `server/ai/request.ts`, `server/ai/gemini.ts`, `server/ai/provider.ts`, `server/ai/settings.ts` (grep only), `server/http/with-auth.ts`, `server/http/respond.ts`, `server/request/read-json.ts`, `lib/validate/ai-settings.ts`, `lib/ai/models.ts`, `lib/ai/failure.ts`, `ui/ai-settings/ai-settings-api.ts`, `ui/ai-settings/ai-settings-state.ts`, `ui/ai-settings/AiSettingsPage.tsx`, `ui/ai-settings/AiSettingsView.tsx` (grep only).
