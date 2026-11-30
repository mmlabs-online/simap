# Security review — SIM-020

## Attempt 1

# Security review: SIM-020, attempt 1 (AI-generated code auditor)

**Verdict: PASS from a security point of view.** No 🔴 and no 🟡 findings. The 🟢 items below are checks that passed, plus two small notes for follow-ups.

Scope: I read the files named in `impl-log.md` and `plan.md` that matter for security. I did not read any `.env*` values; I only grepped `.env.example`, which holds the name with no value. Read-only tools only, so I did not run any checks myself. The green checks are the ones reported in `impl-log.md`.

## Findings

### Secret handling (R3, AC3)
- 🟢 **Only one place reads the variable.** `MMLABS_ORG_MEMBERS_CREDENTIAL` is read only in `/home/user/simap/src/server/identity/config.ts:57-64`. That file starts with `import "server-only"` (line 1). The error message is `"MMLABS_ORG_MEMBERS_CREDENTIAL is invalid"`, which names the variable but never contains its value. A repo-wide grep finds no `NEXT_PUBLIC_` variant and no other non-test reader. `impl-log.md:36` reports `grep -r mmak_ .next/static` came back empty after the build.
- 🟢 **The value is read at call time, not at import.** `/home/user/simap/src/app/api/members/sync/route.ts:18-31` reads it inside the handler. A malformed value logs `{ event: "member_sync_config_invalid" }` once, with no value, and returns 503 `unavailable`. Any error that is not an `IdentityConfigError` is rethrown to the `withAuth` catch. That catch logs only `{event, code}` (`/home/user/simap/src/server/http/with-auth.ts:113-120`) and returns 500 `internal`, so the message and stack are never logged.
- 🟢 **The upstream client never logs, returns or wraps the request or the credential.** In `/home/user/simap/src/server/identity/org-members.ts`:
  - The log entry is limited to `{event, status, upstreamCode, pages, durationMs}` (lines 16-22, 51-60).
  - The upstream error code is only kept if it matches `^[a-z_]{1,64}$` (lines 33, 92-93).
  - Fetch errors are caught with a bare `catch` and mapped to a plain kind (lines 80-82), so the original error, which could carry the URL, is never passed on.
- 🟢 **Responses, audit meta and stored state carry no secret.**
  - Responses contain only state, counts and error codes (`route.ts:41,76-89`).
  - Audit meta is `{source, mode, counts}` or field names only, with no email and no credential (`/home/user/simap/src/server/identity/sync.ts:133-140, 179-185, 210-216`).
  - `org_member_sync` stores codes and counts only.
- 🟢 **The deploy step never prints the value.** In `/home/user/simap/deploy/deployment-repo/.github/workflows/deploy-simap.yml`:
  - The secret is passed through `env:` (line 95), not on a command line.
  - It is checked with bash `[[ =~ ]]` (lines 131-137), and the error names only `SIMAP_MMLABS_ORG_MEMBERS_CREDENTIAL`.
  - It is written with `printf '%s'` into a temp file created under `umask 077` (lines 147-148), then `chmod 600` and moved into place.
  - The step has no `set -x` and no `echo` of the value. GitHub masking is a second layer of protection.
  - The check runs before the temp file is created, so a malformed value leaves the old env file unchanged. `scripts/deploy-envfile.test.ts:182-213` covers the unset, valid and malformed cases.

### Where the secret is sent (no SSRF, no redirect)
- 🟢 **The issuer is strictly validated.** `config.ts:11-36` requires exactly `https://<host>`, with no path, userinfo or port. In production it must equal `https://api.mmlabs.online`. Plain `http://localhost:<port>` is allowed only outside production.
- 🟢 **The org id cannot redirect the request.** The org id comes from `ctx.scope.orgId` (`sync.ts:103`), which only `withAuth` creates from the verified token (`/home/user/simap/src/server/http/org-scope.ts:5-6`). It is never taken from the request. `org-members.ts:64` checks it with `isCanonicalUuid` before any fetch, so no path or query injection can move the request to another origin or path. `limit` and `offset` are numbers.
- 🟢 **Redirects are refused.** The fetch uses `redirect: "error"`, `cache: "no-store"` and a 10 s per-page timeout (`org-members.ts:73-79`), so the Bearer header cannot be forwarded to a redirect target. A redirect makes fetch throw, which maps to `identity_unavailable`. The credential travels only in the `Authorization` header, which is what the upstream contract requires.

### Org scoping (R6)
- 🟢 **Every query is scoped to the token's org.** All SQL in `sync.ts` (lines 47-52, 57-66, 81-90, 111-123, 145-159, 165-178, 191-197, 217-225) goes through `orgQuery` with `org_id = $1` bound to the scope org.
- 🟢 **The bulk SQL is safe.**
  - The bulk update joins on `m.org_id = $1 and m.id = x.id` (line 172).
  - The bulk insert takes `org_id` from `$1` (lines 148-153).
  - The leave/return update filters on both `org_id = $1` and `id = any($2)` (lines 194-195).
  - The two template interpolations (`LEASE`, `left ? "now()" : "null"`) are constants, not user input.
  - The plan says `sync.db.test.ts` has a "two orgs" case.

### Auth refusals (R7)
- 🟢 **Only `withAuth` returns 401/403.** Both `GET` and `POST` are wrapped with `withAuth(..., { tier: "manager" })` (`route.ts:35-44, 46-93`).
  - Upstream 401, 403 and 422 map to 502 `identity_unavailable`.
  - Upstream 404 `org_access_denied` maps to 409.
  - Upstream 429 maps to 429 with `Retry-After` clamped to 1-300 s (`org-members.ts:35-38`).
  - The route never returns 401 or 403 itself, so `apiFetch` cannot replay a write after a late 401/403.
  - Domain refusals (`sync_in_progress`, `sync_disabled`) are 409, as R7 requires.

### Validating untrusted upstream data
- 🟢 **Each page is rejected as a whole on any fault** (`/home/user/simap/src/lib/validate/org-members.ts:28-54`). The checks cover:
  - the object shape;
  - `items.length <= limit`;
  - a canonical UUID `user_id`, lower-cased, with no duplicates in the page;
  - status `active` or `disabled` only;
  - for active users, an email of 1-254 characters with an `@` and no whitespace;
  - the display name, passed through `normalizeDisplayName` and set to null if invalid.
- 🟢 **Duplicates across pages, the 50-page cap and the 60 s deadline all fail closed** (`org-members.ts:70, 103-105`). Nothing is applied after a partial read (`sync.ts:104-109`). The apply runs in one transaction with `for update`, and the insert uses `on conflict do nothing`.
- 🟢 **Note (body size):** `res.json()` (`org-members.ts:87`) has no size cap. The 10 s `AbortSignal.timeout` also covers reading the body, and the origin is the pinned Identity issuer, so the risk is low. No change needed.

### Migration (R2)
- 🟢 **The migration is expand-only and has `org_id`.** `/home/user/simap/db/migrations/20261130120000_member_sync.sql` adds a nullable column to `members` (line 4) and creates the new table `org_member_sync` with `org_id uuid primary key` (lines 7-17). It also has a check constraint on `last_result`. There is no destructive change and the previous image never reads either object. The table holds no PII and no credential.

### Other notes
- 🟢 **Note (shared rate limit, follow-up):** any Manager in any org can trigger an upstream read every 60 s (`FRESH_SECONDS.now`, `sync.ts:24`). If Identity rate-limits per app key rather than per org, Managers in many orgs could together use up the shared limit and cause 429s for other orgs. This is limited by the per-org lease and the cooldown. Suggested follow-up: confirm with org-admin-api whether the limit is per key or per org.
- 🟢 **Note (design, already a follow-up):** `left_org_at` is display-only. A member who left keeps simap access until their token expires and can still be assigned. The plan accepts this (A2) and lists it as a follow-up; it is not a defect in this slice.

## Follow-ups (out of scope)
1. Confirm whether Identity's members-read rate limit is per app key or per org. If it is per key, consider a global cooldown across orgs.
2. Optionally cap the size of the upstream response body in `readAllOrgMembers`.
3. Already planned: refuse assignment to members with `left_org_at`, and add a scheduled sync.
