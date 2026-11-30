# SIM-020 consult (api-platform view): members sync and remove-from-org

Read-only. I read the ticket, the upstream answer, CLAUDE.md, `src/server/members/**`, `src/app/api/members/**`, `src/server/identity/config.ts`, `src/proxy.ts`, `src/lib/security/headers.ts`, `src/ui/auth/identityClient.ts` (grep only), `.env.example`, `deploy-simap.yml`, and the members schema grep. I did not open the `docs/spec-v1.md` MEM-01 text or the D16/D34 text beyond the decision table lines. I did not read `with-auth.ts`, `with-auth` tier handling or the `members` table definition in `20261120150000_init.sql` in full.

## Findings

**Existing code**
- `members` has `sub uuid`, `email`, `display_name`, `status` with `check (status in ('active','deactivated'))`. It has a unique `(org_id, sub)`, used by `ensure()` in `src/server/members/members.ts` (insert ... `on conflict (org_id, sub) do nothing`, audit `member.create`, `source: first_visit`).
- There is no "left the org" state. `deactivated` means simap-local deactivation (D34) and is reversible. "Left the org" is a different fact (Identity says the person holds no simap role there) and needs its own state.
- `deactivateMember(db, scope, actorSub, id, release)` in `src/server/members/manage.ts` is the D34 release: one transaction, locks, releases seats and devices, cancels requests and handoffs, sets `deactivated`. It refuses with `409 member_not_empty` unless `release` is true. It is idempotent: `decideDeactivation` returns `noop` when the member is already deactivated.
- `POST /api/members/[id]/deactivate` is `withAuth(..., { tier: "manager" })`. The remove flow needs an Admin-tier route.
- `identityClient.ts` already makes cookie-mode browser calls to Identity (invitations, accept) with `credentials: "include"` and `X-MM-App`. Remove-from-org fits that client; it does not need a new transport.
- CSP: `connect-src 'self' ${identityOrigin}` already includes the Identity origin. It comes from `NEXT_PUBLIC_MM_IDENTITY_BASE` (`src/proxy.ts`, `buildCsp`), and invitations already work through it. Remove needs no CSP change as long as the remove call goes to that same Identity base. The ticket's "add Identity origin to connect-src" is probably already satisfied. Verify this; do not edit the High path `src/proxy.*` unless that check fails.
- `deploy-simap.yml` writes the env file in the `envfile` step, with a Google all-or-none block. `compose.yml` reads `env_file: /Users/mingming/.config/simap/simap.env`. The new variable must be added in that step.
- `.env.example` lists names only. `MMLABS_ORG_MEMBERS_CREDENTIAL` is not in it yet.
- `src/server/identity/config.ts` has `loadIdentityConfig` (issuer, with prod pinned to `https://api.mmlabs.online`). The API base for the server read can derive from the issuer, so there is no new URL env var.

**Upstream contract (from the answer doc)**
- Read: `GET {issuer}/api/v1/apps/simap/orgs/{org_id}/members`, `Authorization: Bearer mmak_...`. Params are `limit` ≤100, `offset`, `status` and `updated_since`. Ordered by `user_id`, so offset paging is stable.
- Fields: `user_id` (= token `sub`), `email`, `email_verified`, `display_name` (nullable), `status` active/disabled, `org_roles`, `joined_at`.
- Disabled users come back with `email` and `display_name` null.
- `updated_since` is additive only and misses removals, so only a full read can detect people who left.
- Rate limit: 60 per 60 s per key and 120 per 60 s per IP, multiplied by the worker count. Invitations reads share the budget.
- Upstream errors: 401, 403 (`app_credential_mismatch`, `app_credential_scope`, `app_disabled`), 404 `org_access_denied`, 422 `org_not_supported`, 429 with `Retry-After`.
- Remove: a browser call (cookie, `Origin`, `X-MM-App: simap`). It returns 204 on success and 404 `member_not_found` on retry, which means done. It deletes the person's simap org roles in that org and revokes their pending invitations. Tokens already issued keep the old roles for up to 12 h; a new `/auth/token` for that org is refused at once.
- Caller rules: needs `simap:org:remove-member`. Cannot remove self, a higher-ranked member (`member_outranks_caller`) or the last owner (409 `last_org_owner`).

## Recommendations

### 1. Sync design (server side, `src/server/identity/sync.ts`, `import "server-only"`)
- **Trigger.**
  - Primary: an on-demand `POST /api/members/sync` (Manager+; the ticket says Managers assign seats, so Manager is the floor). It runs one full read of the caller's org.
  - Scheduled: there is no in-app scheduler or cron in the stack. Do not add one in this ticket. Upstream says "full read at least daily", so cover that with a lazy refresh. When a Manager opens the member picker or members list and the org's `last_synced_at` is older than 24 h, the client or route calls sync. Alternatively use a host cron that calls an internal route with a separate secret; that adds a new credential and surface, so split it out (see Split-outs).
  - Put `last_synced_at` and `last_sync_status` in a small `org_member_sync` table (R6: `org_id`, scoped queries). This is a new migration (R2).
- **Full read, not `updated_since`.** Removals and expiry are invisible to `updated_since`, and a full read is also the only way to mark people who left. Use `updated_since` for nothing in v1.
- **Paging and limits.** `limit=100`, `offset += 100` until a short page. Cap total pages (for example 50 pages = 5000 members) and fail the sync as partial rather than loop. Never mark anyone as left from a partial or failed read; apply the "left" step only after the last page succeeded. Sequential requests only. Honour `Retry-After` on 429 once, then stop and return a refusal. Add a per-org single-flight guard (a Postgres advisory lock `pg_try_advisory_xact_lock` keyed on org, or a row lock on `org_member_sync`) so two Managers clicking do not burn the key's 60/min budget. A concurrent second call returns 409 `sync_in_progress` or the last result. Set a fetch timeout (about 10 s) with `AbortSignal`.
- **Mapping (diff is a pure function in `src/lib/` so it is unit-testable; the ticket's test plan wants this).**
  - Upstream user not in simap: insert `members (org_id, sub=user_id, email, display_name)`, using the same `on conflict (org_id, sub) do nothing` pattern as `ensure()`. `display_name` is the Identity name if present, else `defaultDisplayName(email)`. Leave `profile_confirmed_at` null so the person is still asked for a name on first visit (D17).
  - Upstream user already in simap: do not overwrite `display_name` if `profile_confirmed_at` is set (the person chose it). Otherwise update from Identity. Update `email` only when upstream gives a non-null value.
  - `status: disabled` upstream: email and name are null. If the member exists, keep the local row and mark it `account_disabled` (see below). If it does not exist, skip it: no email means `defaultDisplayName` cannot run, and a disabled account cannot sit anywhere. Do not create rows for disabled users.
  - Local member absent from the full read: mark left. Do not delete (D34), and do not auto-release seats on sync. A seat held by someone who left is a Manager/Admin decision, and the existing "release" flow handles it. Surface it in the UI as "left the org" with the existing deactivation-impact dialog. Reappearance upstream (re-invited) flips them back to active.
- **State for "left the org".** Add it without touching the existing `deactivated` meaning. Preferred: a nullable `left_org_at timestamptz` column (expand-only, previous image keeps working) rather than a third `status` value, because the status check constraint change is a contract change that older images' queries (`status = 'active'`) would mis-treat. Cases to define in the plan:
  - Members with `left_org_at` set behave like deactivated for assignment and login. Access is already blocked by token lag (up to 12 h) and then by Identity refusing the org token.
  - Reappearance clears `left_org_at`.
  - Do not auto-clear `deactivated`; a local deactivation stays until a Manager reactivates.
- **Idempotency.** The sync is a pure function of (upstream full list, local rows), so re-running it is a no-op when nothing changed. Run the diff in one transaction (`withTx`) with `on conflict do nothing` inserts. Write one audit row per sync with counts (`member.sync`, meta `{created, updated, left, returned}`), plus per-member `member.create` with `source: "sync"`. Do not write per-member audit rows for unchanged members. Never put email or the key in audit meta.
- **Security.** The transaction runs only after the whole upstream read has succeeded, so no half-applied sync. Treat upstream strings as untrusted: validate every item with a lib validator (`src/lib/validate/`): UUID `user_id`, email length/shape, `display_name` length and trimmed, `status` in {active, disabled}. Reject the whole response if the shape is wrong.

### 2. New routes and error codes (R1, R7)
- `POST /api/members/sync` (`withAuth`, tier `manager`): all authorization and org-scoping before any call to Identity. Response `{ created, updated, left, total, syncedAt }`, `Cache-Control: no-store`.
- `GET /api/members/sync` (or a field on the members list): `last_synced_at` and status, so the UI can show staleness.
- Remove flow (see section 3) needs `POST /api/members/[id]/release-for-removal` or reuse `deactivate` plus a new `POST /api/members/[id]/removed`. See the sequence below.
- R7 mapping: upstream 401/403/404 must never reach the browser as 401/403 from simap routes, because `apiFetch` would re-send once on those and repeat a write. The sync route runs behind `withAuth` first, so the auth wrapper has already passed when we call Identity. Map upstream failures like this:

| Upstream | simap response |
|---|---|
| 401 `unauthorized` (key bad or revoked), 403 `app_credential_*`, `app_disabled` | 502 `identity_unavailable` (log the upstream code only, never the key), meaning a simap-side misconfiguration |
| 404 `org_access_denied` | 409 `org_not_synced` (not 404, which means not_found elsewhere) |
| 422 `org_not_supported` | 502 or 409 `identity_unavailable` |
| 429 | 429 `rate_limited` with `Retry-After` (this is not an auth code, so it is safe for R7) |
| Timeout, 5xx, bad shape | 502 `identity_unavailable` |
| Config missing | 503 `sync_unavailable` |

- `MMLABS_ORG_MEMBERS_CREDENTIAL` unset: sync returns 503 `sync_unavailable`, and the UI hides the Sync button. Follow the existing "feature off when unset" pattern (`SIMAP_SUPER_ADMIN_ROLE`, Drive).
- Add the new codes to the shared code list or copy file so the UI shows English copy from `src/ui/copy/<feature>.ts` (D36).

### 3. Remove-from-org (Admin; browser call plus server release)
The Identity call is a browser call and the D34 release is a simap server call, so there is no atomic operation. Order them so that every failure state is safe and retryable.

**Recommended order: release first, then Identity remove, then confirm.**
1. Browser: `GET /api/members/[id]/deactivation-impact` (exists) and show the confirmation dialog (seats, devices, requests).
2. Browser: `POST /api/members/[id]/deactivate {release: true}` (exists, but is Manager-tier). Add an Admin-tier variant or an `intent: "remove"` that marks the member `removal_pending` (or reuses `deactivated` and records `removal_requested_at`). The release and deactivation are idempotent (`noop` when already deactivated), so retrying is safe.
3. Browser: `POST {identity}/api/v1/auth/orgs/{org_id}/members/{sub}/remove` with `{account_id}`, cookie, `Origin`, `X-MM-App: simap`, through `identityClient.ts`. The target is the member's `sub` (`members.sub`, not `members.id`). The caller's `account_id` comes from the token `sub`.
4. Browser: on 204 or 404 `member_not_found`, call `POST /api/members/[id]/removed` (Admin tier, idempotent) which sets `left_org_at` and writes audit `member.remove_from_org`. If step 4 fails, the next sync (full read) also sets `left_org_at`, so the system converges anyway. That makes step 4 an optimization, not a correctness requirement.

Why release first: if Identity were removed first and the release then failed, the person would have no org access but still hold seats, and only a manual fix would clear it. Releasing first and failing at step 3 leaves a deactivated member with free seats, which is the same state a Manager produces today and is recoverable (retry remove, or reactivate). Releasing is also the only step simap fully controls.

**Failure and retry handling in the UI.**
- 404 `member_not_found` = done (continue to step 4).
- 429 `rate_limited`: show "try again in N s" using `Retry-After`.
- 401 `session_invalid`: the existing sign-in recovery.
- 403 map to messages: `org_remove_member_forbidden` or `org_access_denied` = "your account cannot remove members"; `self_removal_forbidden`, `member_outranks_caller`, `org_member_remove_unavailable` (org owner role not set, an ops problem) each get distinct English copy; `origin_not_allowed` = ops problem, show a generic error and log the code.
- 409 `last_org_owner`: "cannot remove the last owner".
- The browser does not get the simap session's 401/403 semantics from these, because they come from Identity directly, not from simap routes. R7 is therefore not violated, but never forward an Identity code through a simap route unchanged.
- Pre-check in simap where possible: self-removal is checked in the existing `cannot_deactivate_self` logic. Keep it so the user gets the refusal before the release step.
- After a failed step 3, show the member as "removal pending" with a Retry button that re-runs only steps 3 and 4. Persist this with `removal_requested_at` so the state survives a reload.

**Token lag.** Up to 12 h after removal the person's token still carries `org_roles`, so `withAuth` still accepts them. The acceptance criterion says they lose org access "at token expiry", which matches. The simap side closes the gap early: a member with `deactivated` or `left_org_at` is already refused by the existing `member_deactivated` check, so the person is locked out of simap immediately even while the token is valid. Make sure `withAuth`/`getOrCreateMember` also refuses `left_org_at` rows (and does not re-create the row via `ensure()`, which is skipped because the row exists). Add this in the plan and a test. Also be aware of the super-admin D86 path: such a user has no row.

### 4. CSP and origins
- No `connect-src` change expected, as noted above (the Identity origin is already allowed and invitations already use it). The plan should include a check that the remove URL base equals `NEXT_PUBLIC_MM_IDENTITY_BASE` and a test with `buildCsp` that `connect-src` contains the Identity origin. If Ming's note says the CSP needs a change, it is a High path edit and needs plan approval. Prefer no edit.
- M-99 (origin registration) is done for `https://simap.mmlabs.online`. `http://localhost:3000` works only against a local API. Add a note in the README or dev docs that remove is not testable against production from localhost.
- The server read has no CORS and no browser origin.

### 5. Credential handling (`MMLABS_ORG_MEMBERS_CREDENTIAL`, R3)
- Read only in `src/server/identity/sync-config.ts` (server layer), at call time, never at import time, never with the `NEXT_PUBLIC_` prefix, never in `next.config` `env`. Add a `loadMembersCredential(env)` that validates the format `^mmak_[0-9a-f]{16}_[A-Za-z0-9_-]{43}$` and throws a config error whose message never contains the value (same as `IdentityConfigError`). Unset or empty = feature off.
- Never log the key, the `Authorization` header or a request object. Log only `{ orgId, status, upstreamCode, durationMs }`. Wrap fetch errors so the thrown error has no header or URL with secrets. Never include it in audit meta, API responses or error text. The key is sent only as the `Authorization` header (query, body and cookie are refused upstream).
- Never send the key to any host except the Identity issuer origin from `loadIdentityConfig`. Build the URL as `${issuer}/api/v1/apps/simap/orgs/${orgId}/members`, with `orgId` taken from the verified token (R6), not from request input. Use `encodeURIComponent` or validate it as a UUID. Set `redirect: "error"` on the fetch so a redirect cannot leak the header.
- A test asserts the credential value does not appear in any response body, thrown error message or audit meta (use a canary value).
- Rotation (upstream): issue a second key, update the deployment secret, rerun deploy, revoke the old `key_id`. Document this in `docs/go-live.md`.
- `.env.example`: add `MMLABS_ORG_MEMBERS_CREDENTIAL=` with a one-line comment ("server only; deployment secret SIMAP_MMLABS_ORG_MEMBERS_CREDENTIAL; unset = member sync off"). Names only.

### 6. `deploy-simap.yml` wiring (deployment repo copy under `deploy/deployment-repo/`)
- In the `envfile` step `env:` add `MMLABS_ORG_MEMBERS_CREDENTIAL: ${{ secrets.SIMAP_MMLABS_ORG_MEMBERS_CREDENTIAL }}`.
- Optional but cheap: validate with `re_key='^mmak_[0-9a-f]{16}_[A-Za-z0-9_-]{43}$'` and on mismatch print only the secret name (`SIMAP_MMLABS_ORG_MEMBERS_CREDENTIAL`), error, do not change the env file, same as the Drive block. It is independent of the Drive all-or-none logic: empty = skip, set and malformed = fail.
- When set, append `printf 'MMLABS_ORG_MEMBERS_CREDENTIAL=%s\n' "$MMLABS_ORG_MEMBERS_CREDENTIAL" >> "$tmp"` before the `chmod`. Because the file is rebuilt from scratch each time, an unset secret means the variable disappears, which is consistent with "feature off".
- Update the header comments (the step 2 list and the Secrets paragraph), `deploy/deployment-repo/README.md` (the Drive paragraph) and `docs/go-live.md` step 5 (name only, never the value).
- Note that the `changed` output already triggers the app recreate when the env file changes. The ticket says to rerun deploy-simap by `workflow_dispatch` after release.
- The `deploy/deployment-repo/` files are a copy; the real change lands in the deployment repo, so check whether the PR here is only the copy and whether Ming syncs it.

### 7. Tests (R5)
- Unit: sync diff (new, existing with confirmed name, existing unconfirmed, disabled upstream, left, returned, empty upstream list, duplicate `user_id`); response validator; credential loader (format, unset, message without value); URL builder; upstream error mapping; paging loop (short page end, page cap, 429 once).
- DB (`pnpm test:db`): sync transaction, `left_org_at` set/cleared, no change on a failed or partial read, org scoping (two orgs), `removed` route idempotent.
- Route tests with a mocked `fetch`; assert no 401/403 from the sync routes other than from `withAuth`.
- CSP test (see section 4). Keep `.claude/loop.config.md` Checks in sync if a new script is added.

## Risks
- **Empty or truncated upstream read marks everyone as left.** Example: the key is scoped wrongly, or the org lost all simap roles. Mitigation: apply "left" only after a complete read, and refuse to mark more than a threshold (for example all members at once when the upstream returns 0) without an explicit confirm; at minimum log a loud warning and require the Admin tier for a sync that would mark more than N. Note that upstream returns 404 `org_access_denied` for an org with no simap members, so an empty org is an error, not an empty list.
- **Missing-from-read is not removed from the org in every case.** Role expiry is also invisible. Treat "left" as "currently holds no simap role", which is the correct meaning for access.
- **Rate-limit exhaustion**: 60/min per key is shared by the invitations read. A large org needs one page per 100 members; 5000 members = 50 requests. Single-flight and per-org cooldown (for example refuse a second sync within 60 s unless the Admin forces it) protect the budget. The IP limit applies per egress IP, so other apps on the same host share it.
- **Remove is not atomic across simap and Identity**; the order above bounds the damage. The remaining gap is a person who is deactivated in simap but still holds an org role upstream. That is the existing "deactivated" state, so it is acceptable.
- **12 h token lag** means the person can still reach Identity-authorized screens elsewhere; simap blocks them locally via the member status check, but only if that check is made on `left_org_at` as well. Treat it as a required test.
- **First-visit race**: `ensure()` and the sync both insert with `on conflict do nothing`; both are safe. A sync that runs while a person first visits does not duplicate.
- **PII**: the sync stores emails of people who never opened simap. This is intended (the spec says assign seats to them), but note it in the privacy text if one exists. Disabled users arrive with null email.
- Editing `deploy-simap.yml` or `src/proxy.*`, and the new migration, are High-path or plan-gate items. Check `.github/risk-tiers.yml`; the ticket's gate is already `plan-approval`.

## Open questions
1. Role to trigger sync: Manager+ (my recommendation, because Managers assign seats) or Admin only? Is on-demand plus lazy-daily refresh acceptable, or does Ming want a real scheduled job (host cron hitting an internal route)?
2. Should "left the org" be a new column (`left_org_at`, my recommendation) or a new status value? Does a person who left keep their seats until an Admin releases them (my recommendation), or should sync release them automatically using the D34 path?
3. Should the remove button require the member to be `deactivated` first (the existing release dialog), or be one combined action (release then remove) in the UI? I recommend one dialog that runs the steps in order.
4. Does the Admin tier in simap (`org_roles` from the token) match the upstream `simap:org:remove-member` holder exactly? If a simap Admin lacks the upstream permission (M-43 grants it to `simap:admin`), the call fails with `org_remove_member_forbidden`; confirm M-43 is done (the ticket says M-42, M-98 and M-99 are done but is silent on M-43).
5. Display names: upstream `display_name` is now available (USR-33). Should sync overwrite a local display name when the member never confirmed one? I assumed yes, and no when `profile_confirmed_at` is set.
6. Confirm `NEXT_PUBLIC_MM_IDENTITY_BASE` equals the issuer origin in production, so the CSP needs no change.

## Split-outs (follow-up tickets, R4)
- A scheduled daily sync job (cron or internal route with its own secret): separate surface and credential.
- Showing pending invitations from Identity (USR-31) in the invitations list, replacing the simap-local list: out of scope here.
- Using the `name` token claim (USR-32) to refresh names at sign-in: out of scope.
- Auto-release of seats for people who left, if Ming wants it: a policy decision, start with manual.
- Optionally split the ticket in two PRs: (a) sync (server read, migration, route, key config, deploy wiring) and (b) remove-from-org (UI flow, admin route, `left_org_at` enforcement). Both share the `left_org_at` migration, so put the migration and the member-status enforcement in (a). Size M is realistic only if the UI work is thin; the removal UI plus the sync UI is closer to L.

Files relevant: `/home/user/simap/work/tickets/SIM-020/ticket.md`, `/home/user/simap/docs/requests/org-admin-api-org-members.md`, `/home/user/simap/src/server/members/manage.ts`, `/home/user/simap/src/server/members/members.ts`, `/home/user/simap/src/app/api/members/[id]/deactivate/route.ts`, `/home/user/simap/src/server/identity/config.ts`, `/home/user/simap/src/ui/auth/identityClient.ts`, `/home/user/simap/src/proxy.ts`, `/home/user/simap/src/lib/security/headers.ts`, `/home/user/simap/deploy/deployment-repo/.github/workflows/deploy-simap.yml`, `/home/user/simap/.env.example`, `/home/user/simap/docs/go-live.md`, `/home/user/simap/db/migrations/20261120150000_init.sql`.
