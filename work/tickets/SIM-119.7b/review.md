# Review — SIM-119.7b

## Attempt 1 — 2026-12-14
Verdict: PASS

Reviewed head `078a9481` on `ticket/SIM-119.7b` against `origin/main`.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (2439 files)
- `pnpm typecheck` — exit 0, route types generated, tsc clean
- `pnpm check:layers` — exit 0, "check-layers: 2323 files, no violations"
- `pnpm test` — exit 0, "Tests 9522 passed | 7 skipped (9529)"
- `pnpm build` — exit 0
- `pnpm schema:check` — exit 0, "schema check ok"
- `pnpm test:db src/server/rooms src/server/layout` — exit 0, "Test Files 12 passed (12), Tests 207 passed (207)"; verbose run of `from-plan.db.test.ts` (13 cases) and `plan-image.db.test.ts` (13 cases) all green
- Impl-log claims match the reviewer's runs (impl-log said 9521 tests; this run has 9522, which is consistent because the reviewer ran later on the same head).

### Acceptance criteria
- [x] AC1: a valid confirm creates the room, size and image v1 atomically and returns the room; a failure leaves nothing behind. Evidence: `src/server/rooms/from-plan.ts:36-107` does everything in one `withTx`: lock, used check, run check, sha check, `insertRoomTx`, `putPlanImageTx`, `loadRoom`. DB test `creates the room with the reserved id, ...` checks id = reserved id, grid 12×9, `layout_version` 1, image v1 opacity 40, image sha = the run's sha, size = stripped length, and +2 audit rows. DB test `a failure on the image insert or its audit leaves nothing` forces a throw on `insert into room_plan_image` and on the `room.plan_image_set` audit; row counts stay the same and a retry with the same run then succeeds.
- [x] AC2: expired, reused, foreign or mismatched runs answer 422 `ai_run_invalid` before any write, and a sha mismatch is refused. Evidence: the run check `from-plan.ts:73-85` is one statement on DB time with org, actor, `size`, `ok`, `room_id = roomId`, `created_at > now() - 60 min`, and a join to the suggest audit row (`newRoom`, `roomId`). DB test `422 ai_run_invalid with nothing written` covers 61 min, other sub, other org scope, wrong roomId, a client UUID with no run, a layout run, a `prompt_invalid` run and an existing room's own size run. The 59 min boundary passes. Sha mismatch or a run without a sha gives 409 `plan_image_changed` (`from-plan.ts:86`, DB test `another image or a run without a sha`), as D204 says. Reuse by another Admin gives 422 (`from-plan.ts:52`, DB test `a repeat by another actor, or after the room was deleted`). Every refusal returns before `insertRoomTx`.
- [x] AC3: a taken code answers 409 `room_code_taken`, and a repeat after success returns the same room without new writes. Evidence: `from-plan.ts:108-109` (`roomConflict` on `rooms_org_code_key`, raised inside the transaction and rolled back). DB test `a taken code -> 409 and nothing; ... org B's code does not matter`. The repeat path `from-plan.ts:51-69` writes nothing and returns `created: false`. The route maps it to 200 and the first create to 201 (`route.ts:60`). DB test `a repeat returns the room (200 path) with no new rows, even after the run expired`. Concurrency: the org+run advisory lock is at `from-plan.ts:37-43` and `withTx` uses the default READ COMMITTED, so the waiting twin's used check sees the committed audit row. DB test `two concurrent confirms` gives one created and one repeat, with one room, one image and one `room.create` row.
- [x] AC4: audit rows carry the meta above, and the audit-log screen shows "New room from floor plan". Evidence: the DB test asserts the exact meta `{ code, source: "floor_plan", runId, w, h, kept: { code, name, size } }` and `room.plan_image_set` meta `{ width, height, size }`, and checks that the prompt sentinel is absent from both. Kept-flag cases (edited code/name, edited size, empty suggested code) are in the DB tests and in `src/lib/rooms/from-plan.test.ts`. The label is set at `src/ui/copy/audit.ts:40`, passed in at `src/ui/audit/AuditView.tsx:167`, and tested in `audit-state.test.ts` and `AuditView.test.tsx`.
- [x] AC5: the generate route accepts the run id for the new room. Evidence: DB test `the new room continues into generate: readSizeRun finds the run for the room and actor`. `readSizeRun` is the gate generate uses (`src/server/layout-ai/generate.ts:76`). The other generate preconditions also hold: grid ≥ `AI_MIN_GRID` is enforced at create (`src/lib/validate/room-from-plan.ts:52-53`, generate.ts:83), and image v1 has a SQL-computed sha equal to the run's sha (asserted in the first DB test), which is what `generate.ts:92-95` compares. This is weaker than the plan's full `generateRoomLayout` test; the deviation is recorded in impl-log (see nits).
- [x] AC6: all checks pass (see above).

Additional points from the coordinator:
- Admin only: `route.ts:27,62` uses `withAuth(..., { tier: "admin" })`. Route test `a Manager gets 403 and nothing runs`.
- w/h: integers 3..64 × 4..64 (`room-from-plan.ts:52-53`). Unit test `w and h: 3..64 x 4..64 integers only`.
- Decision from server rows only: the suggestion (`kept` baseline), the sha and the window all come from `ai_layout_runs` and the suggest audit row. The request supplies only the Admin's final values. The roomId must equal the run's server-reserved id (`plan-suggest.ts:54` generates it).
- Refactor: `insertRoomTx` (`src/server/rooms/rooms.ts:104-131`) with no `extra` inserts `gen_random_uuid()`, grid null and `layout_version` 0, with meta `{ code }`. Regression DB test `createRoom stays a plain room` and the updated mock assertion in `rooms.test.ts:110`. `putPlanImageTx` (`src/server/layout/plan-image.ts:35-77`) keeps the same SQL and audit, and `setPlanImage` keeps its 404. All 13 `plan-image.db.test.ts` cases are green.

### Issues
None blocking.

### Rules (CLAUDE.md)
- R1: route → server + lib; server file starts with `import "server-only"`; lib imports lib only; `check:layers` clean.
- R2: no schema change, no migration.
- R3: no console call (route test spies on every path); audit meta carries no bytes, sha or prompt (DB test sentinel check); no env.
- R4: changed files match the plan's list. The out-of-plan `src/server/rooms/rooms.test.ts` is justified in impl-log. `pg-error.ts` was planned but left untouched, and the drop of the PK re-read path is recorded as a deviation. No High path is touched (checked against `.github/risk-tiers.yml`).
- R5: new logic has unit, route and DB tests.
- R6: every statement goes through `orgQuery` with the token org; the lock key includes the org; the run, audit and room lookups filter `org_id = $1`.
- R7: 401/403 come only from `withAuth`. All 400/422 input checks run before `getPool`. The 422/409 run and sha refusals run before any insert. 409 `room_code_taken` rolls the whole transaction back.
- D36: the copy is in `src/ui/copy/audit.ts` and `src/ui/copy/api.ts` (`ai_run_invalid`).

No violations found.

### Blockers from review agents
None.

### Nits (do not block)
- 💭 `src/ui/copy/audit.ts:40` hard-codes "New room from floor plan" inside `actionLabel`. The plan called for a named entry (`roomCreateFromPlan`) in `auditCopy`. The string is still in the copy file, so D36 holds.
- 💭 AC5 test: the plan named a full `generateRoomLayout(roomId, { runId, tried: [], imageVersion: 1 })` run with a fake `layoutAi`, asserting that `suggestSize` is not called. The shipped test checks only `readSizeRun`. A full continuation test would prove the image-version binding end to end.
- 💭 The deterministic advisory-lock test (another session holds the lock, both confirms wait, then release) from the plan is missing. The `Promise.all` twin test covers the behaviour but depends on timing.
- 💭 `src/lib/rooms/from-plan.ts` omits the planned `RoomFromPlanRequest` / `RoomSuggestion` types. SIM-119.7c may want the request type.
- 💭 The repeat path types `grid` as numbers from `select grid_w, grid_h` (`from-plan.ts:54-59`). If a later operation ever nulls the grid, the 200 body would carry nulls. This is unreachable today.

### Follow-ups (out of scope)
- SIM-119.7c: send exactly `{ runId, roomId, code, name, floor?, description?, w, h, image }`; handle `ai_run_invalid` (back to analyse) and `plan_image_changed` (back to step 1).
- Ming: confirm the production proxy accepts ≥ 3 MB bodies (shared with SIM-119.7).
