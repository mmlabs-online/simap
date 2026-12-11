## Attempt 1 — 2026-12-11
Verdict: PASS

Reviewed `git diff origin/main...HEAD` on `ticket/SIM-119.2` (worktree `/home/user/wt-SIM-119.2`), slice A only.
Routes and UI belong to SIM-119.2b and were not reviewed.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0 (oxfmt, 2311 files).
- `pnpm typecheck`: exit 0 (route types generated, tsc clean).
- `pnpm check:layers`: exit 0, "check-layers: 2197 files, no violations".
- `pnpm test`: exit 0, "Test Files 864 passed | 1 skipped (865)", "Tests 8856 passed | 7 skipped (8863)". The slice on its own (`vitest run src/lib/ai src/server/ai`): 11 files, 124 tests passed.
- `pnpm build`: exit 0.
- These match impl-log Attempt 1.

### Acceptance criteria
- [x] AC1: the key goes only in a header and never appears in a URL, log, result or the port object. Evidence: headers built only at `src/server/ai/anthropic.ts:42-46` (`x-api-key`) and `src/server/ai/gemini.ts:37` (`x-goog-api-key`). URLs are fixed constants plus a checked id or `URLSearchParams` values from the provider (`anthropic.ts:74,115-117`, `gemini.ts:50,114-120`), with no `?key=`. `requestJson` returns no URL, header, body text or `err.message` (`src/server/ai/request.ts:49-85`). The key is held in a closure (`src/server/ai/provider.ts:8-21`). Log entries use only allowlisted fields (`request.ts:89-102`, `types.ts:35-42`). Tests: `anthropic.test.ts:41-72` checks the exact headers. `anthropic.test.ts:228-253` and `gemini.test.ts:169-187` make the error body echo the key, then check that the sentinel is absent from results, log entries, every `console.*` spy and every URL. They also check that log keys stay in the allowlist and that the default sink writes exactly the allowed entry (`anthropic.test.ts:254-265`). `provider.test.ts:21-29` covers `JSON.stringify`, `inspect(showHidden)` and `Object.keys` with a non-enumerable `apiKey`. The sentinel tests are real: `SENTINEL` is sent in the header on every call (fetch is called), so a regression that copied `error.message` or the URL into a result or log would fail them.
- [x] AC2 (lib and server part): eligible models, or the curated list. Evidence: `src/lib/ai/models.ts:44-51` keeps only models where `capabilities.structured_outputs.supported === true`; `models.ts:54-65` filters Gemini (marked UNVERIFIED). Pagination follows `has_more` / `last_id` → `after_id`, up to 5 pages (`anthropic.ts:107-145`), tested at `anthropic.test.ts:173-196`. The fallback is at `src/server/ai/models.ts:9-33`, tested in `src/server/ai/models.test.ts` (provider list used and not merged; empty list → curated with `ai_bad_output`; each failure → curated with a reason).
- [x] AC3 (codes and copy part): `testConnection` maps success, invalid key, quota and unavailable (`anthropic.test.ts:203-226`, `gemini.test.ts:137-152`). The plain-English copy is in `src/ui/copy/api.ts` (four new entries; the `satisfies Record<ApiErrorCode,string>` check passes typecheck).
- [x] AC4: a provider 401/403 → `ai_key_invalid` → 422, and no code maps to 401/403. Evidence: `anthropic.ts:23`, `gemini.ts:24` (including Gemini 400 `API_KEY_INVALID`) and `src/lib/ai/failure.ts:37-39`. Tests: `anthropic.test.ts:137-165`, `gemini.test.ts:89-109`, `failure.test.ts:5-18`.
- [x] AC5: output is typed `unknown`. Evidence: `types.ts:28` and the `expectTypeOf` check at `provider.test.ts:30-34`. Lib parsing belongs to the SIM-119.3 / SIM-119.4 consumers (plan A3).
- [x] AC6: timeouts, refused redirects, no retries, body caps. Evidence: `request.ts:55-60` (`AbortSignal.any` with timeout plus the caller's signal, `redirect: "error"`, `cache: "no-store"`) and the caps at `request.ts:12-17`, including a 16 KB cap on error bodies. `request.test.ts:8-81` covers the flags, timeout, abort, network error with no message, content-length and streamed over-cap (stream cancelled) and an oversize error body. `anthropic.test.ts:130-134` shows fetch is called exactly once on 429, 529 and 500. Listing shares one timeout signal across all pages (`anthropic.ts:108-111`, `gemini.ts:106-110`).
- [x] AC7: the outbound model id is checked, so there is no path injection. `providerModelId` (`src/lib/ai/models.ts:13-17`) allows only `[a-z0-9.-]` after a fixed `claude-` / `gemini-<digit>` prefix, so `/`, `:`, `?`, `#`, `%` and whitespace are rejected and `..` cannot form a path segment. Gemini also applies `encodeURIComponent` (`gemini.ts:50`). Anthropic ids go only into the JSON body. Every op checks the id before fetch (`anthropic.ts:68-69,148-149`, `gemini.ts:57-58,144-145`). Tests: `models.test.ts:5-26`, `anthropic.test.ts:73-81,221-225`, `gemini.test.ts:63-75,144-152`.
- [x] AC8: only the portable schema subset is sent. `src/lib/ai/json-schema.ts:13-21,48-50` allows no numeric or string constraints, no `$ref`/`oneOf`/`anyOf`/`allOf`, and requires `additionalProperties: false`. A non-portable schema throws before fetch (`request.ts:105-115`). Tests: `json-schema.test.ts` and `provider.test.ts:35-49`.
- Ming verification after merge (not mine to verify; the PR carries it): after SIM-119.2b, use a real key of each provider to check listing, test connection and a wrong-key result, plus production egress to both hosts.

### Anthropic adapter against the verified facts
- `POST https://api.anthropic.com/v1/messages` with `x-api-key` and `anthropic-version: 2026-10-21` (`anthropic.ts:16-17,42-46,74`): OK.
- `output_config: {format: {type: "json_schema", schema}}`, with no `tools`, `tool_choice`, `temperature`, `top_p`, `top_k` or `thinking` (`anthropic.ts:55-61`; asserted at `anthropic.test.ts:53-71`): OK.
- `stop_reason` `refusal` / `max_tokens` (and any value other than `end_turn`) → `ai_bad_output`. `stop_details` is never read (`anthropic.ts:84-90`; sentinel test `anthropic.test.ts:93-99`): OK.
- Error statuses map as follows (`anthropic.ts:21-39`): 401/403 → key invalid; 402 → quota; 429 → quota, with reason `spend_limit` on `error.details.error_code === "enforced_spend_limit_reached"`; 529 / `overloaded_error` → unavailable (`overloaded`). `error.message` is never read. OK.
- `GET /v1/models` pagination with `has_more`, `last_id` and `after_id`, filtered on `capabilities.structured_outputs.supported`: OK.
- Curated ids `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5` (`src/lib/ai-settings.ts`) match the current ids, and all three support structured outputs. This closes the open item in impl-log ("structured_outputs check on the curated ids is not done").

### Gemini assumptions G1–G8 (unverified by design; checked only for isolation and marking)
- G1 (base URL, header-only key): isolated to `gemini.ts:15-16,37` with the file-level UNVERIFIED banner. Marked. The no-`key=` test is at `gemini.test.ts:51`. Acceptable.
- G2 (list shape, `pageToken`, 5 pages, family heuristic): marked at `gemini.ts:114`, and in lib at `models.ts:6,53` ("UNVERIFIED shape", "unverified against live docs"). A wrong guess only shrinks the list, and the empty list then falls back to curated. Acceptable.
- G3 (generate path, encoded id): marked at `gemini.ts:50`. Safe whatever the docs say, because the id is checked and encoded. Acceptable.
- G4 (`responseJsonSchema`, no translator): marked at `gemini.ts:45`. If wrong, the provider's 400 shows as `ai_unavailable`/`bad_request` and nothing crashes. Acceptable.
- G5 (response parsing): marked at `gemini.ts:73`. Every unexpected shape gives `ai_bad_output`. Acceptable.
- G6 (test with `maxOutputTokens: 1`): marked at `gemini.ts:151`. Acceptable (see Nit 1 for the same risk on Anthropic).
- G7 (error body, `API_KEY_INVALID`, `RESOURCE_EXHAUSTED`): marked at `gemini.ts:21`. Unknown shapes fall back to classification by status. Acceptable.
- G8 (curated Gemini ids unchanged): not marked in code (`src/lib/ai-settings.ts`), but recorded in impl-log and in the Ming verification. See Nit 3.
- The plan's step 5 asked the implementer to verify each Gemini item against the docs. Impl-log records them as not verified, item by item. This is accepted as unverified by design. The real-key check after SIM-119.2b is the proof.

### Issues
None blocking. No 🔴 or 🟡 findings.

### Rules (CLAUDE.md)
- R1: every non-test file under `src/server/ai/` starts with `import "server-only"` (types, request, anthropic, gemini, provider, models). The lib files import only `@/lib/*`. The only importer of `src/server/ai` outside the server layer is SIM-119.1's API route. `check:layers` is clean.
- R3: no env names, no secrets in code; the only `console.*` is the default log sink (`request.ts:87`), and it writes allowlisted fields.
- R6: no DB access in this slice.
- R7: no route. `aiFailureStatus` returns only 422/502, and the test pins it.
- R2: no schema change.
- R4: every changed product file is in the plan's file list. The deviations in impl-log (the `reason` field on failures, `AI_FAILURE_REASONS` living in `src/lib/ai/failure.ts`, shared helpers in `request.ts`, the extra reasons `aborted`/`no_text`/`other`) stay inside planned files and are justified. Exposing `reason` in the port result is allowlisted only, carries no provider text and leaves the 422/502 mapping unchanged.
- R5: new logic has tests.
- No violations found.

### Blockers from review agents
None.

### Nits (do not block)
1. 🟢 `testConnection` sends `max_tokens: 1` to Anthropic (`anthropic.ts:158`) and `maxOutputTokens: 1` to Gemini. Opus 5.5 always thinks, so a provider could reject a 1-token cap with a 400. That would show as `ai_unavailable`/`bad_request` ("did not answer") for a valid key. This is not in the verified facts either way. Add it to the Ming real-key check, and if it happens, raise the cap to the smallest accepted value.
2. 🟢 The plan's test rows say `providerModelId("gemini","gemini-1.5-pro")` → null and give a "66-char" anthropic limit. The implementation follows the plan's Approach regexes instead: major version ≥ 2 is applied only in `eligibleGeminiModels`, and the anthropic id limit is 71 characters. The plan contradicted itself; the code is consistent and safe. A 1.x id typed for test or generate gets the provider's 404 → `invalid_model`.
3. 🟢 G8: consider a short `// G8 unverified` comment on the Gemini row of `CURATED_MODELS` in `src/lib/ai-settings.ts`, to match G1–G7.
4. 🟢 The Gemini key-hygiene test (`gemini.test.ts:169-187`) does not repeat Anthropic's allowed-log-keys assertion. The shared `failure()` covers it, so this is only a symmetry point.

### Follow-ups (out of scope)
- SIM-119.2b: decide whether `AiFailureReason` is exposed to clients; the per-org limiter proposal (plan A6).
- Verify Gemini G1–G8 and the 1-token test cap (Nit 1) with real keys after SIM-119.2b.

## Addendum (orchestrator, 2026-12-11): fixes after review
- Security 🟡 (timeout bounds) is fixed. `requestJson` builds the signal inside its try and clamps timeouts to 1..120000. Deps timeouts are clamped. A per-call `req.timeoutMs` outside 1..120000 is refused as a programmer error. Tests cover NaN, negative, 0, ±Infinity and 1e12.
- Security 🟢 2 (model labels) is fixed. Labels are used only if they match `^[\x20-\x7E]{1,100}$`; otherwise the id is shown. A test covers this.
- Reviewer nit 3 is fixed: a `// G8 unverified` comment now marks the curated Gemini ids.
- The implementer re-ran the checks: format:check, typecheck, check:layers, test (8871 passed) and build are all green. The verdict stays PASS.
