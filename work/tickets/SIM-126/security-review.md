# Security review — SIM-126

## Attempt 1

**Verdict: no blockers. Security PASS, with 0 🔴, 0 🟡 and 5 🟢 notes.**

The auditor had no Bash tool, so it could not run `git diff origin/main...HEAD -- src` or the checks. It reviewed the files the plan lists: the two routes, `src/server/devices/import.ts`, `src/lib/csv/parse.ts`, `src/lib/devices/import.ts`, `src/lib/validate/device-import.ts`, the `device.ts` exports, the `error.ts` codes and the route tests. It also read the helpers they depend on: `readBytes`, `withAuth`, `orgQuery`, `withTx`, `csvCell`/`toCsv` and `devAuthorization`. The orchestrator should confirm the diff has no other files under `src`, and that `pnpm check:layers` and `pnpm test` are green (R5).

### Focus areas checked
- **Admin gate (R7, D86): OK.**
  - `src/app/api/devices/import/dry-run/route.ts:14` and `src/app/api/devices/import/template/route.ts:11`: `if (!canCreate(ctx.tier)) return apiError(422, "not_allowed")` is the first line in both handlers. In the dry run it runs before `getPool()` (l.15), `readBytes` (l.17) and any query.
  - `canCreate` is `tier === "admin"` (`src/lib/devices/rules.ts:18`).
  - The D86 grant gets tier `admin` from `accessFromToken` in `src/server/http/with-auth.ts:77-82`, and the wrapper never reads the body.
  - The test `src/app/api/devices/import/import-routes.test.ts:70-85` proves the refusal with a body stream that throws if read and with `getPool`/`dryRunImport` not called. Lines 87-95 cover Admin and the D86 grant.
  - 401/403 come only from the wrapper.
- **Org scoping (R6): OK.** All 5 queries in `src/server/devices/import.ts:36-63` go through `orgQuery`, which refuses SQL without `org_id = $1` and binds `scope.orgId` as `$1` (`src/server/http/org-scope.ts:21-24`).
  - The `devices` lookups filter on `org_id = $1`.
  - The catalog `exists` filters `d.org_id = $1`.
  - The member join filters `m.org_id = $1 and m.status = 'active'`.
  - `ctx.scope` comes from the verified token. Roles come only from the wrapper, and `members.tier` is never read.
  - The transaction is `set transaction read only` (l.92), a good extra guard against writes.
- **Body size cap: OK.** `src/server/request/read-bytes.ts:19-37` refuses a declared `content-length` over the cap and caps again while streaming, so a missing or false header does not help.
  - The cap is 1,048,576 bytes (`src/lib/devices/import.ts:18`).
  - Content type must be `text/csv` or `text/plain`. UTF-8 is decoded with `fatal: true` (`src/lib/csv/parse.ts:20`).
- **CSV parsing robustness: OK.** The parser in `src/lib/csv/parse.ts:64-86` is one linear pass with no regex and no backtracking.
  - An unterminated quote gives `bad_csv` (l.87). Text after a closing quote gives `bad_csv` (l.77).
  - The row cap stops parsing early (l.57). Blank lines do not count toward the cap, but the 1 MB limit still bounds them.
  - The row validator's regexes are anchored and linear: `MAC_FORMS` at `src/lib/validate/device.ts:60-65` and `FORMULA_GUARDED` at `src/lib/validate/device-import.ts:62`.
  - Over-long fields are rejected by the existing `deviceText`/`deviceOptText`/`deviceNote` length checks.
  - There is no quadratic path the auditor could find.
- **CSV/formula injection: OK.**
  - The template is a constant written through `toCsv`/`csvCell`, which adds a `'` before `= + - @ \t \r` (`src/lib/export/csv.ts:13-20`).
  - The dry-run report is JSON with only `{row, column, code}`. It echoes no cell values, so there is no reflection and no PII in the response.
  - The response headers are `nosniff`, `no-store` and `attachment`, and the filename is a constant.
- **Logs, PII and secrets: OK.** The new files contain no `console.*` or log calls. Unhandled errors are logged by the wrapper as `{event, code}` only (`src/server/http/with-auth.ts:116-117`). There is no new env and no secret (R3).
- **R1 layers: OK by reading.**
  - `src/lib/csv/parse.ts` imports nothing.
  - `src/lib/devices/import.ts` imports only `@/lib/export/csv`.
  - `src/lib/validate/device-import.ts` imports only lib.
  - `src/server/devices/import.ts` starts with `import "server-only"` and imports lib and server.
  - Only the routes import the service.

### Findings
- 🟢 **Stored values can start with `=` after the guard is stripped.** `src/lib/validate/device-import.ts:62-64` removes the leading `'` before `= + - @ \t \r`, so the confirm step in SIM-126.1 will store values such as `=HYPERLINK(...)`. The UI form can already store the same values, so this is not new risk.
  - Fix: none needed now. SIM-126.1 and SIM-126.2 must keep every CSV output going through `csvCell`, and SIM-126.2 must render cell values only as React text, never as HTML.
- 🟢 **Very wide rows cost some memory.** A 1 MB file of commas makes about 1M empty cells (`src/lib/csv/parse.ts:42-46`). That is a few tens of MB, only for an Admin, and the 1 MB cap limits it. Not exploitable in practice.
  - Optional hardening in SIM-094 or a later ticket: a max column count in the parser (for example 256) that returns `bad_csv`.
- 🟢 **The catalog query compares every file type with every catalog type.** In `src/server/devices/import.ts:50-52`, `device_type_key(d.name) = device_type_key(t)` runs for every pair, up to 1,000 times the catalog size, and cannot use an index. This is acceptable for small catalogs, and the plan's DB test "1,000-row dry run completes under the default statement timeout" covers it. Watch it if catalogs grow.
- 🟢 **Accepting `text/plain` lets other sites send the request without a CORS preflight.** In production this is safe: the bearer token sits in browser memory, so no credential is sent automatically. In dev, `devAuthorization` (`src/server/http/dev-token.ts:43-47`) adds the token only to same-origin loopback requests. The dry run writes no domain data either way. No action.
- 🟢 **The SQL column name is inserted into the query string.** `` `${column}` `` at `src/server/devices/import.ts:42` is limited to the TypeScript union `"inventory_number" | "mac" | "serial"`, and `opts.lock` (l.61) adds only a constant clause. Not injectable. Keep it that way in SIM-126.1: no column names from the CSV header.

### Follow-ups (out of scope)
- SIM-126.1 (confirm): set a local `statement_timeout`/`lock_timeout` and take the advisory lock, as the plan outlines. Keep the same gate placement, including no 401/403 after the write starts (R7). Keep the bulk insert on bound `unnest` arrays.
- A6: on a dry-run POST, the wrapper writes an `access.super_admin` audit row for a super-admin (documented). Fine, but the "writes nothing" DB test should count only domain tables, which the plan already says.
