# Consult — api-platform-engineer — SIM-119.7b

**Findings**
- `generateRoomLayout` calls `readSizeRunPrompt` with `roomId`, actor, `step='size'`, `outcome='ok'` and a 24 h limit. `ai_layout_runs.room_id` has no FK. So a run recorded against the reserved id already works for generate once the room exists. Generate needs no change, only a test (create, then generate with the same run id).
- `createRoom` (`src/server/rooms/rooms.ts:100`) takes no id and has no grid or image path. `setPlanImage` (`src/server/layout/plan-image.ts:33`) uses its own `withTx`, locks the room `for share`, and writes `room.plan_image_set`. For atomicity, split both into tx-level helpers that take a client: `insertRoomTx(c, {id?})` and `putPlanImageTx(c, …)`. The existing wrappers then call these.

**Request contract**
- Same transport as plan-suggest, so the 7b route reuses its parser and the `plan-image.ts` strip step. Fields: `runId`, `roomId`, `code`, `name`, `floor`, `description`, `w`, `h`, plus the image.
- Pass `{code, name, floor, description}` to `validateRoomCreate`. Validate `w` and `h` against D116 in `src/lib/validate/`, with a new `validateFromPlan` wrapper.
- Compute the sha256 of the stripped bytes. It must equal the run's stored image sha256, so the run must keep that hash. Confirm that SIM-119.7 stores it, for example in the audit meta or a run column. Otherwise the plan needs a place for it, and a migration is out of scope.

**Order and error codes**
1. The auth wrapper handles 401/403 (R7).
2. Parse the body, then field and size validation, then image decode and strip, then the sha check. A bad field returns 400 `invalid_request`. A bad image returns whatever phase 2 returns.
3. Run checks. These return 422 `ai_run_invalid` for every cause (missing, foreign org, other actor, over 60 min, `step`/`outcome` wrong, id mismatch, sha mismatch). The run lookup is one query on DB time (`now() - interval '60 minutes'`) with no oracle.
4. Open the transaction.
5. Idempotent check: if a room with `roomId` exists in the org and an audit `room.create` row carries `meta.runId = runId`, return 200 with the room and write nothing.
6. Insert the room, grid size and image v1, then the audits.
7. A unique violation on `rooms_org_code_key` returns 409 `room_code_taken`. A violation on the primary key means a concurrent twin, so re-read and return 200.

**How "unused" is detected**
- Room id exists: this alone is wrong, because deleting the room would make the run reusable. Use the audit row `room.create` with `meta.runId` (audit is kept indefinitely, D38) as the source of truth for "used".
- If the room still exists, return 200 (repeat). If it was deleted, return 422.
- Serialize concurrent confirms with `pg_advisory_xact_lock(hashtext(runId))` after BEGIN, before step 5.
- The run lookup runs outside the tx. Re-check inside it, or run it after the lock.

**Transaction contents**
- Room insert with the explicit id, and grid `w`/`h` set in the same insert. Mirror the columns `updateRoom` or the size path sets, including `layout_version`.
- `room_plan_image` v1, then `room.create` with meta `source: "floor_plan"`, `runId`, `w`, `h` and `kept: {code, name, size}`, then `room.plan_image_set`.
- `kept` means unchanged from the suggestion. Compare against the run's suggestion, which must be stored, or the client must send flags. Settle this before planning.

**DB tests**
- Atomic success: room, size, image v1, 2 audit rows with the right meta.
- A forced failure on the image or audit insert leaves no room.
- Run expired (61 min), run reused, other actor, other org, wrong `roomId`, wrong `step`, non-ok outcome, sha mismatch: each gives 422 with zero rows.
- Code taken gives 409 and no image.
- Repeat gives 200, the same room and no extra rows.
- Repeat after the room is deleted gives 422.
- Two concurrent confirms leave one room.
- Generate with the run id succeeds for the new room.
