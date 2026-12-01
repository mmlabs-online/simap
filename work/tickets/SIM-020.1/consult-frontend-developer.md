# Consult — frontend-developer — SIM-020.1

Consult report for SIM-020.1 (frontend/UI + browser-to-Identity flow). Read-only. I read the code and the parent plan. I ran nothing.

## Findings

**Existing pieces to reuse**
- `deactivateMember(db, scope, actorSub, id, release)` in `/home/user/simap/src/server/members/manage.ts` (L362-493) is already one transaction.
  - It locks the member row, then rooms, then seats, and recomputes the impact under lock.
  - `decideDeactivation` in `src/lib/members/deactivation.ts` refuses self first, with 409 `cannot_deactivate_self`. That happens before any write, which meets the "self-removal refused before any write" criterion server-side.
  - A member who is already deactivated gives `noop`, so a retry is cheap and idempotent. A `noop` still returns the member's data, but the `sub` is not in `MemberDto`, so the new route must read `sub` itself.
  - `lockMember` already selects `sub`.
- `/home/user/simap/src/app/api/members/[id]/deactivate/route.ts` is the template for the new routes. It validates the uuid, gets the pool, calls `readJson`, and uses `withAuth(..., { tier: ... })`. It currently uses `tier: "manager"`. The new routes must use the Admin tier. I did not confirm the exact tier string; check `src/server/http/with-auth.ts`.
- `/home/user/simap/src/app/api/members/[id]/deactivation-impact/route.ts` and the `DeactivateMemberDialog.tsx`, `deactivate-flow.ts` and `members-api.ts` files in `src/ui/members` give the "existing confirm dialog" step.
  - `deactivateStep` and `releaseFor` already map the impact to the `release` flag.
  - The removal dialog should reuse `impactLines`. It needs its own copy in `src/ui/copy/members.ts` (D36).
- `member_sync` (`db/migrations/20261130120000_member_sync.sql`) already added `members.left_org_at`. `src/server/identity/sync.ts` (L189-201) writes it with the audit actions `member.left_org` and `member.returned_to_org`.
  - The sync clears `left_org_at` when the member reappears in the Identity read.
  - The `/removed` route should be a conditional update: set `left_org_at = coalesce(left_org_at, now())`.
  - It should write an audit entry only on the first change, so a repeat call writes nothing and stays idempotent.
- `src/ui/auth/identityClient.ts` has a private `post(path, body, mode, signal)` helper.
  - Mode `"cookie"` already sends `credentials: "include"` and `X-MM-App`.
  - The helper already skips `res.json()` on 204.
  - The `invite` and `acceptInvitation` methods are the pattern to copy. Add `removeMember({ accountId, orgId, userId })` to the `IdentityClient` interface and the implementation, with a timeout of about 15 s like `INVITE_TIMEOUT_MS`.
  - `post` always throws via `toAuthError`. That drops any 404 detail apart from the code, which is fine, because `member_not_found` only needs to be recognised by its code.
- `src/ui/invitations/InvitePeople.tsx` (L55-110) is the closest precedent for Identity call then simap record, including the `retryRecord` pattern and `getAuthRuntime()` → `rt.store.accountId()` / `rt.store.orgId()` / `rt.client`. It also uses a `busy` ref to block double clicks. Copy that structure for the removal flow.
- Error-code gaps in `/home/user/simap/src/lib/identity/errors.ts` and `types.ts`:
  - `SERVER_AUTH_ERROR_CODES` already has `session_invalid`, `rate_limited`, `org_access_denied` and `validation_error`.
  - It lacks `org_remove_member_forbidden`, `self_removal_forbidden`, `member_outranks_caller`, `org_member_remove_unavailable`, `last_org_owner` and `member_not_found`.
  - `origin_not_allowed` is deliberately excluded, with a comment saying it signals misconfiguration. Anything not in the list becomes `unknown`.
  - So the AC "Identity refusals show English messages" needs the allow-list extended and `AuthErrorCode` in `types.ts` extended. I did not read `types.ts`.
  - It also needs copy, probably in the file behind `authErrorMessage`. I did not locate it. Decide whether `origin_not_allowed` joins the list or gets a removal-specific mapping. The ticket's copy list includes it, so it must reach the UI.
  - `retryAfterSeconds` is already parsed for `rate_limited`, so Retry can show a wait.
- `proxy.ts` builds CSP from `identityOriginFrom(identityBaseFrom(...))` and `buildCsp`. The ticket expects no edit and only a test that `connect-src` contains the Identity origin. Put the test next to the `buildCsp` tests in `src/lib/security`.
- The browser call is a cookie-mode call with the account's session. The path is `/auth/orgs/{orgId}/members/{sub}/remove`, relative to `baseUrl`. Identity's docs write `/api/v1/auth/...`, so check what `baseUrl` already includes. The existing `/auth/...` paths suggest `baseUrl` ends in `/api/v1`, but I did not verify this in `src/lib/identity/config.ts`.

**Gaps**
- `MemberDto` has no `sub` and no removal-pending flag. The list and detail queries (`memberSelect`) need `m.removal_requested_at` added so the UI can show "removal pending". Do not expose `sub` in the DTO. Return it only from the removal route (Admin only).
- The ticket says "returning the member's `sub`". It is the Identity user id used as `{sub}` in the URL. Confirm that `members.sub` is always the Identity `user_id`. The sync `read` uses `user_id`, so this is likely true. Dev-token members may have a fake sub; this is untestable in production from localhost.

## Recommendations

1. **Migration** (R2, expand-only): `alter table members add column removal_requested_at timestamptz null`. Do not edit the SIM-020 migration. `scripts/schema-check.mjs` lists the real schema, so add the column there (it appeared in the grep for these identifiers).
2. **`POST /api/members/[id]/removal`** (Admin; body empty or `{}` validated strictly like `validateDeactivateBody`).
   - Run `deactivateMember(..., release: true)` and the `removal_requested_at = coalesce(removal_requested_at, now())` write in one transaction. Preferably add a thin `requestMemberRemoval` in `manage.ts` that wraps the same tx body. Calling `deactivateMember` and then a separate update gives two transactions.
   - Add an audit entry `member.removal_requested`, and return `{ sub, member }`.
   - Use only domain codes: 404 `not_found`, 409 `cannot_deactivate_self`, 400 `invalid_request`. Do not return upstream 401/403 (R7). The auth wrapper emits 401/403 before any side effect.
   - Make the retry path cheap. If the member is already deactivated and the request is already recorded, return `sub` again with no writes.
3. **`POST /api/members/[id]/removed`** (Admin): `update ... set left_org_at = coalesce(left_org_at, now()), updated_at = now() ... where org_id = $1 and id = $2`, with an audit entry only when it changed. Decide whether to clear `removal_requested_at`.
   - Clearing it lets the pending state be derived as `removal_requested_at is not null and left_org_at is null`.
   - Leaving it keeps history and works with the same derivation.
   - Either way, pick one rule and test it. The UI state must be derived from the two columns, not stored.
   - Also decide what `/removed` does for a member who is not deactivated or whose removal was never requested. Recommend refusing with 409 (domain code), so a stray call cannot mark an active member as left.
4. **UI step machine.** Put it in a pure module such as `src/ui/members/removal-flow.ts` (unit-testable per the test plan). States:
   - `confirm` → `releasing` → `identity` → `recording` → `done`.
   - The failure states are `releaseFailed` (nothing sent to Identity), `identityFailed` (pending, retryable) and `recordFailed` (Identity is done; retry only the `/removed` call).
   - The rules:
     - 204 or `member_not_found` goes to recording.
     - Any other Identity error, including network, goes to `identityFailed`.
     - A `/removal` failure never calls Identity.
   - Retry from a "removal pending" row calls `/removal` again, since the route is idempotent and returns the `sub`. This avoids caching the `sub` in the browser across reloads.
   - Block double submit with a `busy` ref like `InvitePeople`.
5. **"Removal pending" display.** Add the pill and a Retry action on the Members row or detail, driven by the DTO. Reuse the pill from the SIM-020 `leftOrgAt` work in `MembersView.tsx`. I did not read that file. Reactivating a member with `removal_requested_at` set should be refused or should clear the request, or the row would show deactivated, pending and active at once. Decide and test it. The existing `reactivateMember` has no such check.
6. **Admin-only gating in the UI.** Show the Remove action only for the Admin tier, using the same tier helper the Members page already uses. Also hide it for the signed-in member's own row. Identity rejects self-removal with `self_removal_forbidden`, and simap should refuse before any write, as `deactivateMember` already does.
7. **Copy.** Put the remove dialog, pending state and the nine error messages in `src/ui/copy/members.ts` or a new `src/ui/copy/removal.ts`. The messages should be actionable. For example, `org_remove_member_forbidden` means the caller lacks the removal permission, and `member_outranks_caller` means the person holds a higher role. Add a note that access ends at token expiry (up to 12 h) in the done state. This meets criterion 1 honestly.
8. **Tests.**
   - Unit: the step state machine, error-code mapping (every code, plus `unknown`), `identityClient.removeMember` with fake fetch (URL, body `{account_id}`, `credentials: "include"`, `X-MM-App`, 204 and 404 handling), and the CSP `connect-src` test.
   - DB: `/removal` (release, `sub` returned, idempotent retry, non-Admin 403, self 409 with no writes, other-org id gives 404), `/removed` (idempotent, audit written once, org scoped, non-Admin refused), and the interaction with sync (a later full read marks the same member left without a duplicate audit entry).
   - Follow the existing `manage.db.test.ts` and `sync.db.test.ts` patterns.

## Risks
- **Partial failure window.** The member is deactivated and released but still has Identity access until expiry. This is acceptable per the ticket, but the pending state must survive page reloads. That is why `removal_requested_at` is server-side and the UI must not rely on in-memory state.
- **Retry after success.** Identity returns 404 `member_not_found` on retry. Treat it as done. A bug would show up as "removal failed" for people who are already removed.
- **Session loss mid-flow.** The Identity call needs a live Identity cookie session. If the session expires, `session_invalid` arrives. Show a message and keep the pending state. Do not log the user out, and note that `apiFetch`'s 401 retry is separate from this call.
- **R7.** A late 401/403 from a simap route after the `/removal` write could cause `apiFetch` to re-send once. The `/removed` route and `/removal` route are idempotent, which protects against that, but the routes must keep the 401/403 codes in the auth wrapper only. Never forward an Identity error code through a simap route.
- **Localhost.** Not testable against production Identity from `http://localhost:3000` (CORS/origin). Manual testing needs a local org-admin-api with the origin registered. Say so in the PR.
- **Account id.** `{account_id}` in the body is the caller's account from `rt.store.accountId()`, not the removed person's. Easy to mix up. Add a unit test for it.
- **Rate limits.** Identity returns 429 with `Retry-After`. Disable Retry for that many seconds, or show the wait.
- **Sync interaction.** Between `/removal` and Identity success, the sync still sees the member. Its `returned` branch clears `left_org_at`, which is correct but could briefly un-mark a member whose removal succeeded in Identity but whose `/removed` call failed. The next sync fixes this, since the member is then missing from the read.

## Open questions
1. Does `members.sub` always equal the Identity `user_id` for synced and visited members? What about dev-token members?
2. Should `/removed` refuse (409) when the member is not deactivated or has no removal request, or accept any call from an Admin?
3. Should `removal_requested_at` be cleared by `/removed`, by reactivation, or never? What should reactivating a member with a pending removal do?
4. Is `origin_not_allowed` supposed to be shown to the user, even though the code comment lists it as a misconfiguration code? The ticket lists it, so I assume yes.
5. Does `baseUrl` already end in `/api/v1`? I did not verify this in `src/lib/identity/config.ts`.
6. Which tier name does the Admin routes' `withAuth` take? The existing routes use `"manager"`; I did not look up the Admin constant.

Files read: `/home/user/simap/work/tickets/SIM-020.1/ticket.md`, `/home/user/simap/src/server/members/manage.ts`, `/home/user/simap/src/lib/members/deactivation.ts`, `/home/user/simap/src/app/api/members/[id]/deactivate/route.ts`, `/home/user/simap/src/app/api/members/sync/route.ts`, `/home/user/simap/src/ui/auth/identityClient.ts`, `/home/user/simap/src/lib/identity/errors.ts`, `/home/user/simap/src/ui/invitations/InvitePeople.tsx`, `/home/user/simap/src/ui/members/deactivate-flow.ts`, `/home/user/simap/db/migrations/20261130120000_member_sync.sql`, `/home/user/simap/docs/requests/org-admin-api-org-members.md` (remove section), and the split proposal in `/home/user/simap/work/tickets/SIM-020/plan.md`.
