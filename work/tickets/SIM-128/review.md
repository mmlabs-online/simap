## Attempt 1 — 2026-12-03
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0. "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0. "check-layers: 1392 files, no violations."
- `pnpm test`: exit 0. "Test Files 541 passed | 1 skipped (542); Tests 5396 passed | 7 skipped (5403)." This matches impl-log.
- `pnpm build`: exit 0.
- `pnpm test:db` (local throwaway Postgres 16 on 127.0.0.1:54329): "Test Files 37 passed (37); Tests 587 passed (587)." This matches impl-log.
  - The process still exited 1, but the cause was the environment, not the code. After every test had passed, the global teardown ran `drop database ... with (force)`. That triggered a forced checkpoint, and Postgres crashed with `PANIC: could not open file ".../scratchpad/pg/data/global/pg_control": Permission denied` and shut down. The pg client then printed "Connection terminated unexpectedly". The data directory had become unreadable to the server process, which is a sandbox problem.
  - The local server is now down. The throwaway database `simap_test_43a87087604e`, left over from an earlier run, was still there before the crash. CI runs `test:db` again.

### Acceptance criteria
- [x] Only an Admin (incl. D86) runs a bulk action; a Manager or User gets 422 `not_allowed` before any write (R7).
  - Evidence: all four routes open with `{ tier: "user" }` and check `if (!canBulk(ctx.tier)) return apiError(422, "not_allowed")` before `getPool` or `readJson` (`src/app/api/devices/bulk/*/route.ts:14-16`).
  - Tests: `bulk-routes.test.ts` › "Manager and User get 422 not_allowed on all four routes; services and getPool not called"; `rules.test.ts` › canBulk; `routes-guarded.test.ts` is green.
  - D86 is resolved to `ctx.tier` in `withAuth` (existing code).
- [x] More than 1,000 ids, an empty list or a malformed body → 422 with nothing written.
  - Code: `src/lib/validate/device-bulk.ts:19-30` counts the ids before dedupe and accepts only canonical UUIDs; unknown keys are rejected.
  - Tests: `device-bulk.test.ts` covers 1,001 copies, exactly 1,000, empty, non-array, upper-case UUID and unknown key. `bulk-routes.test.ts` › "bad bodies ..." also checks the `text/plain` content type, and the service is never called.
- [x] Single-device rules are applied per device; a failing device is skipped with a reason, the others are written, and the response lists done and skipped ids.
  - The cores are extracted unchanged (`assignLocked` in `devices.ts:503`, `deleteLocked` in `devices.ts:634`, `takeBackLocked` in `handoffs.ts:690`); the diff shows only a move plus `tier` passed as a parameter.
  - `bulk.db.test.ts` covers mixed selections:
    - assign: owned, pending handoff, unknown and other-org devices
    - take back: pending transfer cancelled, pending return, inventory, unknown
    - delete: owned, placed, pending, other-org
  - `bulk.server.test.ts` covers mapping refusals to skips, stop, `busy`, and the `placement_changed` retry. `bulk.test.ts` covers the driver order, stop and budget.
- [x] Every written device gets the same audit row(s) as the single action (SYS-03); every query is org-scoped (R6).
  - Audit rows are written by the same shared core code.
  - `bulk.db.test.ts` asserts:
    - `device.assign` meta and actor
    - `device.transfer_cancel` and `device.return_take_back`
    - `device.delete`
    - no rows in the other org
  - Every new or moved query goes through `orgQuery`, including `bulk.ts:71-76` and `export.ts:142`.
  - The existing `devices.db.test.ts` and `handoffs.db.test.ts` are green after the refactor.
- [x] A bulk assign sends the receiving member one notification ("N devices assigned to you"), none on self-assign.
  - Code: `bulk.ts:83-95` sends one `deviceImportAssigned(memberId, firstDoneId, done.length)`, the same builder the single `assignDevice` uses.
  - Tests: `bulk.db.test.ts` asserts one notification with payload `{count: 2}`, and that an Admin assigning to themselves gets no notification. `bulk.server.test.ts` checks the call is made once, not made when nothing was done, and that a notification failure is logged.
- [x] Export selected returns the DSH-02 device CSV (UTF-8 BOM, CRLF, same columns) with only the selected org devices.
  - Code: `exportSelectedDevices` (`export.ts:132-152`) reuses `deviceSql` with a constant filter and bound ids.
  - Tests: `export.db.test.ts` › "exportSelectedDevices ..." shows the columns and rows equal the full export when all of the org's ids are selected, and that an other-org id is excluded. `bulk-routes.test.ts` › "export ..." checks the BOM, CRLF, `text/csv`, attachment, nosniff, no-store and `X-Export-Skipped`.

### Issues
None blocking.

### Rules (CLAUDE.md)
No violations found.
- R1: the routes import only `@/lib` and `@/server`, `src/server/devices/bulk.ts` starts with `import "server-only"`, and `check:layers` is green.
- R6, R7: covered above.
- R2: there is no schema change.
- R3: there is no new env; the limits are code constants.
- R4: every changed file is in the plan's file list, and the `work/` files are the ticket's own.
- R5: the checks are green and the new logic has tests.

### Blockers from review agents
None. `security-review.md` (attempt 1) has no 🔴 findings. Its 🟡 #1 and 💭 #2 and #3 are listed below.

### Nits (do not block)
- `security-review.md` 🟡 1: the bulk services trust the route-level `canBulk` gate and take no `tier`. `bulkDelete` passes a literal `"admin"` to `deleteLocked` (`src/server/devices/bulk.ts:126`). This follows the approved plan (the gate is in the route). A `tier` parameter with an in-service `canBulk` check would match the single-device services as defence in depth.
- `bulk.db.test.ts`: the take-back case asserts only part of the `device.return_take_back` meta (`fromMemberId`, `byAdmin`). It has no other-org take-back id (security 💭 3). The code is shared and org-scoped, so this is a coverage gap only.
- `export.ts`: `deviceSql("")` changes the whitespace and indentation of the devices SQL compared with `origin/main`. The behaviour is identical.

### Follow-ups (out of scope)
- Add an in-service `canBulk(tier)` gate to `bulkAssign`, `bulkTakeBack` and `bulkDelete`, and pass the real tier to `deleteLocked` (security 🟡 1).
- An unexpected error mid-run returns a 500 after some devices are already committed (security 💭 2). A retry is safe; SIM-128.1 should say so in the UI copy.
- The single take-back route answers 403 to a Manager (`tier: "admin"`); align it with R7 (422 `not_allowed`). This is carried over from impl-log.
- Add a spec note listing the DEV-14 request and skip codes. SIM-128.1 needs UI copy for the skip codes (`busy` etc.).
