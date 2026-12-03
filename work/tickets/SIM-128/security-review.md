# Security review — SIM-128

## Attempt 1

**Verdict: no blockers.** I found no 🔴 issues. There is one 🟡 should-fix, which is defense in depth, and the rest are notes.

I had no shell, so I could not run `git diff`, the checks or the tests. I reviewed the files you named by reading them directly. Everything below comes from reading the code.

### Findings

**🟡 1. The bulk services don't check permission themselves; only the routes do.**
- `src/server/devices/bulk.ts:64-128`: `bulkAssign`, `bulkTakeBack` and `bulkDelete` take no `tier`. `bulkDelete` passes the literal `"admin"` to `deleteLocked` at line 126.
- **Risk:** the "Admin only" rule exists only in the routes (`canBulk(ctx.tier)` at `src/app/api/devices/bulk/{assign,take-back,delete}/route.ts:15-16`). The single-device services check the tier inside the service before any query: `deleteDevice` at `src/server/devices/devices.ts:687`, `assignDevice` at `devices.ts:568`, `takeBack` at `src/server/devices/handoffs.ts:774`. Any future caller of the bulk services (another route, a job, a refactor) would get Admin powers silently. The hard-coded `"admin"` also makes `decideDelete` approve as Admin whoever the real caller is.
- **Fix:** give each bulk service a `tier: Tier` parameter and start each with `if (!canBulk(tier)) return { ok: false, status: 422, code: "not_allowed" };`, before the member lookup or `actorMemberId`. Pass `tier` through to `deleteLocked` instead of `"admin"`. Keep the route checks as well.

**💭 2. An unexpected error mid-batch returns a 500 after some devices were already changed.**
- `src/server/devices/bulk.ts:49` rethrows any error that is not a timeout.
- **Risk:** each device commits in its own transaction, so earlier devices are already changed and audited while the client sees only a 500 with no report. This doesn't break R7, because the 500 is not an auth code and `apiFetch` only re-sends on 401/403. The client could still retry a half-done batch. The retry is idempotent: already-handled devices come back as `device_owned`, `device_unowned` or `not_found` skips.
- **Fix (optional):** turn unexpected errors into `{ kind: "stop", code: "error" }` and log `{event, action}` only. Otherwise, accept the current behaviour and note it in the plan.

**💭 3. No test for a device id from another org on take-back.**
- `src/server/devices/bulk.db.test.ts` covers another org's device for assign (line 69) and delete (line 186), but I found none for take-back. The code is scoped correctly: `lockPlacement` (`handoffs.ts:432-438`) uses `orgQuery` and returns `not_found`.
- **Fix:** add a take-back case with another org's owned device. Assert it is skipped as `not_found`, stays owned, and gets no audit row.

### What I checked and found clean

- **Admin only, 422 before any query (R7):** all four routes refuse non-Admins with `422 not_allowed` before `getPool`, `readJson` or any service call (`route.ts:15-16`). The wrapper is opened at `{ tier: "user" }`, so its only 401/403s are the ones it already returns before the handler runs (`src/server/http/with-auth.ts:73-95`). `bulk-routes.test.ts:66-74` asserts that Manager and User get 422 and that neither the services nor `getPool` are called. The tier comes from `accessFromToken`, built from the token's `orgRoles` plus the D86 super-admin grant (`with-auth.ts:77-82`), so it follows R6. `members.tier` is not read.
- **Org scoping (R6):** every query that is new or moved goes through `orgQuery`, which fails if `org_id = $1` is missing and binds `scope.orgId` itself (`src/server/http/org-scope.ts:21-24`). This covers:
  - `bulk.ts:71-76`
  - `assignLocked` (`devices.ts:510-539`)
  - `deleteLocked` (`devices.ts:642-669`)
  - `takeBackLocked` and `lockPlacement` (`handoffs.ts:432-457, 699-721`)
  - `exportSelectedDevices` (`src/server/export/export.ts:142`)

  The joins in the export SQL also match on `org_id` (`export.ts:20-22`). Ids are bound as `$3::uuid[]`, and `filter` is a constant, so there is no SQL injection.
- **Cross-org id leakage:** an unknown id and another org's id give the same result, a `not_found` skip (`Abort(notFound)` mapped by `inTx`, `src/server/devices/tx.ts:44`). The export leaves both out, and `X-Export-Skipped` counts them the same way. A `memberId` from another org fails the org-scoped check and returns `member_not_assignable` (`bulk.ts:71-77`, re-checked under lock at `devices.ts:510-516`). Nothing tells the caller that an id exists in another org.
- **Input limits:**
  - Body size: capped at 128 KiB (`BULK_BODY_MAX_BYTES`) by `readJson`.
  - Id count: 1 to 1000, counted before dedupe (`src/lib/validate/device-bulk.ts:22-23`).
  - Id format: each id must be a canonical UUID (line 26).
  - Unknown keys: rejected both in `validateBulkIds` (lines 35-36) and in the assign fields through `validateAssign` (`src/lib/validate/device.ts:191-192`).
  - Note and expiry: limited as in DEV-07.
  - Time: each device has a 10 s statement timeout and a 5 s lock timeout, the whole batch has a 25 s budget (`runBulk`), and the export is capped at `EXPORT_MAX_ROWS`.
- **CSV injection:** the export reuses `toCsv`, which prefixes cells starting with `= + - @ \t \r` with `'` (`src/lib/export/csv.ts:13,19`). The response sends `text/csv` with `nosniff`, `no-store` and `attachment`. The filename is built from the date on the server and contains no user input.
- **Secrets and PII in logs:** the new logs `device_bulk_timeout` (`bulk.ts:46`) and `device_bulk_notify_failed` (`bulk.ts:93`) contain only the event name and action: no ids, emails, notes or tokens. Audit metadata is unchanged from the single-device paths. No secrets or env values were added.
- **R1:** routes import only `@/lib/**` and `@/server/**`. `src/server/devices/bulk.ts` and `src/server/export/export.ts` start with `import "server-only"`. `src/lib/validate/device-bulk.ts` and `src/lib/devices/bulk.ts` are pure lib code. Please confirm with `pnpm check:layers`, which I could not run.

### Follow-ups (outside the ticket)
- None from a security angle beyond the three findings above.
