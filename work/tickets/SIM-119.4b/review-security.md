# Security review: security-ai-generated-code-auditor (SIM-119.4b)

## Security review: SIM-119.4b (POST /api/rooms/[id]/layout/ai/generate)

**Verdict: no 🔴 and no 🟡. I found nothing that blocks a PASS.** All of this is read-only static review: I ran no commands and no checks, and I did not read .env*. I checked every point on your list. Three small hardening items and two follow-ups are below.

### What holds up
- **Prompt injection** (`src/server/ai/prompts.ts:29-62`):
  - `PLAN_SYSTEM` is fixed text with no user data in it.
  - The size prompt, `tried`, `PREVIOUS_PLAN` (`JSON.stringify` of the raw model output) and `ERRORS` each sit in their own `<<<NAME … NAME>>>` block in the user message. Each block goes through `neutralise`, so no data can close its own block.
  - `tried` entries go through `cleanAiText` (`src/lib/validate/layout-ai.ts:33-36`). It turns newlines and bidi/zero-width characters into spaces and cuts to 200 code points, so one entry stays on one line. There are at most 5 entries (`layout-ai-run.ts:58`).
  - The model call has no tools: output is JSON-schema only, so there is no excessive-agency path.
- **Model output is untrusted:**
  - It stays `unknown` until `parsePlan` and `compilePlan` handle it (`repair.ts:94-96`).
  - The summary is cleaned (`layout-ai.ts:353`). Item ids must match `^[A-Za-z0-9_-]{1,40}$`. Warning `ref` values are only validated ids or fixed array names, and `detail` is a simap code.
  - Sprites come from the catalog, so the response carries no raw model text apart from the cleaned summary.
  - The provider response is capped at 1 MB (`request.ts:13`). `PREVIOUS_PLAN` is dropped above 50,000 chars and `ERRORS` is capped at 2,000 bytes / 20 lines.
- **R3 (no key, prompt or model text in logs or audit):**
  - `generate.ts` has no logging.
  - Provider failures log only `{event, provider, op, code, status, reason}` (`request.ts:110`).
  - Audit meta is `run, room, step, outcome, provider, model, code`, and `code` is only a simap code (`runs.ts:61-69`). The prompt is stored only in the run row; `tried` is stored nowhere.
  - `withAuth` logs only `err.code` on an unhandled throw (`with-auth.ts:115-118`), so pg error detail (which can contain row data) is not logged. The sentinel test is at `generate.test.ts:470-485`.
- **R6 (org scoping and runId ownership):** `readSizeRunPrompt` (`runs.ts:127-141`) filters on org, run id, room, actor, `step='size'`, `outcome='ok'` and the 24 h window (DB clock). It runs before the room context is loaded. So a foreign, missing, other-room or other-actor runId, and a room id from another org, all get the same 422 `ai_prompt_invalid` with no `reason`/`runId`, which means no oracle. Lease and stale-guard queries are scoped by org and room.
- **R7 (401/403 only from withAuth):** the service only returns 404/409/422/502, and `aiFailureStatus` only returns 422 or 502 (`failure.ts:37-39`). Everything after the lease is 200/409/422/502, or a 500 if something throws.
- **No transaction across provider calls:** credential, run lookup and context (`withTx` in `context.ts:45`) are all awaited before the lease is taken. The recorder opens its own short `withTx` after the last call. A test asserts no client is checked out during any call (`generate.test.ts:462-466`).
- **Lease:** it is acquired after every pre-check, and the `try` starts right after it (`generate.ts:96-98`). `finally` releases it on every path: return, refusal, abort, stale, or a throwing recorder. The release deletes only this lease id and swallows its own DB error (`lease.ts:56-72`). The lease is renewed before the fallback call and before every repair.
- **Abort:** `req.signal` is passed to the provider fetch through `AbortSignal.any` (`request.ts:69`). Every path that reaches recording checks `signal.aborted` and records `provider_error`/`client_aborted`. The recorder never gets the signal.
- **Bounds:** 32,000 output tokens per call. Each call's timeout is `min(60 s, remaining)`. No call starts with under 20 s left. The whole request has a 120 s deadline. At most 2 repairs (`AI_REPAIR_LIMIT`). Request body capped at 8 KiB (`route.ts:14,25`).
- **no-store:** 200 and `layout_out_of_bounds` use `NO_STORE` (`route.ts:12,17,39`). `apiError` always sets `Cache-Control: no-store` (`src/server/http/respond.ts:6`). `dynamic = "force-dynamic"`.

### Findings

🟢 **1. A throw after a provider call leaves no run row (D115 gap, not a leak).** `src/server/layout-ai/generate.ts:115,145,176,180`
- **Risk:** plan A4 accepts only a throwing recorder. But a `renewLease` DB error, or a throw from `generatePlan`, also skips recording. One example: `assertGenerateRequest` throws when `timeoutMs < 1` (`request.ts:128-133`). Round 0 has no `remaining()` guard, so the pre-lease reads taking over 120 s would cause it.
- **Result:** the provider spend has no audit row, though the lease is still released.
- **Fix:**
  - (a) In `call`, use `timeoutMs: Math.max(1, Math.min(CALL_CAP_MS, remaining()))`.
  - (b) Before round 0, add `if (remaining() < MIN_CALL_MS) return refuse("provider_error", "deadline", abortedAnswer)`.
  - (c) Optionally, add a `catch` inside the existing `try` that makes a best-effort `recordLayoutRun(... outcome "provider_error", reason "internal", reasonIsCode: true)` and then rethrows.

🟢 **2. Up to 4 provider calls per request, not 3.** `generate.ts:146-156`
- **Risk:** the `{enums:false}` fallback can follow a fast round-0 `bad_request`, and two repairs can follow it inside 120 s. So the worst cost is 4 × 32k output tokens on the org's key. This matches the approved plan (AC 7) but not the "up to 3 times" in your brief.
- **Fix:** no code change needed if this is intended. Otherwise, count the fallback as a repair round: skip the second repair when `enums === false`.

🟢 **3. `tried` is free text that the size classifier never checked, and it is not recorded.** `src/lib/validate/layout-ai-run.ts:57-60`, `generate.ts:108`
- **Risk:** an Admin can send up to 5 × 200 chars of arbitrary instructions that never passed the size step's validity check and that leave no trace. Impact is low: it sits in a delimited data block, output is schema-bound with no tools, and the result goes back only to the same Admin.
- **Fix:** none needed for this ticket. The planned R3 choice (never store `tried`) is reasonable. If forensics ever matter, store a hash or a count in the run row instead of the text.

### Follow-ups (outside this ticket)
- **No rate limit per org or per actor on generate.** The lease is per room, so one Admin (or a stolen Admin token) can run generations on many rooms in parallel. They can also reuse one size `runId` without limit for 24 h, each request worth up to 4 × 32k tokens on the org's key. Consider a per-org concurrency cap or a daily quota on `ai_layout_runs` (step `layout`), shared with the size route.
- **A renew failure is reported as `degraded: "deadline"`.** When `renewLease` returns false (lease expired or taken over), generate still records `ok` and returns the draft while another run may already hold the room. This matches D114 "best effort", but you might want a distinct reason such as `lease_lost` so audit tells the two apart.

### Files reviewed
- /home/user/wt-SIM-119.4b/src/server/layout-ai/generate.ts
- /home/user/wt-SIM-119.4b/src/app/api/rooms/[id]/layout/ai/generate/route.ts
- /home/user/wt-SIM-119.4b/src/server/ai/prompts.ts
- /home/user/wt-SIM-119.4b/src/server/ai/layout-ai.ts
- /home/user/wt-SIM-119.4b/src/server/ai/request.ts
- /home/user/wt-SIM-119.4b/src/server/layout-ai/runs.ts
- /home/user/wt-SIM-119.4b/src/server/layout-ai/lease.ts
- /home/user/wt-SIM-119.4b/src/lib/validate/layout-ai-run.ts
- /home/user/wt-SIM-119.4b/src/lib/validate/layout-ai.ts (cleanAiText, issue refs)
- /home/user/wt-SIM-119.4b/src/lib/layout-ai/repair.ts
- /home/user/wt-SIM-119.4b/src/server/http/with-auth.ts (catch paths)
- /home/user/wt-SIM-119.4b/src/server/layout-ai/generate.test.ts (lease, abort and secrets cases)
