## Attempt 1 — 2026-12-11
Verdict: PASS

Scope reviewed: slice A as kept by the plan's fallback (migration, lease, run recording, room context,
`LayoutAi.suggestSize`, size prompt, `POST /api/rooms/[id]/layout/ai/size`). The PUT size save (plan AC3) moved to
SIM-119.4c under the plan's own fallback (plan l.386-387, l.537-538); slice B (generate) is SIM-119.4b.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (2334 files)
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2219 files, no violations"
- `pnpm test` — exit 0; Test Files 873 passed | 1 skipped (874); Tests 8930 passed | 7 skipped (8937)
- `pnpm build` — exit 0
- `pnpm migrate:smoke` (local DB) — exit 0, "migrate smoke ok"
- `pnpm schema:check` (local DB) — exit 0, "schema check ok"; 30 `pass: 42 …` lines plus "pass: 1 later run applies ai_layout_runs"
- `pnpm test:db` (local DB) — exit 0; Test Files 73 passed (73); Tests 1165 passed (1165). 73 = 71 on origin/main + the 2 new files.
- (`pnpm migrate` against the shared local `simap` database fails with "applied migration 20261211130000 is missing
  locally": the local DB holds a migration from an old SIM-119.1 worktree name. Local environment only; smoke, schema
  check and test:db use throwaway databases and pass.)

### Acceptance criteria
- [x] 1 (AC1) invalid prompt → 422 `ai_prompt_invalid` + reason + runId, one `prompt_invalid` run, one `ai_layout.refused` audit row, nothing else changed — evidence: `src/server/layout-ai/size.test.ts:112`; `src/server/layout-ai/layout-ai.db.test.ts:66` (run row, audit entity_id = run id, `rooms.layout_version/updated_at` unchanged, no lease row left); code `src/server/layout-ai/size.ts:95-99`, route body `src/app/api/rooms/[id]/layout/ai/size/route.ts:32-34`.
- [x] 2 (AC2) valid prompt → 200 size suggestion with room minimum and version — evidence: `size.test.ts:131`; `layout-ai.db.test.ts:107`; `src/lib/layout-ai/size-fit.test.ts` (clamp, `AI_MIN_GRID` pinned against `roomFrame`).
- [ ] 3 (AC2) confirm saves the size / 409 `layout_out_of_bounds` — moved to SIM-119.4c by the plan's fallback (impl-log "Deviations"). Accepted; ticket AC "confirming saves the size" stays open there.
- [x] 4 (AC4) occupied room → 409 `room_occupied` before lease or provider call — evidence: `size.test.ts:94`; `layout-ai.db.test.ts:158` (no lease row, no run row, no provider call); order in `size.ts:48-57`.
- [x] 5 (AC4) concurrent run → 409 `ai_run_in_progress`; expired lease taken over; late release keeps a newer lease — evidence: `lease.db.test.ts:37` (4 parallel acquires from pool clients, exactly one wins), `:46`, `:60`, `:77` (org B cannot hold/renew/release org A's lease); `size.test.ts:103`.
- [x] 6 (AC5) run + audit in one transaction; lease released on every path — evidence: `layout-ai.db.test.ts:192` (audit insert forced to fail → no run row); `src/server/layout-ai/runs.ts:34-73` (one `withTx`); `size.test.ts:206` (release on ok, prompt_invalid, provider_error, bad_output and thrown `recordRun`; `finally` at `size.ts:121-123`).
- [x] 7 (AC5, R3) no key / prompt in logs, audit meta or error bodies — evidence: `size.test.ts:248` (sentinel key and prompt absent from console, response, recordRun input); `layout-ai.db.test.ts:107` (exact meta keys `model, outcome, provider, room, run, step`; prompt not in any `audit_log.meta`); `withAuth` logs only `{event, code}` on unhandled errors (`src/server/http/with-auth.ts:115-121`), so a pg error detail containing the prompt is not logged.
- [x] 8 (AC5, R7) no 401/403 after the auth wrapper; provider failures 422/502 — evidence: `size-routes.test.ts:49` (WITH_AUTH_MARK), `:55` (Manager → 403 from withAuth, service not called), `:84` (every service result incl. all `AI_FAILURE_CODES` mapped, never 401/403, `no-store`); `aiFailureStatus` returns only 422|502 (`src/lib/ai/failure.ts`); `SizeRefusal` type (`size.ts:18-22`) allows only 404/409/422/502, and 404 is returned before the lease.
- [x] 9 no transaction or checked-out client across the provider call — evidence: `size.test.ts:187` (counting fake pool, `during === 0`, `open === 0`); code: context read in its own `withTx` (`context.ts:45`), lease is one autocommit `pool.query` (`lease.ts:20-33`), `recordRun` after the call.
- [x] 10 lib DTO reader — evidence: `src/lib/layout-ai/api.test.ts:16,19,28` (`readAiSizeResponse`; the save reader moved to SIM-119.4c).
- [x] 11 portable-schema drift test — evidence: `src/lib/layout-ai/portable.test.ts`.
- [x] 12 migration and schema checked — schema:check section 42 (30 passes) and the later-run line; migrate:smoke ok.
- [x] 13 checks green — see Checks.

### Focus items
- R2 migration `db/migrations/20261211170000_ai_layout_runs.sql`: expand-only (two `create table`, one `create index`; no existing object touched); sorts after the newest file on origin/main `20261211160000_org_ai_settings.sql` (origin/main = remote main `c0d4a25c`, checked with `git ls-remote`); every check and key named; no FK on `room_id`/`actor_sub`, explained in the header (l.5-6); `set local lock_timeout = '5s'`; README entry `db/migrations/README.md:367-376`. The rename from the plan's `…140000` is required (it would sort before merged migrations) — deviation accepted. Schema-check section 42 instead of 41 (40/41 taken on main) — accepted.
- Lease (`src/server/layout-ai/lease.ts`): atomic single-statement upsert with `on conflict … do update … where expires_at <= now()` (l.24-31); expiry, renew and takeover use DB `now()` only; release and renew match `lease_id` (l.48, l.67). Release is best effort and logs only `{event:"ai_lease_release_failed"}`.
- Run + audit: one short `withTx` after the call (`runs.ts:34-73`); `reason`/`summary` trimmed and cut to 200 code points; blank refusal reason → "no reason given"; audit meta gets `code` only when `reasonIsCode` (simap codes: provider failure code, `client_aborted`, `field:<x>`), never the model's text (`runs.ts:68`, `size.ts:79,84-89,97`). The model's reason in the 422 body is cleaned by `parseSizeSuggestion` → `cleanText` (control chars removed, NFC, ≤ 200). `reasonIsCode` (impl-log deviation) is a sound tightening.
- R6: every query goes through `orgQuery` with `org_id = $1` from the token scope (lease, runs insert via the subselect form, context seat query `context.ts:49-57`, `readLayoutRows` `org_id = $1 and id = $2`, `writeAudit`). Foreign room → 404 before lease (`layout-ai.db.test.ts:175`).
- R1: route imports server + lib; new server files start with `import "server-only"`; lib files pure; check:layers clean.
- Copy: `ai_not_configured`, `ai_prompt_invalid`, `room_occupied`, `ai_run_in_progress` in `src/ui/copy/api.ts:178-181` (`satisfies Record<ApiErrorCode, string>` enforces it). `ai_not_configured` was not on main — adding it follows the plan ("only if not present").
- Spec §4 `AiLayoutLease` row present (`docs/spec-v1.md:150`, commit a30680f6 by the orchestrator, D191).
- Other deviations: `field` on the 400 body built in the route (plan contract; avoids the High path `respond.ts`) — accepted. No `types.ts` change because SIM-119.2 already merged `reason?` — accepted.

### Issues
None.

### Rules (CLAUDE.md)
No violations found (R1, R2, R3, R4, R5, R6, R7 checked; only High path touched is `db/migrations/**`, named in the approved plan).

### Blockers from review agents
None.

### Nits (do not block)
- 💭 impl-log says test:db "Test Files 74 passed"; my run shows 73 (71 on main + 2 new) with the same 1165 tests. Clerical only.
- 💭 `size.test.ts:187` fakes `loadAiRoomContext` and `recordRun` (each connects and releases itself), so it proves the service holds no client across the call but not that the real context read releases; the real read uses `withTx`, which releases in `finally`. Fine as is.
- 💭 `readAiSizeResponse` (`src/lib/layout-ai/api.ts:25-30`) does not bound `w`/`h` to 64; the UI only displays them.
- 💭 `renewLease` is unused until SIM-119.4b (tested in `lease.db.test.ts:60`).

### Follow-ups (out of scope)
- SIM-119.4c: PUT size save (`saveRoomSize`, `resizeFloors` + `draft.ts` refactor, `parseAiSizeSaveBody`, `AiSizeSaveResponse` reader, `min?` on `ApiErrorBody`, `room.layout_resize` audit) and ticket AC "confirming saves the size; too small → 409 `layout_out_of_bounds`".
- Ming verification after merge (from plan): after SIM-119.5, with a real key per provider, an off-topic prompt is refused with a reason and a room description gives a size; check the production reverse-proxy read timeout before SIM-119.4b ships.
- Local dev DB note: the shared local `simap` database has `20261211130000` applied from an old SIM-119.1 worktree, so `pnpm migrate` fails locally until that DB is recreated.

## Addendum (orchestrator, 2026-12-11): security 🟢 notes applied in 5c04f9ad
- The catalog brief is neutralised and sits in its own `<<<CATALOG … CATALOG>>>` block. `SIZE_SYSTEM` says the catalog and the description are data. A test shows that a name containing a delimiter cannot close a block.
- `cleanText` strips zero-width, bidi and format characters. Vietnamese diacritics are kept (tested).
- `BODY_MAX = AI_PROMPT_MAX * 4 + 256`, so a 2,000-emoji prompt passes the size cap (tested).
- Checks re-run by the implementer: format:check, typecheck, check:layers, test (8933 passed), build, schema:check and test:db (1165 passed) are all green. The verdict stays PASS.
