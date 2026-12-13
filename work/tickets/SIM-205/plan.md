Status: READY

# Plan — SIM-205: Per-org limits on AI calls (models, test, size, generate)

High path: yes (new migration `db/migrations/20261213140000_ai_call_log.sql`). Ming approves this plan in the batch round.

## Scope summary
- `work/decisions.md` D201 (2026-12-13): "Amends D114 (answers M-195): AI calls get per-org limits (Ming: "đồng ý giới
  hạn theo con số đề xuất"). Per org: model listing + test connection 10/min; size check 30/hour; generate at most 2 at
  once and 50/day. Over the limit → 429 `ai_rate_limited` with `Retry-After`. The one-run-per-room lock (D114, D191)
  stays. Implemented by SIM-205."
- `docs/spec-v1.md` line 846 (LAY-08): "Per-org limits on AI calls (D201, amends D114's "no usage quota"): model listing
  + test 10/min, size check 30/hour, generate at most 2 at once and 50/day; over the limit 429 `ai_rate_limited` with
  `Retry-After`. One generation per room at a time (D114)."
- Ticket scope: "A per-org limiter in `src/server/**`, checked after validation and before any key read or provider
  call, on: POST /api/org/ai-settings/models; POST /api/org/ai-settings/test; POST /api/rooms/[id]/layout/ai/size;
  POST /api/rooms/[id]/layout/ai/generate." / "generate: at most 2 at once per org and 50 per day per org, counted from
  `ai_layout_runs` (step `layout`)" / "Answer 429 with a new code `ai_rate_limited` ... and a `Retry-After` header.
  Never 401/403 (R7)." / "UI copy for the new code in `src/ui/copy/api.ts`, shown by the existing error paths (Settings
  → AI and the AI dialog)." / "A log line per typed-key call, `{event:"ai_key_probe", org, op}`, with no key."
- Ticket technical note: "The models and test limiter has no DB table today. Choose in-memory per instance ... or a DB
  counter (needs a migration, which is a High path). The plan must pick one and say why."
- Out of scope (ticket): billing / per-plan quotas / a limits settings page; changing the lease (one run per room).

Decisions this plan makes (reasoned defaults; Ming can overrule any of them in the approval round, none blocks):
1. **DB counter, not memory**, for models + test and for size: new expand-only table `ai_call_log`. Why: the goal is
   protection from a stolen Admin token; an in-memory limiter is N times looser with N instances (a deploy overlap is
   already 2, see D-entry on GAME-032 positions "with two instances or a deploy overlap") and resets on every restart
   or deploy. With a DB counter the instance count does not matter, so consult open question 5 is moot.
   Fallback if Ming rejects the migration: in-memory for models/test, size counted from `ai_layout_runs step='size'`;
   the plan would then state the weaker guarantee.
2. **Size counts from `ai_call_log` too** (not from `ai_layout_runs step='size'`), because run rows are written only
   after the provider call ends and not for calls that fail before the lease. Every accepted size attempt counts,
   including those that end as 422 `ai_prompt_invalid` (they cost a provider call; consult Q3 = yes) and those the
   service later refuses (404 room, 409 occupied / not configured / run in progress), because the record must happen
   before the key read and the outcome is unknown then. 30/hour leaves ample room for those.
3. **models + test: strict**. Check and record happen in one transaction under a per-org-per-bucket advisory xact lock
   (pattern of `lockGrantor`, `src/server/points/grants.ts:47-55`), so parallel requests cannot overshoot.
4. **Generate daily = rolling 24 h** (`created_at > now() - interval '24 hours'`), not a calendar day. Why: no UTC vs
   UTC+7 ambiguity (loop.config Domain focus), matches the existing 24 h size-`runId` window, simple Retry-After.
   Counted from `ai_layout_runs` where `step = 'layout'`, any outcome (as the ticket says).
5. **Generate concurrent = live leases of the org** (`ai_layout_leases where expires_at > now()`), as AC 3 requires.
   The lease table has no step column, so live size leases count too (slightly stricter than D201). Size calls last
   seconds, so the effect is small; adding a step to the lease would change the lease (out of scope).
6. **Generate is a soft limit under a race** (no lock between the route check and `acquireLease` in the service).
   Overshoot is bounded: every parallel generate needs its own room (one lease per room) and a checked size run of that
   room by the same actor within 24 h (`readSizeRunPrompt`), and size runs are capped at 30/hour strictly. So a burst
   is at most one wave of rooms with fresh size runs, after which the daily count and lease count catch up. Making it
   strict would need the cap inside `acquireLease` (after the key read, and a lease change), so it is not done here.
7. **Retry-After**: integer seconds, at least 1, from the DB clock. Window limits: seconds until enough rows leave the
   window to drop below the cap. Concurrent: seconds until the earliest live lease expires (at most `LEASE_TTL_S` = 90;
   a hint, since renewals extend leases).
8. **Purge**: each accepted `ai_call_log` insert deletes the same org's rows older than 1 day in the same transaction
   (bounded table, R6-scoped, no cron).
9. **No DB → 503**: models and test now need the pool for the limiter. A typed-key call with no pool returns 503
   `unavailable` (fail closed) instead of 200. This changes one existing test expectation each in the models and test
   route tests.
10. **Log line**: `console.error(JSON.stringify({ event: "ai_key_probe", org, op }))` (same stream as other JSON event
    logs, e.g. `ai_lease_release_failed`), emitted for every validated typed-key call to models/test, **before** the
    limiter, so refused probes are visible too. Never the key.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Each of the 4 routes answers 429 `ai_rate_limited` with `Retry-After` once the org's limit is reached, and makes no provider call and no key read. | Route tests: `models/route.test.ts › limiter refused -> 429 ai_rate_limited, Retry-After, no credential read, no provider`; same in `test/route.test.ts`, `size-routes.test.ts`, `generate-route.test.ts` (service mock not called). DB tests in `limits.db.test.ts` show the 11th probe / 31st size / 51st daily / 3rd concurrent call is refused. |
| 2 | Limits are per org: one org at its limit does not affect another (R6). | `limits.db.test.ts › org A at the probe limit, org B still allowed` (same for size, generate daily and concurrent). All SQL via `orgQuery` (reviewer reads `limits.ts`). |
| 3 | The daily and concurrent generate limits count from `ai_layout_runs` and the lease table (DB clock), so they hold across server restarts and several instances. | `limits.db.test.ts › generate daily counts step=layout rows of the last 24 h only` and `› generate concurrent counts live leases only`; no module state in `limits.ts` (reviewer reads it: no `globalThis`, no Map). |
| 4 | No route returns 401/403 outside `withAuth` (R7). The new 429 never triggers `apiFetch`'s retry. | Route tests: limiter only returns 200-path or 429; `limits.test.ts › aiRateLimited is 429 with no-store and integer Retry-After`; `fetch.test.ts › a 429 ai_rate_limited is returned once, no re-send`. `pnpm check:layers`. |
| 5 | The UI shows a clear message for `ai_rate_limited` in Settings → AI and in the AI dialog. | `AiSettingsView.test.tsx › models and test errors with ai_rate_limited show the api copy`; `layout-ai.test.ts` ROUTE_CODES includes `ai_rate_limited` (maps to a key other than unknown, non-empty copy); `ai-dialog.test.ts` SIMPLE map includes `ai_rate_limited: "rate_limited"`. |
| 6 | All checks pass. | `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test`, `pnpm test:db`, `pnpm migrate:smoke`, `pnpm schema:check`, `pnpm build`. |

## Ming verification after merge
- After deploy: `pnpm migrate` (migrate container) applied `20261213140000_ai_call_log.sql` on the shared Postgres.
- Optional smoke on production: in Settings → AI press "Test connection" 11 times within a minute; the 11th shows the
  rate-limit message. Server logs show `ai_key_probe` lines for typed-key calls with no key in them.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261213140000_ai_call_log.sql` | New table `ai_call_log` + index (see Data model) | DB-backed models/test/size counter (decision 1) | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | One entry for the new migration (after the `ai_layout_runs` entry, line ~367-376) incl. purge and rollback note | Migration docs convention | No (medium) |
| `scripts/schema-check.mjs` | "1 later run applies ai_call_log" next to line 376-379; columns/types, `ai_call_log_pkey`, `ai_call_log_op_check` (bad op rejected), index `ai_call_log_org_op_created_idx`, following the `ai_layout_runs` block at lines 5077-5320 | `pnpm schema:check` covers every table | No |
| `src/server/ai/limits.ts` (new) | `import "server-only"`; constants; `takeAiCall`, `checkAiGenerate`, `retryAfterS`, `aiRateLimited` (see Approach) | The limiter (ticket: "a new `src/server/ai/limits.ts`") | No |
| `src/server/ai/limits.test.ts` (new) | Unit tests with a fake db | Ticket test plan "Unit" | No (low) |
| `src/server/ai/limits.db.test.ts` (new) | DB tests | Ticket test plan "DB" | No (low) |
| `src/app/api/org/ai-settings/models/route.ts` | After validation (line 24): `getPool()` (null → 503), probe log if typed key, `takeAiCall(pool, scope, "models")` → 429; then `resolveAiKey(..., { getDb: () => pool })` | Limit + log | No |
| `src/app/api/org/ai-settings/test/route.ts` | Same after line 25 with op `"test"` | Limit + log | No |
| `src/app/api/rooms/[id]/layout/ai/size/route.ts` | POST only: after `getPool()` (line 33-34), `takeAiCall(pool, scope, "size")` → 429, before `suggestRoomSize`. PUT unchanged | Limit before `readAiCredential` | No |
| `src/app/api/rooms/[id]/layout/ai/generate/route.ts` | After `getPool()` (line 29-30), `checkAiGenerate(pool, scope)` → 429, before `generateRoomLayout` | Limit before `readAiCredential` | No |
| `src/app/api/org/ai-settings/models/route.test.ts` | Mock `@/server/ai/limits` (default ok); new 429 / log / order cases; line 157 case: typed key + no pool is now 503 | Route tests | No (low) |
| `src/app/api/org/ai-settings/test/route.test.ts` | Same; line 168-190 no-pool case adjusted | Route tests | No (low) |
| `src/app/api/rooms/[id]/layout/ai/size/size-routes.test.ts` | Mock limits; 429 case; PUT never consults the limiter | Route tests | No (low) |
| `src/app/api/rooms/[id]/layout/ai/generate/generate-route.test.ts` | Mock limits; 429 case | Route tests | No (low) |
| `src/lib/api/error.ts` | Add `"ai_rate_limited"` to `API_ERROR_CODES` after `"ai_run_in_progress"` (line 169) | New code | No |
| `src/ui/copy/api.ts` | `ai_rate_limited` in `apiCopy.errors` after line 183 | Copy (typecheck requires it) | No |
| `src/lib/layout-editor/ai-dialog.ts` | `"rate_limited"` in `AI_ERROR_KEYS` (line 17-41); `ai_rate_limited: "rate_limited"` in `SIMPLE` (line 187-205); not reloadable | Dialog error path | No |
| `src/ui/copy/layout-ai.ts` | `errors.rate_limited` (line 101-126) | Dialog copy (`satisfies Record<AiErrorKey,string>`) | No |
| `src/ui/copy/layout-ai.test.ts` | Add `"ai_rate_limited"` to `ROUTE_CODES` | Dialog mapping test | No (low) |
| `src/lib/layout-editor/ai-dialog.test.ts` | Add `ai_rate_limited: "rate_limited"` to the mapping table (line ~382) | Dialog mapping test | No (low) |
| `src/ui/ai-settings/AiSettingsView.test.tsx` | Case: models `errorCode`/test `code` = `ai_rate_limited` renders `apiErrorMessage("ai_rate_limited")` | Settings → AI message | No (low) |
| `src/lib/api/fetch.test.ts` | Case: 429 is returned as-is, fetcher called once | AC 4 | No (low) |

Not touched: `src/server/http/respond.ts` (High path; the 429 helper lives in `limits.ts`), `src/server/layout-ai/*`
(lease and services unchanged), `src/lib/api/fetch.ts`, `layout-ai-api.ts`, `ai-settings-api.ts` (they already pass
the code through), `.env.example` (limits are constants, D201 fixes them; R3 is about config/secrets).

## Data model / migration
`db/migrations/20261213140000_ai_call_log.sql`, expand-only, header comment in the style of
`20261211170000_ai_layout_runs.sql` (SIM-205, D201; previous image ignores the table; no FK, no seed; rows older than
1 day are purged by the insert path):
```sql
set local lock_timeout = '5s';
create table ai_call_log (
  org_id uuid not null,
  id uuid not null default gen_random_uuid(),
  op text not null,
  created_at timestamptz not null default now(),
  constraint ai_call_log_pkey primary key (org_id, id),
  constraint ai_call_log_op_check check (op in ('models', 'test', 'size'))
);
create index ai_call_log_org_op_created_idx on ai_call_log (org_id, op, created_at);
```
- R6: `org_id not null`, PK and index start with `org_id`. No actor or key data stored.
- Rollback: none (forward-only); previous image ignores the table; a later migration may drop it (no data worth keeping).
- No index added to `ai_layout_runs`: at most ~50 `layout` rows per org per day; the existing
  `(org_id, room_id, created_at desc, id desc)` index plus an org filter is enough (consult).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/org/ai-settings/models` | unchanged | unchanged | + 429 `ai_rate_limited` (`Retry-After`, `Cache-Control: no-store`); typed key + no DB now 503 `unavailable` | Admin (unchanged) |
| POST | `/api/org/ai-settings/test` | unchanged | unchanged | + 429 `ai_rate_limited`; typed key + no DB now 503 | Admin |
| POST | `/api/rooms/[id]/layout/ai/size` | unchanged | unchanged | + 429 `ai_rate_limited` | Admin |
| POST | `/api/rooms/[id]/layout/ai/generate` | unchanged | unchanged | + 429 `ai_rate_limited` | Admin |

429 body is the standard `{ error: { code: "ai_rate_limited" } }` (no extra fields; `ApiErrorBody` unchanged).
Limits: models + test share one bucket of 10 per 60 s per org; size 30 per 3600 s per org; generate: refused when the
org has ≥ 2 live leases (checked first), else when it has ≥ 50 `layout` runs in the last 24 h. `PUT .../size` is not
limited (no provider call).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/server/ai/limits.test.ts` › retryAfterS: ceil, clamp to 1, window minus age | Retry-After math (fake "clock" = injected row ages) |
| `limits.test.ts` › aiRateLimited: 429, `{error:{code:"ai_rate_limited"}}`, integer `Retry-After`, no-store | 429 shape, AC 4 |
| `limits.test.ts` › takeAiCall with a fake db: under cap inserts and returns ok; at cap returns retryAfterS and inserts nothing; models and test share a bucket, size does not; every query carries the scope's org as $1 | Bucket logic, per-org binding |
| `limits.test.ts` › checkAiGenerate with a fake db: concurrent checked before daily; Retry-After from lease expiry vs from run age | Order |
| `src/server/ai/limits.db.test.ts` › 10 probe calls pass, the 11th is refused with 1 ≤ Retry-After ≤ 60; a refused call writes no row | Window, AC 1 |
| `limits.db.test.ts` › rows older than the window (backdated `created_at`) do not count | Window expiry |
| `limits.db.test.ts` › 30 size calls pass, the 31st is refused; probe rows do not count for size | Size bucket |
| `limits.db.test.ts` › org A at the probe / size limit, org B still allowed | AC 2 (R6) |
| `limits.db.test.ts` › 12 parallel takeAiCall on one org: exactly 10 succeed | Strictness (advisory lock) |
| `limits.db.test.ts` › accepted insert purges this org's rows older than 1 day, not another org's | Purge |
| `limits.db.test.ts` › generate daily: 50 `step='layout'` rows in 24 h → refused; `step='size'` rows, rows older than 24 h and other orgs' rows ignored; Retry-After ≈ time until the oldest counted row turns 24 h | AC 3 |
| `limits.db.test.ts` › generate concurrent: 2 live leases → refused, Retry-After ≤ 90; an expired lease does not count; other org's leases ignored | AC 3 |
| `models/route.test.ts` › limiter refused → 429 ai_rate_limited + Retry-After, readAiCredential and createAiProvider not called | AC 1 |
| `models/route.test.ts` › invalid body → 400/422 before the limiter is called; non-Admin → 403 from withAuth, limiter not called | Order, R7 |
| `models/route.test.ts` › typed key logs `{event:"ai_key_probe",org:"o1",op:"models"}` (also when refused); stored-key call logs nothing; key absent from every console call | Log line |
| `test/route.test.ts` › same three cases with op `test` | AC 1, log |
| `size-routes.test.ts` › limiter refused → 429, `suggestRoomSize` not called; non-uuid id still 404 before the limiter; PUT never calls the limiter | AC 1 |
| `generate-route.test.ts` › limiter refused → 429, `generateRoomLayout` not called; 400 body before the limiter | AC 1 |
| `src/lib/api/fetch.test.ts` › a 429 ai_rate_limited response is returned once with no re-send | AC 4 |
| `src/ui/copy/layout-ai.test.ts` (ROUTE_CODES + `ai_rate_limited`), `src/lib/layout-editor/ai-dialog.test.ts` (mapping) | AC 5 dialog |
| `src/ui/ai-settings/AiSettingsView.test.tsx` › ai_rate_limited in models fallback and test error shows the api copy | AC 5 settings |
| `scripts/schema-check.mjs` additions | Real schema |

## Approach
1. Migration + README entry + schema-check additions (R2: expand-only, new table only).
2. `src/server/ai/limits.ts` (layer server → server, lib; R1):
   - `export const AI_LIMITS = { probe: { max: 10, windowS: 60 }, size: { max: 30, windowS: 3600 }, generateDaily:
     { max: 50, windowS: 86_400 }, generateConcurrent: 2 } as const;` `type AiCallOp = "models" | "test" | "size"`;
     buckets: `models`/`test` → probe (`op in ('models','test')`), `size` → size.
   - `export type AiLimit = { ok: true } | { ok: false; retryAfterS: number }`.
   - `retryAfterS(windowS, ageS)` (pure): `Math.max(1, Math.ceil(windowS - ageS))`.
   - `takeAiCall(pool: TxPool, scope, op)`: `withTx` (`src/server/db/tx.ts`); first
     `select pg_advisory_xact_lock(hashtextextended('simap.ai_calls:' || o.org_id::text || ':' || $2, 0)) from (select
     $1::uuid as org_id) o where o.org_id = $1::uuid` with the bucket name; then count rows of the bucket with
     `created_at > now() - make_interval(secs => $w)` and the age in seconds (`extract(epoch from now() - created_at)`)
     of the row at 0-based position `count - max` in ascending `created_at` order; at/over cap → return refused (no
     write); else insert `(org_id, op)` and `delete from ai_call_log where org_id = $1 and created_at < now() - interval
     '1 day'`. All via `orgQuery` (R6). DB clock only.
   - `checkAiGenerate(db, scope)`: read-only, no transaction. (a) live leases: `count(*)`, `min(expires_at)` where
     `org_id = $1 and expires_at > now()`; ≥ 2 → refused, `retryAfterS = max(1, ceil(epoch(min(expires_at) - now())))`.
     (b) `ai_layout_runs where org_id = $1 and step = 'layout' and created_at > now() - interval '24 hours'`; ≥ 50 →
     refused with `retryAfterS(86_400, age of row at position count - 50)`.
   - `aiRateLimited(retryAfterS)`: `apiError(429, "ai_rate_limited")` then
     `res.headers.set("Retry-After", String(retryAfterS))`, as in `src/app/api/rooms/[id]/emote/route.ts:25-26`.
   - No module state (holds across instances; AC 3).
3. Routes (order: `withAuth` → id check → body read → validate → `getPool()` → [probe log] → limiter → existing work).
   The limiter returns only ok or 429, so R7 holds (all 401/403 stay in `withAuth`). A thrown DB error falls to
   `withAuth`'s 500 `internal` (`src/server/http/with-auth.ts:115-122`), fail closed.
4. Error code + copy: `src/lib/api/error.ts`, `src/ui/copy/api.ts`
   (`ai_rate_limited: "This organization has reached its limit for AI requests. Try again later."`), dialog key
   `rate_limited` in `ai-dialog.ts` + `layout-ai.ts` (same wording). Settings → AI already renders
   `apiErrorMessage(code)` for models (`AiSettingsView.tsx:103`) and test (`:216`); the dialog maps through `aiErrorFor`.
   No client retry (D201: over the limit is a message); no Retry-After display (not required by the ticket).
5. Tests as listed; run all checks.

Rules: R1 (limits.ts is server, routes are the only callers), R2 (forward-only expand migration), R3 (no env, no
secrets; log carries org id and op only), R4 (no lease or service change), R5 (tests above), R6 (`org_id` column,
`orgQuery` everywhere, per-org buckets), R7 (429 only, after `withAuth`, before any side effect; the `ai_call_log`
insert is the limiter's own write and happens only on the allowed path, never followed by a 401/403).

## Specialist input used
`consult-api-platform-engineer.md`:
- Adopted: placement in the route after validation and `getPool`, before `resolveAiKey` / service (Rec. 1); DB table
  `ai_call_log` for models/test/size (Rec. 2, Q1); concurrent from live leases, daily from `ai_layout_runs step=layout`
  rolling 24 h (Rec. 2, Q2); count every accepted attempt incl. failures and `ai_prompt_invalid` (Rec. 3, Q3); record
  before the provider call; models+test share one bucket; minimal 429 body read via code (Rec. 4); constants not env;
  `SIMPLE` map + new `AiErrorKey` (Rec. 5); `console.error` JSON log (Rec. 6); tests list (Tests).
- Adopted with a choice: advisory lock for models/test/size (strict); generate left soft with the bounded-overshoot
  argument (Q4). Probe log emitted before the limiter (Rec. 6 allowed either).
- Rejected: optional `limit`/`retryAfterS` body fields (consult recommends against too); client wait display via
  `waitText` (optional, not in ticket scope); lease `step` column (changes the lease, out of scope); new
  `ai_layout_runs` index (not needed at this volume). Q5 (instance count) is moot with the DB counter.

## Assumptions
- Hotspot with SIM-119.6c (same batch): it adds `ai_image_unsupported` to `src/lib/api/error.ts`, `src/ui/copy/api.ts`
  (and `src/lib/ai/failure.ts`, which this plan does not touch). Both append after `ai_run_in_progress`, so expect a
  trivial conflict there: keep both entries. If SIM-119.6c also maps its code in `ai-dialog.ts` / `layout-ai.ts` /
  `layout-ai.test.ts`, same trivial conflict.
- Hotspot with SIM-119.6 (same batch): it also adds a migration and likely edits `db/migrations/README.md` and
  `scripts/schema-check.mjs` ("later run applies ..." list and catalogue checks). Expect append conflicts; keep both.
  This plan uses `20261213140000_ai_call_log.sql`. The two migrations touch different tables, so their order does not
  matter, but whichever merges second must keep a timestamp later than every migration already on `main` (rename
  before merge if needed, never after it is applied).
- `test:db` applies all migrations to its throwaway database (as for `lease.db.test.ts`), so the new table exists there.
- Per-org (not per-user) limits mean one Admin can use up the org's budget for the others; intended by D201.
- `ai_call_log` is org data under R6 but not prompt-bearing; a 1-day purge is enough (the probe log line is the long
  record, in server logs).
- `now()` inside the `takeAiCall` transaction is the transaction start; waiting on the advisory lock makes the window
  edge slightly earlier, which only errs on the strict side.

## Blocking questions
None. (Decisions 1-10 above are defaults Ming can change in the approval round; the main one is decision 1, the new
table, which is the High-path reason for the gate.)

## Split proposal
None. Estimated ~250 lines of product code plus tests, migration and schema-check.
