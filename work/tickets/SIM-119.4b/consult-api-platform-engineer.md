# Consult: api-platform-engineer (SIM-119.4b)

Consult report for SIM-119.4b (generate route). I read the ticket, the SIM-119.4 plan `## Slice B contract`, and the merged code in `src/server/layout-ai/{size,lease,runs,context}.ts`, `src/server/ai/{types,layout-ai}.ts`, `src/lib/layout-ai/repair.ts`, `compile.ts` and `src/lib/ai/failure.ts`. I did not open the SIM-119.4 consult or review files or `decisions.md` (D191 is not in the grep hits).

## Findings (deltas from the plan, checked against merged code)

1. **`reason` already exists.** `AiResult` failure is `{ ok:false; code; reason?: AiFailureReason }` in `src/server/ai/types.ts`, and the allowlist includes `bad_request`, `timeout` and `aborted`. The ticket note "needs an optional reason" is already done. Only verify that both adapters populate it on a 400. 4b adds no port change.
2. **`finishRepair` differs from the plan.** The merged `finishRepair(state)` returns `AiLayoutResult | null`, not `{kind:"done"}`. It is null before the first compile. `repairStep` returns `done | repair | bad_output`. `repairStep` has `canRepair:false`, which finishes on the current output without a further model call. Use that on the deadline path. It also means the last model output on a deadline is compiled, not discarded.
3. **`repairStep` bad_output leaves the state unchanged.** Round 0 bad output (`state.last === null`) means `finishRepair` is null. That is the route's 502 `ai_bad_output` with run outcome `bad_output`, reason `field:<f>`, as in size. A later round's bad output gives `finishRepair(state)` non-null, so degrade with `repair_failed:ai_bad_output`.
4. **`runs.ts` fits.** `recordRun` has `step:"layout"` and `reasonIsCode`. For degraded `ok` runs, `reason` is `deadline` or `repair_failed:<code>`, and `reasonIsCode` must be false. Audit `meta.code` is then omitted, so degradation is not visible in audit. See R2 below.
5. **Lease TTL is 90 s with a 60 s per-call cap.** Renew before every provider call, including round 0 (the acquire gives 90 s). With T_TOTAL 120 s, renewing per call is required.
6. **`loadAiRoomContext` runs before the lease.** It gives `layoutVersion`, `room.w/h`, `items`, `seatSets`, `seats`, `occupied` and `min`. `baseVersion` = `ctx.room.layoutVersion`. `grid` = `{w: ctx.room.w, h: ctx.room.h}`.
7. **The perimeter flag for `roomFrame` and `buildCompileContext` is not in the context.** Derive it in one place, from the size-run-saved layout or from visible wall items, as the save path does.

## Recommendations

- **R1. Request parsing.** Add `parseAiGenerateBody` in `src/lib/validate/layout-ai.ts`: `runId` is a uuid, `tried` is a bounded array. A shape error is 400 `validation_failed`, as the size body does. A wrong or foreign `runId` is 422 `ai_prompt_invalid` with no `reason`. A `tried` value that is not an array of strings is 400, not silently dropped.
- **R2. Run lookup (one query).** `select prompt from ai_layout_runs where org_id=$1 and id=$2 and room_id=$3 and actor_sub=$4 and step='size' and outcome='ok' and created_at > now()-interval '24 hours'`. This uses the DB clock and `orgQuery`. Run it after the credential check and before the context. Its failure must not distinguish "foreign" from "missing" (no oracle).
- **R3. Degraded runs and audit.** Add an optional `degraded?: string` that goes into audit meta as a fixed enum (`deadline` or `repair_failed`). Do not add the free reason string. That keeps R3/no-model-text and makes degradation auditable. The code suffix after `repair_failed:` is already a simap code, so it is safe in the `reason` column.
- **R4. Loop shape.**
  - Clock injected as `now: () => number`.
  - Per call, `timeoutMs = min(60_000, T_TOTAL - elapsed)`.
  - Order per round: `renewLease`; if it is false, `req.signal.aborted` or remaining < 20 s, finish.
  - Finish by calling `repairStep(state, lastOutput, {canRepair:false})` only for output not yet compiled; otherwise call `finishRepair`. Track the "last compiled" state explicitly so one output is never compiled twice.
- **R5. `{enums:false}` fallback.** Only for round 0, and only when `!res.ok && res.code==="ai_unavailable" && res.reason==="bad_request"`. Retry once if at least 20 s remain. Do not retry on `timeout`, `aborted` or `rate_limit`. On a repair round, a `bad_request` degrades to `repair_failed`, with no schema fallback. If the fallback was used, the parse and compile path is unchanged. `parsePlan` must still enforce the enums, since the schema no longer does.
- **R6. Abort.** If `req.signal.aborted` after a provider failure, record `provider_error` with reason `client_aborted`, as in size. This is a non-aborting recorder (no signal on DB calls), and the lease release stays in `finally`. After an abort at round ≥ 1 with a compiled result, the plan says degrade `deadline` with outcome `ok`. The response goes nowhere, so a recorded `ok` run is harmless but misleading. Default: if `req.signal.aborted`, record `provider_error`/`client_aborted` even when a compile exists.
- **R7. Error and status map.** Use the same map as size: 404, 409 (`ai_not_configured`, `room_occupied`, `ai_run_in_progress`, `layout_out_of_bounds` with `min`), 422/502 via `aiFailureStatus`, 422 `ai_prompt_invalid`. Add one `GenerateRefusal` type beside `SizeRefusal`. Every refusal after the lease is 409/422/502 only (R7). A `recordRun` failure gives 500 and is not retried (A8).
- **R8. Below-minimum rooms.** Check `ctx.room.w < AI_MIN_GRID.w || ctx.room.h < AI_MIN_GRID.h` before the lease and any provider call, as in the plan.
- **R9. `tried`.** Pass it only in the user message, quoted and delimited as untrusted data. Never put it in `system`, the run row or audit.
- **R10. Response reader.** Add `AiGenerateResponse` and `readAiGenerateResponse` to `src/lib/layout-ai/api.ts`. The reader checks every field, `repairRounds` ∈ {0,1,2} and `degraded` as null or an enum value. Reuse the editor's `AiLayoutResult` validation if it exists, otherwise check array shapes minimally.
- **R11. `repairRounds`.** Report the number of repair provider calls made (0 to 2), not `state.round` at the end. These differ when a repair call fails: `state.round` has already advanced to the number of repairs asked for.
- **R12. Tests.** Add a no-client-checked-out assertion to the new handler test, as size has. Use a fake clock for T_TOTAL, a fake `LayoutAi` returning scripted `AiResult`s, a spy on `renewLease`, and an abort mid-repair case. DB test: generate leaves `layout_version`, `updated_at` and row counts of `rooms`, `seats` and `layout_fixtures` unchanged.

## Risks

- A `Date` or clock call inside `src/lib/**` breaks purity. Keep the clock in the server handler.
- The "last compile" must be the one with the most recent output. If the final repair round's output fails parsing, the earlier compile is the answer, and that is correct under `repair_failed`.
- `maxOutputTokens: 32_000` must be within the port limit (64 000, fine) and the Gemini model cap. An `invalid_model`-style 400 would trigger the `enums:false` fallback and waste one retry. The `bad_request` reason is therefore not specific. Accept this.
- Proxy timeout: T_TOTAL 120 s versus a proxy that may cut earlier (SIM-119.4 Q2 and D191 "proxy timeout − 10 s"). Make `T_TOTAL_MS` a constant with the deadline test injecting it. Do not read env (R3).
- Provider cost: nothing limits calls per admin (D114, no quota). The lease only serializes per room.

## Open questions (default in brackets)

1. Where does the perimeter flag come from for `roomFrame`? [Default: the same derivation the save path and the size run use, in a shared lib function, with a unit test.]
2. Should a degraded `ok` run be audited as `ai_layout.generated`? [Default: yes, with fixed-enum `meta.degraded` (R3 above).]
3. On an abort with a compile available, record `ok` or `provider_error/client_aborted`? [Default: `provider_error`/`client_aborted` (R6).]
4. Is the 24 h window checked in SQL? [Default: yes, DB clock.]
5. `T_TOTAL_MS` from Ming's proxy answer (Q2)? [Default: 120 s, one exported constant.]
