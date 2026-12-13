# Consult — api-platform-engineer — SIM-205

## Consult (API platform) for SIM-205 / D201

### Findings (what the code does today)

- **Routes.** All four are `withAuth(..., {tier:"admin"})`. Each reads JSON, validates, then does the work. The files are:
  - `src/app/api/org/ai-settings/models/route.ts`
  - `src/app/api/org/ai-settings/test/route.ts`
  - `src/app/api/rooms/[id]/layout/ai/size/route.ts` (POST; its PUT saves the size and has no provider call, so it is not limited)
  - `src/app/api/rooms/[id]/layout/ai/generate/route.ts`
- **Models and test routes.** Both call `resolveAiKey` after validation. With a typed key it does not read the DB; otherwise it reads the stored key. Then they call the provider. The check must go between validation and `resolveAiKey`.
- **Size and generate.** Order inside `suggestRoomSize` and `generateRoomLayout` (`src/server/layout-ai/`):
  - Size: `readAiCredential`, then `loadAiRoomContext` (404 or occupied), then `acquireLease`, then provider, then `recordRun`.
  - Generate: `readAiCredential`, then `readSizeRunPrompt`, then room context, then `acquireLease`, then provider calls with `renewLease`, then `recordLayoutRun`, then `releaseLease` in `finally`.
  - The ticket says "no key read". For size and generate that means the check must come in the route, before the service function (which reads the credential first).
- **Existing limiters.** `src/server/realtime/emotes.ts` and `positions.ts` hold in-memory per-member limiters on `globalThis` (`createEmoteLimiter({now})`, `.check(org, sub)`, `.prune()`, a swept timer). Their routes (`emote/route.ts`, `position/route.ts`) check right after validation, before `getPool`. They do `apiError(429, code)` then `res.headers.set("Retry-After", ...)`. Only attempts that pass are recorded.
- **Other 429 handling.**
  - `members/sync` maps upstream `rate_limited` to 429 with `Retry-After`.
  - `chat/route.ts` and `chat/images/route.ts` do the same.
  - Codes live in `API_ERROR_CODES` in `src/lib/api/error.ts`. Copy lives in `apiCopy.errors` in `src/ui/copy/api.ts`, which is `satisfies Record<ApiErrorCode,string>`. A new code therefore fails typecheck until it has copy.
  - `waitText(seconds)` in `src/lib/format.ts` already turns a `Retry-After` into "N minutes".
- **`apiFetch`.** `src/lib/api/fetch.ts` re-sends only on 401, or on 403 other than `org_required`. A 429 returns as a normal response, so R7 holds as long as the limit check sits after `withAuth` and returns only 429.
- **Run rows.**
  - `ai_layout_runs` (migration `20261211170000_ai_layout_runs.sql`) has `org_id`, `step in ('size','layout')`, `outcome`, `created_at default now()` and `actor_sub`. Its only index is `(org_id, room_id, created_at desc, id desc)`.
  - A run row is written only after a provider call that was attempted. It is not written for refusals before the lease, or for generate failures that are not recorded. The catch block does record a `provider_error` row (reason `internal`) on a throw.
  - So `step='layout'` rows are a good proxy for "generate calls that reached the model".
- **Lease table.** `ai_layout_leases` has PK `(org_id, room_id)`, `expires_at` and DB-clock times. Live leases for the org (`expires_at > now()`) equal in-flight runs. Size and generate both take a lease, so this counts size and generate together.

### Recommendations for the plan

1. **Placement.** Put the check in the route handler, after `readJson` and the validators and `getPool()`, and before `resolveAiKey`, the service call and any credential read. That is the same spot as the emote route, and it gives "no key read, no provider call" for all four. It cannot return 401/403, because `withAuth` has already run (R7).
   - For size and generate, the check goes before `readAiCredential`. A 404 for a bad room id is cheaper than the limit, so keep `isCanonicalUuid` first.
   - A refusal costs a validation pass and at most one cheap count query, which is acceptable.
   - Check order for generate: concurrency, then daily.

2. **Storage and migration.**
   - **Models, test, size: a DB counter.** In-memory per instance would multiply the limit by the instance count and reset on restart. The ticket's D201 acceptance says counters must hold across restarts and instances. Size can count from `ai_layout_runs` (`step='size'`, last hour). That has two gaps: provider-failed or aborted size calls and 422 `ai_prompt_invalid` do get rows, but calls that fail before the lease do not, and runs are not written until the call ends. Models and test have no rows at all. The cleanest uniform design is one small table, for example `ai_call_log (org_id, op text, created_at timestamptz default now())` with an index on `(org_id, op, created_at)`. It is expand-only and has no FK. Insert one row per accepted call and count rows in the window. That is one migration, which is a High path and needs Ming's approval at the plan gate (R2).
   - **No new table (zero-migration fallback).** Use in-memory for models and test only, and `ai_layout_runs` plus leases for size and generate. This misses the multi-instance guarantee for models and test (the limiter becomes N times looser with N instances). I recommend the table, because the goal is protection against a stolen token probing keys, and an attacker can pick any instance. If the planner chooses the fallback anyway, state the weakened guarantee explicitly in the plan and the ticket. I could not confirm the instance count from the repo.
   - **Generate concurrent limit (2 at once).**
     - Count `select count(*) from ai_layout_leases where org_id=$1 and expires_at > now()`. This counts size and generate leases together, which is slightly stricter than D201 says. Either accept that and say so, or add the lease `step` in the migration (not recommended).
     - Race: two parallel requests can both pass the count before either inserts a lease. To make it strict, do the count and a reservation in one statement, or take `pg_advisory_xact_lock(hashtext(org_id))` around check plus insert. A soft limit that can overshoot by 1 under a race is acceptable for a cost guard if the plan says so.
   - **Generate daily limit (50/day).** Count `ai_layout_runs where org_id=$1 and step='layout' and created_at > now() - interval '24 hours'`. Decide whether "per day" is a rolling 24 h window (recommended, simpler, consistent with the existing 24 h run-id window) or a calendar day. Retry-After comes from the oldest row in the window. The existing index does not lead with `created_at` per org without `room_id`. At 50 rows per org per day the scan is small, so no new index is needed. If a migration is made anyway, adding `(org_id, step, created_at desc)` is cheap.
     - Because run rows are written only after the call finishes, 50 parallel in-flight runs could slip past the daily count. The concurrent cap of 2 closes this.

3. **What counts.**
   - Count every attempt that gets past the limiter check and makes (or may make) a provider call or key use, whether it succeeds or fails. Provider failures cost money, and key probing is the threat. Do not count calls refused before the check: validation errors, 404, and the 429 itself.
   - Do not let a refused call extend the window. Record the attempt row before the provider call, not after, so a crash still counts.
   - Models and test share one bucket of 10/min per org. Call the op names `models` and `test` in the log, but count them together.
   - Size has its own bucket (30/hour). It is separate from generate. Generate has no per-minute bucket, only concurrent and daily.
   - A failing key (`ai_key_invalid`) still counts. Do not give an exception for stored-key calls with no typed key, or the cap loses its point; the cheap path is that they also cost provider calls.

4. **429 contract.**
   - Add code `ai_rate_limited` to `API_ERROR_CODES` and to `apiCopy.errors`. None of the existing codes fits (`ai_quota` means the provider's quota, so it would be confusing; `rate_limited` is the Identity upstream code; the emote and move codes are per member).
   - Status 429, header `Retry-After: <integer seconds>` (at least 1), `Cache-Control: no-store`, and the standard body `{error:{code:"ai_rate_limited"}}`.
   - Optionally add `limit` (the bucket name) and `retryAfterS` to the body so the client can show the wait without reading a header (some proxies strip it). If added, add them to the `ApiErrorBody` type. I recommend keeping the body minimal and reading the header on the client.
   - **Retry-After computation.**
     - Window limits (models and test, size, daily generate): seconds until the oldest counted row leaves the window, `ceil(extract(epoch from oldest + window - now()))`, using the DB clock, clamped to at least 1.
     - Concurrent generate: no true window. Use a small constant such as the lease TTL remaining (`min(expires_at) - now()`), at least 1, or a fixed 10 to 30 seconds. Document the choice.
   - Limit values go in named constants in `src/server/ai/limits.ts`, not env. R3 only requires env for config, and D201 fixes the numbers.
   - Keep the lease conflict as it is: 409 `ai_run_in_progress` for the same room, 429 for the org-wide cap.

5. **Client copy and handling.**
   - `apiFetch` returns 429 as a normal response (no retry). Do not add automatic retry. D201 states over-the-limit is a message.
   - Add copy `apiCopy.errors.ai_rate_limited`, for example "Too many AI requests for this organization. Try again in a few minutes." The generic `apiErrorMessage(code)` path is enough for Settings → AI.
   - AI dialog: `aiErrorFor` in `src/lib/layout-editor/ai-dialog.ts` maps codes through the `SIMPLE` table to an `AiErrorKey`, with unknown codes becoming `"unknown"`. Add `ai_rate_limited: "rate_limited"` there, add the key to `AiErrorKey`, and add its dialog copy. Find the dialog copy file and the `AiErrorKey` type with a grep for `run_in_progress` (I did not open them). It is not `reloadable`.
   - If showing the wait, read `Retry-After` in the fetch wrapper where the failure is built and use `waitText(seconds)` from `src/lib/format.ts`. This is optional; a message without the wait is acceptable.
   - Add `ai_rate_limited` wherever the dialog's size and generate fetchers build `AiFailure` from the response (the failure type carries `code`, `reason` and `min` today).

6. **Log line.** `console.error(JSON.stringify({event:"ai_key_probe", org, op}))` per typed-key call. It is for typed keys only, never the key, and is emitted after the limit check passes (or before it, if you want attempts including refused ones, but then say so). Use `console.error` or `console.info` consistently with existing JSON logs such as `ai_lease_release_failed`.

7. **Structure.** New `src/server/ai/limits.ts` (starts with `import "server-only"`; layer: server → server, lib). Suggested API: `checkAiLimit(db, scope, op): Promise<{ok:true}|{ok:false,retryAfterS:number}>`, with `recordAiCall` folded in if using the table. A small route helper (for example `aiRateLimited(retryAfterS)` in `src/server/http/respond` or the same file) returns the 429 response, so the four routes share one shape. All queries go through `orgQuery` (R6) and use the DB clock, not Node time.

### Tests
- **Unit (lib/server, no DB):** the `Retry-After` math with a fake clock; the response shape (429, header, code, no-store); per-org isolation using a fake db.
- **Route tests (mock the limiter):** each of the four routes, with the limiter tripped, returns 429 `ai_rate_limited` with `Retry-After`, and `resolveAiKey`, the provider, `readAiCredential` and the service are not called. Also check that a validation failure (400/422) is returned before the limiter is consulted, and that the limiter never causes 401/403.
- **DB tests (`*.db.test.ts`, run with `pnpm test:db`):** 10 calls in a minute pass and the 11th is refused; the window expires; two orgs are independent (R6); the generate daily count comes from `ai_layout_runs` `step='layout'` and ignores `step='size'` rows and other orgs' rows; the concurrent count follows `ai_layout_leases` live rows only (an expired lease does not count); a race test with parallel checks to document the overshoot (or the advisory lock if used). If the new table is added, also extend `pnpm schema:check` and `db/migrations/README.md`, and add a purge note (rows older than 1 day are safe to delete; a cleanup in the insert path, or a later migration).
- **Client:** `aiErrorFor` maps `ai_rate_limited` to the new key; the copy is non-empty; `apiErrorMessage("ai_rate_limited")` is not the generic internal message.

### Risks
- Migration is a High path, so the plan must be approved. The alternative (memory) weakens acceptance criterion 3 and lets a stolen token spread across instances.
- The concurrent count mixes size and generate leases, and is racy without a lock.
- The daily count lags until the run row is written, so the concurrent cap is the real guard against bursts.
- Rolling 24 h versus calendar day changes the user-visible "50/day" meaning; state it in the copy.
- The spec says `ai_layout_runs` rows are prompt-bearing and kept indefinitely (D38). Counting from them adds no new data, but a new log table needs a purge story.
- Per-org (not per-user) limits mean one Admin can exhaust the org's budget for the others; this is intended by D201 but worth a line in the plan.

### Open questions for the planner
1. Table (`ai_call_log`) or in-memory for models/test/size? My recommendation is the table. It needs Ming's approval for the migration.
2. Rolling 24 h or calendar day for generate?
3. Should size also count 422 `ai_prompt_invalid` runs? (Recommended yes, they cost a provider call.)
4. Is a small overshoot under a race acceptable, or is an advisory lock wanted?
5. How many instances does production run? I could not confirm from the repo.
