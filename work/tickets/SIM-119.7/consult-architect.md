# Consult — software-architect — SIM-119.7

**Findings**
- `size.ts` currently runs credential → `loadAiRoomContext` (404/occupied) → lease → `suggestSize` → `recordRun`. The route calls `takeAiCall("size")` before it. Size leases count only through `checkAiGenerate`. The size path does not refuse on concurrency itself.
- `ai_layout_runs` has no image columns yet. SIM-119.6d adds them (expand migration). So 7 ships "no migration" only if 6d merges first. That is a hard dependency.
- Spec conflict (spec wins, flag it): §SYS-03 and LAY-08 phase 3 say the suggest audit row's entity id is the reserved room id. `insertRun` writes `entity: "ai_layout_run"` with entityId set to the run id. `roomCode` is required, but a new room has no code.

**Recommendations**
1. **Shared core (6d must plan for this).** 6d should split `size.ts` into a front-end and a core.
   - Core: `runSizeStep(pool, scope, actor, { roomId, roomCode: string|null, prompt, image: PlanImageInput|null, brief, min, newRoom }, signal, deps)`. It covers lease → call → parse → record.
   - `PlanImageInput = { bytes, mime, sha256, width, height }`.
   - 6d front-end: loads the stored image by version and answers 409 `plan_image_changed` before the lease.
   - 7 front-end: `validateStaticImage` (the same strip as `PUT plan-image`) on the raw bytes. Empty-room context: catalog items and seat sets only (no `readLayoutRows`), min 3×4 per spec.
   - Make sure the 6d plan takes an image *input* type, not a version, inside the core.
2. **Reserved id.** `crypto.randomUUID()` inside the server function, after the limiter and before the lease. Never take it from the client. Return it only on success; a refusal returns just `runId`.
3. **Lease.** `acquireLease(pool, scope, reservedId, sub)` works unchanged. The fresh id means no contention, and the live row counts toward "2 at once" exactly like a size lease. Release it in `finally`. Do not add a concurrency refusal; size has none (D202).
4. **Step-1 variant.** Add a `newRoom` flag to the prompt and schema. Keep `code` and `name` as optional free strings in parsing: a bad code must not turn into `bad_output`.
   - Clean them afterwards with the private `code()`/`name()` logic. Export `cleanRoomCode`/`cleanRoomName` from `src/lib/validate/room.ts` so the rule is not duplicated. An invalid value comes back as `""`.
   - `codeTaken`: `select 1 from rooms where org_id = $1 and code = $2` via `orgQuery`, only when the cleaned code is non-empty.
5. **Runs/audit.** Make `roomCode` nullable (omit `room` in meta when null) and add `newRoom?: true`, which goes into meta. Settle the entity-id conflict in the plan. Option: keep entity `ai_layout_run`/run id and add `roomId` to meta, then amend the spec. Or follow the spec literally.
6. **Limiter.** Use `takeAiCall(pool, scope, "size")` (no new op, no migration). Order: auth → body/prompt/image validation (422) → credential (409, so no slot is burned) → limiter (429 with `Retry-After`) → core.
7. **Wire.** JSON with base64 through `readJson`, capped at about 2.8 MB. Nothing new to add, and it matches 7b.

**Risks**
- 7b compares sha256 values, so the strip must be deterministic. Pin it with a unit test: same input bytes give the same sha256.
- Runs that never become rooms pile up like runs of deleted rooms. This is bounded by 30/hour.
- `codeTaken` is a hint and can race. 7b must re-check inside its transaction.
- Model text in code/name (prompt injection) is held back by the validators. The UI must render it as text only.
- Never log the request body, including `readJson` error paths.
- Vision latency means more deadlines (M-193).

**Open questions**
- Audit entity id: which way does Ming want it (spec says reserved room id, code uses run id)?
- Should the suggest response include the clamped `adjusted` flag, as size does?
