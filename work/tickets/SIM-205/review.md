## Attempt 1 — 2026-12-13
Verdict: PASS

### Checks (run by reviewer)
Logs: /tmp/claude-0/s/530852725506/scratchpad/review-SIM-205-*.log (exit codes read directly).
- `pnpm format:check` — exit 0.
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 2281 files, no violations".
- `pnpm test` — exit 0, "Test Files 897 passed | 1 skipped (898)", "Tests 9331 passed | 7 skipped (9338)".
- `pnpm build` — exit 0.
- `pnpm test:db src/server/ai/limits.db.test.ts` x5 — exit 0 each, "Tests 8 passed (8)" each run.
- `pnpm test:db` (full) — exit 0, "Test Files 78 passed (78)", "Tests 1213 passed (1213)".
- `pnpm migrate:smoke` — exit 0, "migrate smoke ok".
- `pnpm schema:check` — exit 0, "schema check ok"; includes "pass: 1 later run applies ai_call_log", "pass: 43 ai_call_log columns and types", "pass: 43 ai_call_log constraint and index names are exact".
- All match impl-log.md Attempt 1.

### Acceptance criteria
- [x] Each of the 4 routes answers 429 `ai_rate_limited` with `Retry-After` at the limit, with no provider call or key read — evidence: limiter sits after `withAuth` + validation + `getPool()` and before `resolveAiKey` / the service: `models/route.ts:26-33`, `test/route.ts` (same order, `takeAiCall(...,"test")` before `resolveAiKey`), `size/route.ts:34-38`, `generate/route.ts:30-34`. Route tests: `models/route.test.ts:222` and `test/route.test.ts:215` (429, `retry-after: 7`, `readAiCredential` / `createAiProvider` not called, for typed and stored key), `size-routes.test.ts:224` (`suggestRoomSize` not called; PUT never calls the limiter), `generate-route.test.ts:162` (`generateRoomLayout` not called). DB: `limits.db.test.ts:45` (11th probe refused, no row written), `:67` (31st size), `:120` (51st daily), `:136` (3rd concurrent).
- [x] Limits are per org (R6) — evidence: every query in `src/server/ai/limits.ts` goes through `orgQuery` (which throws unless the SQL filters `org_id = $1` and binds `scope.orgId` as $1, `org-scope.ts:21-24`); advisory lock key includes the org (`limits.ts:49`); purge is org-scoped (`limits.ts:76`). Tests: `limits.db.test.ts:80` (org A at limit, B allowed), `:104` (purge spares org B), `:120`/`:136` (other org's runs/leases ignored), `limits.test.ts:77`/`:113` ($1 is the org).
- [x] Daily and concurrent generate limits count from `ai_layout_runs` and the lease table, DB clock — evidence: `limits.ts:90` (`ai_layout_leases ... expires_at > now()`, same liveness rule as `lease.ts:29,48`), `limits.ts:102` (`step = 'layout' and created_at > now() - 86400 s`, rolling 24 h per plan decision 4, D201/D202); no module state in `limits.ts`. Tests `limits.db.test.ts:120,136`.
- [x] No 401/403 outside `withAuth` (R7); 429 never triggers `apiFetch` retry — evidence: limiter returns only ok or `aiRateLimited` = `apiError(429, ...)` (`limits.ts:33-36`); thrown DB errors fall to `withAuth`'s 500. The `ai_call_log` insert is the only side effect and happens only on the allowed path, after all auth. Order tests: `models/route.test.ts:237`, `test/route.test.ts:230` (400/422/403 never reach the limiter). `fetch.test.ts` "a 429 ai_rate_limited is returned once, no re-send" (fetch called once).
- [x] UI shows a clear message in Settings → AI and the AI dialog — evidence: `src/ui/copy/api.ts:184`; `ai-dialog.ts:28,198` + `layout-ai.ts:112`; Settings path: `ai-settings-api.ts:41` passes the code, `ai-settings-state.ts:168` → `AiSettingsView.tsx:103` / `:223`; tests `AiSettingsView.test.tsx:118`, `ai-dialog.test.ts` mapping row, `layout-ai.test.ts` ROUTE_CODES.
- [x] All checks pass — see Checks.

Verified specifically as asked:
- Strictness: `takeAiCall` runs lock → count → insert in one `withTx` transaction under `pg_advisory_xact_lock` keyed by org + bucket (`limits.ts:43-79`). Under READ COMMITTED each statement after the lock sees the previous holder's committed row, so the check+insert is serialized per org/bucket. `limits.db.test.ts:91` (12 parallel → exactly 10 ok and 10 rows) passed in all 6 runs; the pool has `max: 5` (`src/server/db/pool.ts:15`), so up to 5 transactions truly overlap and the test would fail without the lock.
- Retry-After math: rows ordered by `created_at asc`; refused when `n >= max`; the row at index `n - max` is the last one that must leave for the count to drop below `max`, so `ceil(window - age)`, min 1 (`limits.ts:28-30,64,107`) is correct. Ages come from `extract(epoch from now() - created_at)` (DB clock). Concurrent: `ceil(min(expires_at) - now())`, min 1 (`limits.ts:90-96`). DB test `:131` checks 86400-3601 ± 2 s.
- Purge: `limits.ts:76`, same transaction as the accepted insert, org-scoped, 1 day > the longest window (3600 s), so it never drops a counted row.
- Migration (R2, High path): `db/migrations/20261213140000_ai_call_log.sql` is expand-only (one new table + index, `set local lock_timeout`), `org_id not null`, PK and index lead with `org_id`; README entry `db/migrations/README.md:377-382` with rollback note; schema-check covers columns, ops check (23514), PK (23505), exact constraint/index names. The timestamp is later than every migration on `origin/main`.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `limits.ts` starts with `import "server-only"`, only routes import it (check:layers green). R2: see migration above. R3: no env, no secrets; `ai_key_probe` log carries `org` and `op` only (route tests assert the key is never logged). R4: every changed file is in the plan's file list. R5: green checks, new logic has unit + DB + route tests. R6/R7: see criteria.

### Blockers from review agents
None.

### Nits (do not block)
- `limits.ts:95` `lease.wait ?? 1`: `wait` is never null when `n >= 2`; the fallback is dead code.
- `limits.ts:18` `Db` type uses `any` rows; a narrower type would match `orgQuery`'s generic.
- `src/lib/api/error.ts` already has an Identity `rate_limited` code next to the new `ai_rate_limited`; the copy is distinct, so fine, just a naming proximity to keep in mind.

### Follow-ups (out of scope)
- Generate concurrency is soft under a race and counts live size leases too (plan decisions 5-6, documented); a strict cap would need the check inside `acquireLease` (lease change).
- Optional: show the `Retry-After` wait in the UI copy.
- Merge note: expect trivial append conflicts with SIM-119.6 / SIM-119.6c in `error.ts`, `api.ts`, `README.md`, `schema-check.mjs`; keep the migration timestamp later than anything already on `main`.

### Ming verification after merge
- `pnpm migrate` applied `20261213140000_ai_call_log.sql` on the shared Postgres.
- Optional: press "Test connection" 11 times within a minute; the 11th shows the rate-limit message; server logs show `ai_key_probe` lines without a key.
