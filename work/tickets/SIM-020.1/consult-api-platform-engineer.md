# Consult — api-platform-engineer — SIM-020.1

Consult report for SIM-020.1 (API platform view). I read the code but did not run any checks or tests.

## Findings
1. **`deactivateMember` already does the release.** `src/server/members/manage.ts:362` runs one transaction with lock ordering.
   - `release=true` frees seats and devices, ends presence, and cancels pending requests and handoffs.
   - It writes a `member.deactivate` audit entry.
   - It returns a `noop` for a member who is already deactivated, so a retry of the first step is safe.
   - It refuses self-deactivation with 409 `cannot_deactivate_self`, before any write. That covers the "self-removal refused" criterion.
   - It does not take `sub` or `left_org_at` into account. Its return value is a `MemberDto`, so the new route must also return `sub`. Check whether `MemberDto` already exposes it; if not, add it in the route, not in the DTO that the Members list shares.
2. **The existing deactivate route is Manager tier.** `src/app/api/members/[id]/deactivate/route.ts` uses `{ tier: "manager" }`. The new removal route and the `removed` route must use `{ tier: "admin" }`, which other routes already use (for example `src/app/api/audit/route.ts`). The Admin check must come from `withAuth`, so any 401 or 403 happens before the write (R7).
3. **The Identity error codes are missing from the client.** `SERVER_AUTH_ERROR_CODES` in `src/lib/identity/errors.ts:7` is an allow-list. Anything else becomes `unknown`.
   - It excludes `origin_not_allowed` on purpose, and the ticket asks for copy for that code, so the exclusion has to change.
   - These codes are absent and need adding to the list and to `AuthErrorCode` in `src/lib/identity/types`: `org_remove_member_forbidden`, `self_removal_forbidden`, `member_outranks_caller`, `org_member_remove_unavailable`, `last_org_owner`, `member_not_found`, `origin_not_allowed`.
   - `org_access_denied`, `session_invalid` and `rate_limited` are already present. `rate_limited` already carries `retryAfterSeconds`.
   - Without this change every refusal shows the generic message, which fails the "English messages" criterion.
   - The existing tests assert the allow-list contents, so expect updates there.
4. **`identityClient` has a close model to copy.** `invite()` in `src/ui/auth/identityClient.ts:266` does a cookie-mode POST to `/auth/orgs/{org}/invitations`. It validates UUIDs, uses a timeout, and adds `X-MM-App`.
   - `removeMember({accountId, orgId, userId})` should do the same: POST `/auth/orgs/{org}/members/{sub}/remove` with body `{account_id}`.
   - The shared `post()` helper skips JSON parsing on 204, so 204 works as is.
   - `userId` is the member's `sub`. It may not be a UUID, so confirm the format before applying `UUID_RE` to it. Always `encodeURIComponent` it.
   - A 404 `member_not_found` must resolve as success in the client or the controller, in one place only.
5. **The Identity URL base.** The contract says `{identity}/api/v1/auth/...`. The existing client uses `baseUrl + "/auth/..."`, so `baseUrl` presumably already includes `/api/v1`. The CSP test default `https://api.mmlabs.online` fits this. Verify that in `runtime.ts`.
6. **CSP.** `src/lib/security/headers.ts:38` already puts the Identity origin in `connect-src`, and `headers.test.ts:28` has a related test. The ticket asks for a test that the origin is present, so extend that test and leave `src/proxy.ts` alone.
7. **Sync interaction.** `src/server/identity/sync.ts:194` sets `left_org_at = now()` for members missing from the Identity read and clears it for members who return.
   - Two writers will now set `left_org_at`, so the `removed` route should not conflict with sync.
   - Between the Identity call and the `removed` call, a sync could set `left_org_at` first. The `removed` route must therefore be idempotent. Use `left_org_at = coalesce(left_org_at, now())`, and write the audit entry only on the first transition, or write it with a flag in `meta`.
   - If Identity removed the member, a later sync keeps `left_org_at` set. That is the desired result.
   - `removal_requested_at` should stay set after completion, or be cleared by `removed`. Pick one. Keeping it set is simpler and gives history. Define "removal pending" as `removal_requested_at is not null and left_org_at is null`.
   - Sync must not clear `removal_requested_at`. A returning member (re-invited) clears `left_org_at`. In that case also clear `removal_requested_at`, or the member shows as pending forever. Decide this explicitly.
8. **Route naming differs between documents.** The parent plan says `POST /api/members/[id]/removal`. The ticket says only "a new Admin route". Use `/removal` and `/removed`, so the two are not confused.
9. **R6 for `removed`.** Scope by the token's org and load the member by `id` in `org_id`. A member from another org must give 404. DB tests must cover this.

## Recommendations
- **Migration (R2).** Add `members.removal_requested_at timestamptz null` as a forward-only expand migration in the same style as `20261130120000_member_sync.sql`. Add a check to `scripts/schema-check.mjs`, which already checks `left_org_at` at line 1287.
- **Step order, and what each failure leaves behind:**
  1. Dialog fetches `deactivation-impact`. That route is Manager tier today. Admin can call it, so no change is needed.
  2. `POST /api/members/[id]/removal` (Admin) runs `deactivateMember(release:true)`, sets `removal_requested_at = coalesce(removal_requested_at, now())`, and returns `{sub}`.
     - Make this one transaction. Either extend `deactivateMember` with an option or run the update in the same `inTx`. A release failure then rolls back and Identity is never called.
     - It must be idempotent on retry: a member who is already deactivated still returns `sub` and sets the marker.
     - Do not return `member_not_empty` with `release:true`. The existing `decideDeactivation` handles that.
  3. The browser calls `identityClient.removeMember`. On a 204 or `member_not_found`, continue. On any other error, stop. The member stays deactivated with `removal_requested_at` set, which is the "removal pending" state.
  4. `POST /api/members/[id]/removed` (Admin) sets `left_org_at` and writes the `member.removed` audit entry once.
     - If step 4 fails, Identity has already removed the member. Retry then re-runs steps 2 to 4 safely: step 2 no-ops, Identity answers 404 and counts as done, and step 4 retries.
     - A sync would also fix it eventually.
- **R7.** Route handlers must never forward Identity's 401/403 codes. The browser handles Identity errors on its own. The simap routes only return their own domain codes (404, 409, 422, 503) after `withAuth`.
  - Keep the two Identity-bound steps (calling Identity, then calling `removed`) in a UI controller that is separate from the dialog component, as `acceptController.ts` does. That keeps the step state machine unit-testable.
  - `apiFetch` re-sends once on 401/403 from simap. Steps 2 and 4 are idempotent, so this is safe, but test that explicitly.
- **Pending state UI.**
  - Add a derived `removalPending` field to `MemberDto` (it needs `removal_requested_at` and `left_org_at`).
  - Show a pill and a Retry button for Admins only.
  - Retry skips the dialog and starts at step 2, because the impact is already empty.
  - Copy goes in `src/ui/copy/members.ts`, and error copy in the existing Identity-error copy table. Do not interpolate server text.
- **Copy for the Identity refusals.** `rate_limited` should say how long to wait when `retryAfterSeconds` is present. `origin_not_allowed` should read as an environment or configuration problem, for example "This app's address isn't registered with mmlabs Identity", not a user error. `session_invalid` should prompt sign-in again and not auto-retry the removal. `last_org_owner` and `member_outranks_caller` are permanent for that member, so do not offer a pointless Retry.
- **Tests.**
  - Unit (Vitest):
    - Controller state machine: each step fails and succeeds, 404 counts as done, retry resumes at the right step.
    - Error mapping: each of the nine refusal codes reaches the right message, and an unknown code gets the generic message.
    - `removeMember` URL, headers, body and `encodeURIComponent`.
    - CSP `connect-src` contains the Identity origin.
  - DB (`pnpm test:db`):
    - `removal`: admin only, a Manager gets 403, releases and returns `sub`, self-removal gets 409 with no write, an idempotent second call, another org gets 404, and a release failure leaves no marker.
    - `removed`: sets `left_org_at`, one audit entry across two calls, another org gets 404, and it is Admin only.
    - Add a migration-smoke / `schema:check` item.
- **Docs.** Add a `docs/go-live.md` note that Identity's allowed origin `https://simap.mmlabs.online` must be registered, and that `simap:org:remove-member` must be granted to `simap:admin` (upstream M-43). If M-43 is not done, step 3 returns 403 `org_remove_member_forbidden` for every Admin.

## Risks
- **Upstream setup not yet confirmed.** M-43 and the origin registration are Ming-side steps. Check `work/ming-todo.md` for their status. Without them the feature fails in production with a confusing refusal.
- **Token lag.** The member keeps access for up to 12 hours. The UI should say so after removal (the ticket already states it in the acceptance criteria).
- **Browser-side step 3 is not atomic with server state.** If the tab closes between steps 2 and 3, the member stays "pending", which is safe. There is no background job to finish it. This is acceptable, because a sync does not detect removals the same way and Retry is manual.
- **`origin_not_allowed` change.** The client treats it as a bug/misconfiguration code today. Moving it into the accepted list affects existing auth flows (login, join, invite) that rely on the current `unknown` fallback. Check those flows and their tests before changing the shared list. A safer option is a separate list for the remove call.
- **Rank rule.** `member_outranks_caller` comes from Identity roles. Simap cannot pre-check it, because role changes from simap are out of scope. The member is already released and deactivated by then, so this leaves a deactivated member who could not be removed. Retry never succeeds, and the Admin needs a way out. The reactivate route already exists (Manager tier), so mention it in the copy.
- **Manual testing.** It needs a local org-admin-api, since localhost cannot be registered in production.

## Open questions
1. Does a `removed` member have to be shown differently from a plain deactivated one, beyond the existing `leftOrgAt` pill from SIM-020? The ticket says only "removal pending".
2. Should the removal route also accept already-deactivated members that still hold seats or devices? That can happen after a deactivation without release, which `member_not_empty` normally blocks. Recommend yes, with `release:true` always.
3. Is `sub` a UUID format? That decides the validation in `removeMember`.
4. Should reactivating a member with `removal_requested_at` set and no `left_org_at` clear the marker? Recommend yes, and also clear `left_org_at` on a returning member.
5. Where does `accountId` come from? `accountId.ts` and `orgId.ts` exist in `src/ui/auth`. Confirm the dialog controller can read both the same way `InvitePeople.tsx` does.

Relevant files:
- `/home/user/simap/src/server/members/manage.ts`
- `/home/user/simap/src/app/api/members/[id]/deactivate/route.ts`
- `/home/user/simap/src/lib/identity/errors.ts`
- `/home/user/simap/src/ui/auth/identityClient.ts`
- `/home/user/simap/src/ui/members/deactivate-flow.ts`
- `/home/user/simap/src/ui/members/DeactivateMemberDialog.tsx`
- `/home/user/simap/src/server/identity/sync.ts`
- `/home/user/simap/src/lib/security/headers.ts`
- `/home/user/simap/db/migrations/20261130120000_member_sync.sql`
- `/home/user/simap/scripts/schema-check.mjs`
