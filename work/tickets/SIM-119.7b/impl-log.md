# Impl log — SIM-119.7b

## Attempt 1

### Files touched
- `src/app/api/rooms/from-plan/route.ts` (new): `POST`, `withAuth` admin; readJsonBody, parse, validateStaticImage, sha256, `createRoomFromPlan`; 201 create, 200 repeat. Required: the endpoint.
- `src/app/api/rooms/from-plan/route.test.ts` (new): route tests.
- `src/server/rooms/from-plan.ts` (new): the single transaction (advisory lock, used check, run check, sha check, `insertRoomTx`, `putPlanImageTx`).
- `src/server/rooms/from-plan.db.test.ts` (new): DB tests (12).
- `src/server/rooms/rooms.ts`: `insertRoomTx` extracted from `createRoom` (optional id and grid). Required: reuse of ROO-01 create.
- `src/server/rooms/rooms.test.ts`: bind-parameter list of the insert grew by three nulls (id, w, h).
- `src/server/rooms/rooms.db.test.ts`: guard case: plain `createRoom` still grid null, layout_version 0, meta `{ code }`.
- `src/server/layout/plan-image.ts`: `putPlanImageTx` extracted from `setPlanImage` (same SQL and audit).
- `src/lib/validate/room-from-plan.ts` (+ test, new): body parser (`validateRoomCreate`, `parseImageField`).
- `src/lib/rooms/from-plan.ts` (+ test, new): `RoomFromPlanResponse`, `keptFlags`.
- `src/lib/api/error.ts`, `src/ui/copy/api.ts`: `ai_run_invalid`.
- `src/ui/copy/audit.ts`, `src/ui/audit/AuditView.tsx`, `src/ui/audit/audit-state.test.ts`, `src/ui/audit/AuditView.test.tsx`: label "New room from floor plan".

### Deviations from plan.md (adapting to what SIM-119.7 ships, and the security requirements)
- The body has NO `w` / `h` (exact key set; extra keys are 400). The grid size and the `kept` baseline come from the suggest run's audit row (`meta.suggest`), read in the transaction. So `kept.size` is always true; an Admin who wants another size edits it in the editor afterwards. If 7c needs size editing at create, the server could accept `w`/`h` again (validated 3..64 x 4..64).
- `readSizeRun` is not used for the check: it has a 24 h window and no suggest-row join. One joined statement reads run + suggest (60 min, DB clock, same org, actor, `size`, `ok`, `room_id` = roomId, `newRoom`, `roomId`). `readSizeRun` is used in a DB test to show generate can continue.
- No `roomIdTaken` / PK re-read path and no `pg-error` change: the advisory lock on org + run and the used-mark make a PK conflict unreachable (ids are server-generated).
- Sha mismatch or run without sha: 409 `plan_image_changed` (D204). Repeat by the same actor: 200 even after expiry; other actor or deleted room: 422 (D204).
- The image width/height stored are those of the re-stripped upload; they are bound by the sha match to the run's recorded image.

### Tests added
- lib: `room-from-plan.test.ts`, `from-plan.test.ts`; route: `from-plan/route.test.ts`; audit label tests; DB: `from-plan.db.test.ts` (ok + meta, kept flags, rollback on image insert and on its audit, 422 matrix incl. foreign actor/org/room/no run/layout/prompt_invalid/existing-room run, 59 min boundary, sha 409, taken code then retry, repeat after expiry, other actor and deleted room 422, concurrent twins, generate continuation via `readSizeRun`).

### Checks
- `pnpm format` then `pnpm format:check`: ok. `pnpm typecheck`: ok. `pnpm check:layers`: no violations.
- `pnpm test`: 914 files passed, 9521 tests passed (7 skipped). `pnpm build`: ok.
- `pnpm test:db` (whole suite): ok. `pnpm schema:check`: ok. `pnpm migrate:smoke`: ok.

### Out-of-plan files
- `src/server/rooms/rooms.test.ts` (a mock-parameter assertion broken by the shared insert).

### Follow-ups
- 7c: send `{ runId, roomId, code, name, floor?, description?, image }` only; handle `ai_run_invalid` and `plan_image_changed`.
- Optional: accept `w`/`h` edits at create if the dialog should allow them.

### Scope self-check
No migration, env, host or High path touched. No console calls, no bytes or prompts in meta.
