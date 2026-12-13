# Security review — SIM-094 (security-ai-generated-code-auditor)

## Attempt 1

**Verdict: no 🔴 blockers.** The auth gate, org scoping, SQL handling, upload limits and all-or-nothing write all hold up when read against R1–R7 and the plan.

Scope: read the plan, all changed non-test files, `with-auth.ts`, `org-scope.ts`, `read-bytes.ts`, `csv/parse.ts`, `validate/room.ts`, `validate/seat.ts` and the relevant migrations; test files by name only. No shell: no checks run (R5 confirmed by the orchestrator via CI).

### 🔴 Must fix
None.

### 🟡 Should fix
1. **The plan's "read error → 400 `invalid_request`" route test is missing.** `src/app/api/rooms/import/import-routes.test.ts` has no match for `invalid_request` or `reason: "read"`; the paths exist at `src/app/api/rooms/import/route.ts:18` and `src/app/api/rooms/import/dry-run/route.ts:18`. Risk: a regression could turn a stream failure into 422/500 unnoticed. Fix: one case per POST route with an erroring body stream, expect 400 `invalid_request` and the service mock not called.
2. **The plan's DB test "D86 grant admin imports" (AC 1) is missing.** `src/server/rooms/import.db.test.ts` has 9 `it(...)` blocks (45–168), none for D86. Low risk: `confirmRoomImport` is tier-agnostic and the route tests (`import-routes.test.ts:89`, `:185`) prove the grant passes the gate. Fix: add the DB test, or note that the route tests cover AC 1.

### 🟢 Notes
- **R7 holds.** All three handlers start with `if (!canImportRooms(ctx.tier)) return apiError(422, "not_allowed")` before `getPool`, `readBytes` or any query (`route.ts:13`, `dry-run/route.ts:13`, `template/route.ts:10`). The service returns only 409/422/503 (`src/server/rooms/import.ts:85-96`, `:205-209`).
- **R6 holds.** Every statement goes through `orgQuery` with `org_id = $1` from `ctx.scope` (facts `:44`, lock `:126-127`, rooms `:105-109`, seats `:112-116`, audit `:119-124`); `org_id` never from the CSV; per-org lock key; cross-org test `import.db.test.ts:148`.
- **Roles hold.** `canImportRooms(tier) = tier === "admin"` (`src/lib/rooms/import.ts:17`); tier from `accessFromToken` (`with-auth.ts:77-83`); no `members.tier` or body value read.
- **SQL injection: none.** All values bound via `unnest($n::type[])`; audit meta `JSON.stringify` as `jsonb[]` (`:199`).
- **Upload limits enforced in layers:** media type allowlist; 1 MiB via content-length and while streaming (`read-bytes.ts:20-35`); strict UTF-8 (`parse.ts:20`); 1,000 rows (`parse.ts:57`); 50 seats/row via `validateSeatAdd` (`room-import.ts:84-86`, ASCII digits only); 5,000 seats/file (`import.ts:63`); statement/lock timeouts 30 s / 5 s (`:146-149`).
- **All or nothing holds.** Re-check under the advisory lock in the same transaction (`:150-153`); Abort → 422 `import_invalid`, unique violation → 409 `room_code_taken`, lock timeout → 409 `import_busy`, statement timeout → 503, other errors rethrown after rollback.
- **CSV formula injection on export mitigated:** import strips a leading `'` guard (`room-import.ts:42-44`); `toCsv` re-adds it (`src/lib/export/csv.ts:13,19`), as DEV-13.
- **Validator reuse holds** (`room-import.ts:47-80`); NFC for Vietnamese names from `room.ts:29`.
- **D86 dry run** still writes the wrapper's `access.super_admin` audit row (`with-auth.ts:101-112`) — intended; "writes nothing" means no room data (`dry-run/route.ts:10`).
- **Response safety:** template sets `nosniff`, `no-store`, fixed attachment filename; reports echo only row numbers, column names and codes.
- **R1 looks clean; R3 holds** (no new env names).

### Follow-ups (out of scope)
- `import_no_rows` / `import_busy` copy (`src/ui/copy/api.ts:130,134`) still worded for devices — deferred to SIM-094.2 by the plan.
