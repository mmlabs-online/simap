# Security review — SIM-205

## Attempt 1
## Security review: SIM-205, attempt 1 (AI-Generated Code Security Auditor)

**Verdict: no blockers (🔴 0, 🟡 0, 🟢/💭 5).** From the security side this can PASS, as long as the check commands are green. I only read code. I did not run any checks, because I have no Bash in this run.

### What I verified

- **The limiter cannot be bypassed.** I searched all non-test code under `src/` for `createAiProvider(`, `readAiCredential(`, `resolveAiKey(`, `testConnection(`, `listModels*` and `createLayoutAi(`. Only four places reach a provider or a stored key: the models route, the test route, `suggestRoomSize` and `generateRoomLayout`. All four have the limiter in front. `src/app/api/org/ai-settings/route.ts` (save/remove) never calls a provider.
- **Placement.** The order is withAuth, then id check, then body/validate, then `getPool`, then the limiter, then `resolveAiKey` or the service. Places:
  - models: `/home/user/wt-SIM-205/src/app/api/org/ai-settings/models/route.ts:31` comes before `:33`.
  - test: `/home/user/wt-SIM-205/src/app/api/org/ai-settings/test/route.ts:32` comes before `:34`.
  - size: `/home/user/wt-SIM-205/src/app/api/rooms/[id]/layout/ai/size/route.ts:36` comes before `suggestRoomSize`, which is where `readAiCredential` is called.
  - generate: `/home/user/wt-SIM-205/src/app/api/rooms/[id]/layout/ai/generate/route.ts:32` comes before `generateRoomLayout`, which reads the credential at `generate.ts:66`.

  Invalid input and 401/403 never use up the org's budget. PUT size is correctly left unlimited.
- **Typed-key probing is capped.** Typed-key and stored-key calls to models and test share one bucket of 10 per 60 s per org. With no DB, a typed-key call now fails closed with 503.
- **R7.** `takeAiCall` and `checkAiGenerate` return only ok or a refusal, and `aiRateLimited` sends only 429. A DB error goes to withAuth's 500 `internal`, which logs only `{event, code}`. After the `ai_call_log` insert the possible answers are 200, 422, 503, 404/409 or 502, never 401/403. 401/403 still come only from withAuth, before the limiter, so an expired token costs no budget and `apiFetch` cannot repeat a recorded call.
- **R6.** All four queries in `/home/user/wt-SIM-205/src/server/ai/limits.ts` (lock, count, insert, purge) and both generate queries go through `orgQuery` with `org_id = $1`. The advisory-lock key is `'simap.ai_calls:' || org_id || ':' || bucket`, which is per org and per bucket and has a prefix unique in the codebase. It follows the same pattern as `points/grants.ts:51`. Insert and purge are scoped to the org.
- **SQL injection.** None found. Everything is bound as parameters (`$2` bucket or op, `$3::float8` window). Bucket names and ops are code constants, and the op is also restricted by `ai_call_log_op_check`.
- **R3 log.** `ai_key_probe` logs only `{event, org, op}` (models `route.ts:29`, test `route.ts:30`). `v.value.apiKey` is never logged, and `credentialOf` keeps `apiKey` non-enumerable. Route tests check that a sentinel key appears in no console call and no response body (`models/route.test.ts:88-89, 246`; `test/route.test.ts:88-89, 239`). The new table stores no key, actor or prompt.
- **Retry-After math.** Index `rows.length - max` is the row that has to leave the window before the count drops below the cap, so the value is right. It is clamped to an integer of at least 1.
- **Migration** (`/home/user/wt-SIM-205/db/migrations/20261213140000_ai_call_log.sql`). It only adds one new table and one index; nothing existing is altered. It sets `set local lock_timeout = '5s'` like the 29 earlier migrations. `org_id not null`, and both the primary key and the index start with `org_id`. The previous image is not affected.

### Findings (none block)

1. 🟢 **The generate concurrency cap of 2 is soft under a deliberate burst.** File: `/home/user/wt-SIM-205/src/server/ai/limits.ts:86-110` (`checkAiGenerate`, no lock before `acquireLease`).
   - Risk: someone holding an Admin token can send parallel generates for N rooms that each have a fresh size run, all within the same few milliseconds. All of them see 0 live leases and pass. Size is strictly capped at 30/hour, so real concurrency can reach about 30 rather than 2. The daily cap can overshoot by about one burst (roughly 50 + 29), because run rows are written only when a run ends. The abort path does still record the run (`generate.ts:116-135`), so aborting does not dodge the daily count.
   - Status: plan decision 6 accepts this with a bounded-overshoot argument that Ming approves in the batch round.
   - Fix (follow-up, not this ticket): enforce the org cap inside `acquireLease`, either with a per-org advisory xact lock plus a count of live leases in the same transaction, or with a conditional insert.
2. 🟢 **No lock wait limit inside `takeAiCall`.** File: `limits.ts:45-52`.
   - Risk: a burst from one org holds one pool connection per request while each waits on the org's advisory lock. Each hold is only milliseconds (four short queries, no provider call inside), but a large burst can briefly use up the shared `pg` pool and slow other orgs. Existing advisory-lock users in the codebase have the same pattern.
   - Fix (optional): run `set local lock_timeout = '2s'` as the first statement in the transaction. A timeout then becomes a fail-closed 500.
3. 💭 **The probe log line is written before the limiter.** Files: models `route.ts:28-30`, test `route.ts:29-30`.
   - Risk: refused typed-key calls still write a line, so log volume follows request rate, not the cap. This was intended (plan decision 10, so refused probes are visible). The line is tiny and holds no secret.
   - Fix: none needed. If log volume ever matters, sample or coalesce the refused lines.
4. 💭 **Row growth and purge.** The purge runs only on an accepted insert, for the same org. An org that stops calling keeps at most about one day of rows (at most about 14,400 probe rows plus 720 size rows) until it calls again. The count query reads at most `max` rows, because refused calls write nothing. The purge filters `org_id` plus `created_at` on the `(org_id, op, created_at)` index, which is fine at this volume. Accepted as is.
5. 💭 **Key-checking oracle, residual risk.** At 10/min per org, a compromised Admin could still use simap to check about 14,400 stolen provider keys per org per day. This fits D201, and orgs cannot be self-created (they come from Identity), so I accept it. Each attempt is now visible through `ai_key_probe`.

### Follow-ups (out of scope)
- Strict org-wide generate concurrency inside `acquireLease` (finding 1).
- Optionally, a shared helper that sets `lock_timeout` inside every advisory-lock transaction, since the same pattern is used in several places in `src/server/**`.
