## Attempt 1 — 2026-12-11
Verdict: PASS

Reviewed `git diff origin/main...HEAD` at head 35a7b26b (21 files, +2141/-53).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0.
- `pnpm typecheck` — exit 0. `pnpm check:layers` — "check-layers: 2249 files, no violations".
- `pnpm test` — exit 0; "Test Files 885 passed | 1 skipped (886)", "Tests 9138 passed | 7 skipped (9145)".
- `pnpm build` — exit 0; route `ƒ /api/rooms/[id]/layout/ai/generate` listed.
- `DATABASE_URL=postgres://simap:simap@127.0.0.1:5432/simap pnpm test:db` — exit 0; "Test Files 75 passed (75)",
  "Tests 1182 passed (1182)" (75 = every `*.db.test.ts`, including the new `generate.db.test.ts`).
- The numbers match impl-log.md Attempt 1.

### Acceptance criteria
- [x] 1 (AC3) clean plan → 200, rules pass, one ok run — `generate.test.ts:200` (layout run through `checkLayoutRulesSpec`, `recordLayoutRun` once with step layout / outcome ok / summary); `generate.db.test.ts:164` (one run row, one `ai_layout.generated` audit row with `entity_id` = run id).
- [x] 2 repair up to 2 times, drops with warnings — `generate.test.ts:259`, `:273`; loop bounded by `AI_REPAIR_LIMIT` in `repairStep` (`src/lib/layout-ai/repair.ts:99`), so `repairs as 0|1|2` at `generate.ts:221` is safe.
- [x] 3 (D191) too few desks → `unplacedSeatIds` + `too_few_desks` — `generate.test.ts:284`.
- [x] 4 deadline — `generate.test.ts:305`, `:313`, `:323`; code `generate.ts:64`, `:113` (`timeoutMs = min(CALL_CAP_MS, remaining())`), `:176` (no call under `MIN_CALL_MS`).
- [x] 5 repair failure / renew false degrade — `generate.test.ts:329`, `:340`, `:347`; code `generate.ts:176-193`; result from `finishRepair(state)` on the state that holds the last good compile (`generate.ts:197-198`).
- [x] 6 round-0 failures — `generate.test.ts:356` (each `AiFailureCode` → `aiFailureStatus`), `:363` (502, `field:root`).
- [x] 7 `{enums:false}` fallback rules — `generate.test.ts:371`, `:383`, `:393`, `:399`, `:408`; code `generate.ts:146-156` (only round 0, `bad_request`, not aborted, ≥ 20 s, after a successful renew; `enums` stays false for repairs).
- [x] 8 run-id check → 422 before lease/provider; 400 for malformed body — `generate.test.ts:148`; `generate.db.test.ts:131` (other org/room/actor, prompt_invalid, layout run, 25 h old → null); query `runs.ts:127-140` (org, room, actor, step, outcome, DB clock); `layout-ai-run.test.ts` body cases; route `generate-route.test.ts:78`.
- [x] 9 (AC4) occupied / lease held / below min grid / not configured → no call, no run — `generate.test.ts:137`, `:164`, `:173-187`, `:189`; `generate.db.test.ts:209`; route `min` body at `route.ts:40-42`, tested in `generate-route.test.ts:99`.
- [x] 10 abort records `provider_error`/`client_aborted`, recorder gets no signal, lease released — `generate.test.ts:418`, `:433`, `:442`; code `generate.ts:117-136` (signal only read, never passed to `recordLayoutRun`), `:175`, `:183`, `:199`, `:226-228`.
- [x] 11 (AC5) one run + one audit row in one tx; lease released on every path incl. throwing recorder — `runs.ts:84-120` (one `withTx`), `generate.db.test.ts:221` (audit failure → no run row), `generate.test.ts:456`; `finally` at `generate.ts:226`.
- [x] 12 stale guard — `runs.ts:98` (`for share` lock, org- and room-scoped), `:102-105`, stale run recorded as `provider_error`/`layout_stale`; `generate.db.test.ts:191` (PUT stand-in mid-run → 409, refused audit with `meta.code = layout_stale`, no lease left); `generate.test.ts:449`.
- [x] 13 (ticket AC2) nothing written to rooms/seats/fixtures — `generate.db.test.ts:118-128` snapshot (version, `updated_at`, grid, floor zones, full seat and fixture rows) equal before/after at `:188`.
- [x] 14 (ticket AC3) no transaction across a provider call — code reading: `loadAiRoomContext` closes its `withTx` before the lease (`context.ts:45`); lease acquire/renew/release are single autocommit statements (`lease.ts:13-74`); `recordLayoutRun` opens its tx only after the last call (`generate.ts:213`); test `generate.test.ts:462`.
- [x] 15 (ticket AC4, R7) 401/403 only from `withAuth` — `route.ts:21-46` (`tier: "admin"`), `GenerateRefusal` union `generate.ts:28-37` has only 404/409/422/502; `generate-route.test.ts:52`, `:56`, `:99`.
- [x] 16 no key/prompt/tried in logs, audit, bodies — `generate.test.ts:470` (sentinels); `generate.db.test.ts:180-184` (audit meta has no prompt, tried or summary); `prompts.test.ts:71`, `:88`; `generate.ts` has no `console.*`; audit `meta.code` only carries simap-made codes (`deadline`, `repair_failed:<AiFailureCode|ai_bad_output>`, `field:<fixed validator name>`, `client_aborted`, `layout_stale`).
- [x] 17 lib reader — `api.test.ts:71`, `:77`; route 200 body read back in `generate-route.test.ts:99`.
- [x] 18 checks green — see Checks.

Ming verification after merge (not verified here, carry in the PR): M-193 production proxy read timeout (lower `T_TOTAL_MS` if under 130 s); with real keys of both providers once SIM-119.5 ships, "Generate" gives a draft and "Another option" a different draft.

### Scope
Every changed file is in the plan's file list. `src/lib/api/error.ts` (planned) was not touched because SIM-119.4c already added `min?`, as the plan allowed. No High path changed.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: `generate.ts:1` starts with `import "server-only"`; route imports server + lib only; lib changes pure; check:layers clean.
- R2: no schema change.
- R3: no new env; key stays inside the port; prompt only in the run row; no log line added.
- R6: `readSizeRunPrompt`, `recordLayoutRun` and the lease calls go through `orgQuery` with the token org (`runs.ts:98`, `:135-138`).
- R7: see AC 15; after the lease only 200/409/422/502 (500 only from a thrown recorder, as the size route).
- R4/R5: in plan; new logic has unit and DB tests.

### Blockers from review agents
None from this reviewer's side (the orchestrator copies 🔴 findings from `review-security.md`, if any).

### Nits (do not block)
- `src/lib/layout-ai/api.ts:80` — `WARNING_CODES` repeats the `AiWarning["code"]` union (`types.ts:133`) as `readonly string[]`; `satisfies readonly AiWarning["code"][]` (or deriving both from one const) would keep them from drifting.
- `src/server/layout-ai/generate.test.ts:462` — the "no client checked out" test cannot fail as written, since context, lease and runs are all mocked and nothing calls `pool.connect`; the guarantee comes from the code structure (AC 14), not this test.
- `src/server/layout-ai/generate.ts:176` — when `renewLease` returns false the lease is already lost, but the run still finishes as `ok`/`deadline` with no lease held; this is the planned behaviour (AC 5) and the window is one recording transaction.

### Follow-ups (out of scope)
- M-193: adjust `T_TOTAL_MS` once the production proxy timeout is known.

## Addendum (orchestrator, 2026-12-11): post-PASS polish 156e8686
- Security 🟢1 applied:
  - the call timeout is clamped to at least 1 ms;
  - round 0 is refused as `provider_error`/`deadline` when less than the minimum call time is left;
  - a throw after the lease is taken (provider call, renew) now leaves a best-effort `provider_error`/`internal` run row before rethrowing; the lease is still released in `finally`.
- 3 new unit tests.
- Reviewer nit 1: `WARNING_CODES` `satisfies` `AiWarning["code"]`, so drift is a type error.
- Security 🟢2 (up to 4 calls with the enums fallback) matches the approved plan (AC 7). 🟢3 (`tried` not stored) matches D194. The per-org limiter and `lease_lost` are follow-ups.
- Checks re-run by the implementer: format:check, typecheck, check:layers, test (9141 passed), build and test:db (1182 passed) are all green. The verdict stays PASS.
