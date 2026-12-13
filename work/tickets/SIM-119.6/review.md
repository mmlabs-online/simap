# Review - SIM-119.6

## Attempt 1 — 2026-12-13
Verdict: PASS

### Checks (run by reviewer)
Branch `ticket/SIM-119.6` at f19241e7 (includes merge 689efd64 of origin/main with SIM-205). Logs: `review-SIM-119.6-*.log` in the session scratchpad. Exit codes were read directly.
- `pnpm format:check`: exit 0
- `pnpm typecheck`: exit 0. `pnpm check:layers`: exit 0
- `pnpm test`: exit 0. Test Files 900 passed | 1 skipped (901); Tests 9351 passed | 7 skipped
- `pnpm build`: exit 0
- `pnpm test:db src/server/layout/plan-image.db.test.ts src/server/layout/layout.db.test.ts`: run 5 times, exit 0 every time, 82/82 passed each run. The concurrent-PUT test does 10 rounds inside each run.
- `pnpm test:db` (full): exit 0. Test Files 79 passed (79); Tests 1224 passed (1224)
- `pnpm migrate:smoke`: exit 0, "migrate smoke ok"
- `pnpm schema:check`: exit 0, "schema check ok", 570 `pass:` lines, including "1 later run applies room_plan_image", all 22 `44 …` checks, and SIM-205's `43 ai_call_log …` checks
- Targeted run of `chat-image.test.ts` (not modified), `static-image.test.ts`, `plan-image.test.ts`, `plan-image/route.test.ts` and `routes-guarded.test.ts`: 5 files, 36 tests passed
- The counts in impl-log (899 files / 9331 tests; test:db 78 / 1216) are lower than mine because SIM-205 was merged in after the implementer's run. This is not a mismatch.

### Acceptance criteria
- [x] **PUT stores the image and replaces any earlier one.** Metadata is stripped, and the replace bumps the version in one transaction. It is audited as `room.plan_image_set`.
  - Code: `src/server/layout/plan-image.ts:41-77`. Everything runs in one `withTx`: the room is locked `for share` (l. 45), then one upsert with `version = room_plan_image.version + 1` (l. 61). Opacity is not in the update set, so it is kept. The audit row is written in the same transaction (l. 66-72).
  - Metadata strip: `src/lib/validate/static-image.ts:41` (`stripPhotoMetadata`, then a re-parse).
  - Tests: `plan-image.db.test.ts` › "first PUT stores version 1…", "replace bumps the version, keeps the opacity…" (version 2, opacity 70 kept, 2 audit rows), "two concurrent PUTs…"; `static-image.test.ts` › "strips EXIF, GPS and comments…".
- [x] **Refusals: 422 and nothing written.** Over 2 MB or a side over 2,048 px gives `image_too_large`; a bad header, APNG or another type gives `image_invalid`.
  - Code: `route.ts:35-40`. `readBytes` and the validator both run before `getPool()` and `setPlanImage`.
  - Test: `route.test.ts` › "refusals never reach the server function". It covers wrong type, no type, empty body, content-length over the cap, chunked over the cap, 2049 px, corrupt header, APNG, and each mismatched type, and asserts `setPlanImage` is never called.
  - The 2,097,152 limit is one constant, `src/lib/validate/plan-image.ts:2`. It is used by the `readBytes` cap (`route.ts:35`) and the validator (`route.ts:39`). The SQL literal (migration l. 31) is held to it by the drift-guard test (`plan-image.test.ts:11-19`).
- [x] **GET, PATCH and DELETE.**
  - GET returns an ETag from the sha256 and answers 304 on `If-None-Match`. The metadata query and `etagMatches` run before `select bytes` (`plan-image.ts:92-104`). Test: `plan-image.db.test.ts` › "read: a matching If-None-Match is not_modified and reads no bytes" (the recorded statements contain no `select bytes`).
  - Headers: `private, no-cache`, nosniff, CSP sandbox and Content-Length (`route.ts:63-75`).
  - PATCH accepts 0–100 in steps of 10, else 400 (`parsePlanOpacity`; `plan-image.test.ts`; `route.test.ts` › "400 invalid_request…"). It does not bump the version or write an audit row (`plan-image.ts:118-129`; DB tests "audit meta… PATCH writes none" and "PATCH sets the opacity without a version bump").
  - DELETE answers 204, and 404 when there is no image. It audits `room.plan_image_remove` with `{width,height,size}` (`plan-image.ts:136-160`; DB test).
- [x] **Non-Admins get 403 from the wrapper; other org's room or no image is 404.**
  - All four handlers use `withAuth(…, { tier: "admin" })` (`route.ts:52,78,95,108`). The wrapper's tier check (`with-auth.ts:81`) runs before the handler, so the body is never read.
  - Test: `route.test.ts` › "manager and user get 403 on all four verbs…" (server functions not called).
  - 404 cases: DB tests "another org's scope gets 404 on all four operations and writes nothing" and "no image is 404…; an unknown room is 404 on set with no audit row".
- [x] **Room delete cascades, and `planImage` is shown to Admins only.**
  - The FK cascade is at migration l. 27-28. DB test "deleteRoom removes the image in its transaction (empty and forced)…" and schema-check "44 room delete cascades the image row".
  - `layout.ts:258,271`: the key is set only when `tier === "admin"`, and `readPlanImageMeta` selects only `width, height, opacity, version` (`plan-image.ts:172`, no bytes). DB test "getRoomLayout: admin gets planImage null or the exact metadata; manager and user have no key".
- [x] **All checks pass**: see above.

Spec checks:
- **LAY-08 phase 2 Formats, Storage and API (spec l. 894-910) and the §4 row**: matched (table shape, cascade, `storage external`, PK-only index).
- **D200 and D202 answers**: all present.
  - One shared 2,097,152 constant.
  - Replace keeps opacity.
  - Opacity changes neither bump the version nor write an audit row.
  - PUT 200, DELETE 204 / 404.
  - `planImage` is omitted for non-Admins.
  - The ROO-01 cascade clause is at `docs/spec-v1.md:259-260`.
- **Chat validator behaviour is unchanged.** `chat-image.ts` now delegates to `validateStaticImage` with the same order of checks and the same limits. `chat-image.test.ts` is not modified and passes.
- **Merge resolution**:
  - `db/migrations/README.md:383-389`: the SIM-119.6 entry comes after SIM-205's `ai_call_log` entry, and both are intact.
  - `scripts/schema-check.mjs:381-387`: both section-1 lines are present.
  - Section 43 (SIM-205) and section 44 (l. 5393) are both present and pass.
  - The migration timestamp 20261213150000 is after SIM-205's 20261213140000, so the migrator accepts it (migrate:smoke and schema:check pass).

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- **R1**: the route imports only `@/server/**` and `@/lib/**`. `plan-image.ts` starts with `import "server-only"`. The lib files are pure. `check:layers` exits 0.
- **R2**: the migration only adds a new table, with `lock_timeout` and a rollback note.
- **R6**: `org_id` leads the PK and FK, and every query goes through `orgQuery` (`org_id = $1`).
- **R7**: 401/403 come only from `withAuth`. Every in-transaction refusal (404) comes before the first write.
- **R3**: no env changes.
- **R4**: every file changed is in the plan. The edit to `plan.md` only records the migration rename.
- **R5**: the new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- `route.test.ts:73`: the test title says "body not read", but the test does not assert `req.bodyUsed === false`. The wrapper ordering makes this hold anyway.
- `schema:check` prints a pg deprecation warning ("client.query() when the client is already executing a query"). I did not check whether section 44 causes it or whether it was already there on main.

### Follow-ups (out of scope)
- As in the plan: the version restarts at 1 after remove and re-upload. SIM-119.6b should drop its cache entry when `planImage` is null, and SIM-119.6d should compare the sha256 as well as the version.
- `readLayoutRows(..., "admin")` callers (layout save/resize responses, layout-ai context) now carry `planImage` metadata. This is harmless today. SIM-119.6d should decide whether the AI context should strip it or use it.
