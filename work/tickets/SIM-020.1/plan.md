Status: READY

# Plan — SIM-020.1: Remove a member from the org (Admin) with the D34 release

## Scope summary
- `docs/spec-v1.md` MEM-01 (lines 395-399): "An Admin can **remove a member from the org** (their org roles in
  Identity). This needs an Identity endpoint ..." and "Deactivating or removing a member who still occupies seats or
  owns placed devices warns with the counts and offers to release the seats and return the devices to inventory in the
  same step (D34)." Also line 391: "simap never deletes an Identity account; only the admin portal does (D34)."
- `work/decisions.md` D34: "Members are never deleted in simap: Manager+ deactivate (simap-local) or an Admin removes
  them from the org; only the admin portal deletes accounts. ... Removing from the org needs a new Identity endpoint".
  D16 (b) is the members endpoint that SIM-020 shipped. D36: UI copy is English, in `src/ui/copy/<feature>.ts`.
- Upstream contract: `docs/requests/org-admin-api-org-members.md` lines 103-119, "Remove from org (USR-30)":
  - "`POST /api/v1/auth/orgs/{org_id}/members/{user_id}/remove`, body `{account_id}` (the caller's account;
    `{user_id}` is the person removed)"
  - "Made from the browser with the user's Identity sign-in cookie: `credentials: "include"`, the request `Origin` and
    `X-MM-App: simap`."
  - "Success: `204`, no body."
  - Errors: "401 `session_invalid`; 403 `origin_not_allowed`, `email_unverified`, `org_access_denied`,
    `org_remove_member_forbidden`, `self_removal_forbidden`, `member_outranks_caller`, `org_member_remove_unavailable`;
    404 `member_not_found` (also on a retry after success: treat as done); 409 `last_org_owner`; 422
    `org_not_supported`, `validation_error`; 429 `rate_limited` (honour `Retry-After`)."
  - "tokens issued before a removal keep the old `org_roles` for up to 12 h in production".
- `work/tickets/SIM-020/plan.md` → `## Split proposal`, SIM-020.1 outline (steps 1-4, the copy list, the "removal
  pending" state with Retry, and the CSP test).
- Ticket scope bullets 1-6 and acceptance criteria 1-5 (quoted in the table below).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | "Removing a member releases their seats and devices, then removes them from the org in Identity. They lose org access at token expiry (up to 12 h)." | `src/lib/members/removal-flow.test.ts` › "happy path calls request, Identity, record in that order with the returned sub" and "Identity is called only after request succeeds". `src/server/members/manage.db.test.ts` › "requestMemberRemoval releases seats and devices, deactivates, sets removal_requested_at and returns sub". `src/ui/auth/identityClient.test.ts` › "removeMember: cookie POST to /auth/orgs/{org}/members/{sub}/remove with {account_id}". The done copy names the 12 h lag: `src/ui/members/remove-flow.test.ts` › "done message mentions the token lag". The real Identity call goes under Ming verification. |
| 2 | "Every failure leaves a safe, retryable state. A release that fails sends nothing to Identity. An Identity failure leaves the member deactivated, marked 'removal pending' and retryable. 404 `member_not_found` counts as done." | `removal-flow.test.ts` › "request failure: Identity and record never called", "Identity failure: outcome identityFailed, record never called", "member_not_found counts as done and records", "record failure: outcome recordFailed", "a retry after recordFailed reaches done (request noop, Identity 404, record)". `manage.db.test.ts` › "refused removal (self, other org, unknown id) leaves no marker and no audit", "removal pending survives: list DTO has removalPending true until markMemberRemoved". `MembersView.test.tsx` › "Removal pending pill and Retry removal for Admin". |
| 3 | "Identity refusals show English messages. No simap route returns an upstream 401/403 code (R7)." | `src/lib/identity/errors.test.ts` › "removal codes are accepted only with REMOVE_MEMBER_ERROR_CODES; origin_not_allowed stays unknown on other calls". `src/ui/copy/auth.test.ts` › "returns a non-empty string for every AuthErrorCode" (extended list) and "removal error codes each have their own message". `remove-flow.test.ts` › "each of the nine refusal codes maps to its own message; unknown is generic". `src/app/api/members/removal-routes.test.ts` › "route codes are only 401/403 from the wrapper and domain 404/409/503". Reviewer greps the two new route files: no Identity error code string appears. |
| 4 | "Only Admins can remove a member. Self-removal is refused before any write." | `removal-routes.test.ts` › "User and Manager get 403 forbidden on /removal and /removed; the service is never called", "Admin passes the guard". `manage.db.test.ts` › "self removal -> 409 cannot_deactivate_self; no status change, no marker, no audit". `MembersView.test.tsx` › "Remove from org shown only when canRemove". |
| 5 | "Unit tests cover the step logic and the error mapping. DB tests cover the removal and removed routes and their idempotency." | The unit tests above, plus `manage.db.test.ts` › "requestMemberRemoval twice: second call returns sub, writes no second audit", "markMemberRemoved twice: one member.removed audit, left_org_at unchanged", "markMemberRemoved without a request -> 409 removal_not_requested", "other org id -> 404 for both", "reactivate clears a pending removal". `pnpm test`, and `pnpm test:db` in CI. |

Also: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` green. `pnpm schema:check` against the local
compose DB is green, including the new item 17 (the ticket changes `db/migrations`).

## Ming verification after merge
- Against a local org-admin-api with `http://localhost:3000` registered (production refuses localhost), or in
  production after deploy: an Admin removes a test member who holds a seat and a placed device. The seat and the
  device are released, the row shows "Left the org", and Identity no longer lists the person (the next members sync
  marks nothing new). A fresh `/auth/token` for that org is refused for the removed person. An old token keeps working
  until it expires, up to 12 h.
- Try the removal on a member with a higher Identity role, or on the last owner. The refusal message appears, and the
  row stays "Removal pending" with Retry and Reactivate available.
- The upstream prerequisites are already ticked in `work/ming-todo.md`: M-43 (permission `simap:org:remove-member`
  granted to `simap:admin`), M-98 (org owner role) and M-99 (origin registered). Nothing new is needed.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261201130000_member_removal.sql` | new: `alter table members add column removal_requested_at timestamptz null;` with a header comment | Survives reloads to show "removal pending" (R2 expand-only) | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `scripts/schema-check.mjs` | add item `// 17 member removal (SIM-020.1)` after the section 16 block (starts at line 1319): the column exists and is nullable | Prepare rule for migration tickets | No |
| `src/server/members/manage.ts` | extract the body of `deactivateMember` (L369-491) into `deactivateLocked(c, scope, actorSub, id, release)`. It returns `{ sub, decision }` and `deactivateMember` keeps its behaviour. Add `requestMemberRemoval` and `markMemberRemoved`. `reactivateMember` (L495-518) clears `removal_requested_at`. `memberSelect` (L123) and `toDto` (L93) gain `removal_pending`. `Refusal.code` gains `removal_not_requested`. | Steps 2 and 4 of the flow in one transaction each | No |
| `src/app/api/members/[id]/removal/route.ts` | new: POST, `{ tier: "admin" }`, no body, calls `requestMemberRemoval` | Step 2 | No |
| `src/app/api/members/[id]/removed/route.ts` | new: POST, `{ tier: "admin" }`, no body, calls `markMemberRemoved` | Step 4 | No |
| `src/app/api/members/removal-routes.test.ts` | new: route unit tests with the mocked service (pattern of `src/app/api/members/route.test.ts`) | Admin-only, R7, the id check, 503 | No |
| `src/lib/api/error.ts` | add `"removal_not_requested"` to `API_ERROR_CODES` | New domain refusal (409) | No |
| `src/ui/copy/api.ts` | add the `removal_not_requested` message | `satisfies Record<ApiErrorCode, string>` | No |
| `src/lib/members/types.ts` | `MemberDto` gains `removalPending: boolean`. Add `MemberRemovalResponse = { sub: string; member: MemberDto }`. | DTO for the pending state; the `/removal` response | No |
| `src/lib/identity/types.ts` | `AuthErrorCode` gains `org_remove_member_forbidden`, `self_removal_forbidden`, `member_outranks_caller`, `org_member_remove_unavailable`, `last_org_owner`, `member_not_found`, `origin_not_allowed` | The removal refusals must reach the UI | No |
| `src/lib/identity/errors.ts` | add `export const REMOVE_MEMBER_ERROR_CODES` (the seven codes above). `toAuthError(status, headers, json, extra: readonly AuthErrorCode[] = [])` also accepts `extra`. `SERVER_AUTH_ERROR_CODES` stays unchanged. | The removal codes, without changing how login, forgot and invite treat `origin_not_allowed` | No |
| `src/lib/identity/errors.test.ts` | new cases (see Tests) | Allow-list behaviour | No |
| `src/ui/auth/identityClient.ts` | `post()` takes an optional `accept` list that it passes to `toAuthError`. Add `REMOVE_TIMEOUT_MS = 15000`. Add `removeMember({ accountId, orgId, userId })` to the interface and the implementation. | Step 3 (browser call to Identity) | No |
| `src/ui/auth/identityClient.test.ts` | `removeMember` tests and the CSP origin test | Client contract and the CSP check (ticket bullet 6) | No |
| `src/lib/members/removal-flow.ts` | new, pure: `runRemoval(deps)` step machine and `isPermanentRemovalRefusal(code)` | Pure logic first (agent rule 6) | No |
| `src/lib/members/removal-flow.test.ts` | new | Step-logic unit tests | No |
| `src/ui/members/remove-flow.ts` | new: `removalOutcomeMessage(outcome, name)` and `removeStep(impact, pending)` (copy mapping only) | Error mapping to English copy | No |
| `src/ui/members/remove-flow.test.ts` | new | Error-mapping unit tests | No |
| `src/ui/members/RemoveMemberDialog.tsx` | new: confirm dialog (the impact via `api.impact` and `impactLines`), runs the flow, shows the done, pending and error states | UI entry for steps 1-4 | No |
| `src/ui/members/members-api.ts` | add `requestRemoval(id)` (POST `/removal`, validates `{ sub, member }`) and `recordRemoved(id)` (POST `/removed`, MemberDto) | simap calls of steps 2 and 4 | No |
| `src/ui/members/members-api.test.ts` | tests for the two methods | Body checks, error codes | No |
| `src/ui/members/MembersView.tsx` | new optional props `canRemove?: boolean` and `onRemove?: (m) => void`. Add the "Removal pending" pill next to the leftOrg pill (L193) when `canManage`. Add a "Remove from org" or "Retry removal" button in the actions cell (L225-257). | Row actions and the pending state | No |
| `src/ui/members/MembersView.test.tsx` | fixture `removalPending: false` and new cases | UI gating | No |
| `src/ui/members/MembersPage.tsx` | `canRemove = tier admin && !session.devToken`. Add `Dialog` kind `"remove"`. Render `RemoveMemberDialog`. | Wiring | No |
| `src/ui/members/member-form.test.ts` | fixture gains `removalPending: false` (L14) | Typecheck after the DTO change | No |
| `src/ui/copy/members.ts` | `remove`, `removeLabel`, `retryRemove`, `retryRemoveLabel`, `removalPending`, the `removeDialog` block, and `accountsNote` reworded | D36 copy | No |
| `src/ui/copy/auth.ts` | messages for the seven new `AuthErrorCode`s in `authCopy.errors` (L125-155) | `satisfies Record<AuthErrorCode, ...>` and the English refusals | No |
| `src/ui/copy/auth.test.ts` | `CODES` list (L7) gains the seven codes; new removal-message test | Copy coverage | No |
| `src/server/members/manage.db.test.ts` | new `describe("members (db): removal (SIM-020.1)")` | DB tests for the removal and removed services | No |
| `docs/go-live.md` | step 1 "Check" (L30-34): add "`simap:org:remove-member` on `simap:admin` (M-43); org owner role `simap:admin` (M-98)" | Upstream prerequisite stays documented | No |

## Data model / migration
- `members.removal_requested_at timestamptz null`, no default and no index (read per row in `memberSelect` only).
  Expand-only: the previous image ignores the column. File `db/migrations/20261201130000_member_removal.sql` sorts
  after the latest `20261201120000_room_chat.sql`.
- Header comment: "SIM-020.1: set by the Admin removal step (`/removal`) and cleared by `/removed` and by reactivation.
  'Removal pending' = removal_requested_at is not null and left_org_at is null. Expand-only."
- Semantics (decided in this plan; see Assumptions A2):
  - `/removal` sets `removal_requested_at = coalesce(removal_requested_at, now())`.
  - `/removed` sets `left_org_at = coalesce(left_org_at, now())` and `removal_requested_at = null`.
  - `reactivateMember` sets `removal_requested_at = null`.
  - The audit log keeps the history: `member.removal_requested` and `member.removed`.
- Downgrade: none (forward-only, R2). The previous image does not read the column.
- `schema-check.mjs` item 17: `information_schema.columns` lists `members.removal_requested_at` with
  `is_nullable = 'YES'`.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/members/[id]/removal` | no body (ignored, like `reactivate`) | 200 `{ sub: string, member: MemberDto }`, `Cache-Control: no-store` | 401/403 only from `withAuth`; 404 `not_found` (non-canonical id, unknown id or another org); 409 `cannot_deactivate_self`; 503 `unavailable` | Admin (`{ tier: "admin" }`) |
| POST | `/api/members/[id]/removed` | no body | 200 `MemberDto`, `no-store` | 401/403 only from `withAuth`; 404 `not_found`; 409 `removal_not_requested`; 503 `unavailable` | Admin |
| (browser → Identity) POST | `{identity base}/auth/orgs/{orgId}/members/{sub}/remove` | `{ account_id }` = the caller's account, cookie mode, `X-MM-App: simap` | 204 | see Scope summary | Identity `simap:org:remove-member` |

Service semantics (`src/server/members/manage.ts`):
- `requestMemberRemoval(db, scope, actorSub, id): Promise<Result<{ sub: string; member: MemberDto }>>`, one `inTx`:
  1. `deactivateLocked(..., release = true)`. Self is refused first (409) by `decideDeactivation`, so a self refusal
     writes nothing. Not found gives 404. An already-deactivated member gives `noop` (no writes).
  2. Read `removal_requested_at` from the row locked in step 1 (add it to the `lockMember` cols). Only when it is
     null: `update members set removal_requested_at = now(), updated_at = now() where org_id = $1 and id = $2`, then
     `writeAudit({ action: "member.removal_requested", entity: "member", entityId: id, meta: { released: decision === "release" } })`.
     When it is already set, write nothing.
  3. Return `{ sub, member: mustLoad(...) }`.
- `markMemberRemoved(db, scope, actorSub, id): Promise<Result<MemberDto>>`, one `inTx`:
  1. Lock the row and select `removal_requested_at`, `left_org_at`.
  2. If `removal_requested_at` is not null: set `left_org_at = coalesce(left_org_at, now())`,
     `removal_requested_at = null`, `updated_at = now()`, then audit `member.removed`.
  3. Else if `left_org_at` is not null: return the member (idempotent, no write).
  4. Else: 409 `removal_not_requested`.
- `reactivateMember`: the update also sets `removal_requested_at = null`. Audit meta `{ cancelledRemoval: true }` only
  when it was set (select it in `lockMember` cols).
- `memberSelect`: add `(m.removal_requested_at is not null and m.left_org_at is null) as removal_pending`. `toDto`:
  `removalPending: r.removal_pending`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/members/removal-flow.test.ts` › "happy path calls request, Identity, record in that order with the returned sub" | AC1 |
| `removal-flow.test.ts` › "request failure: Identity and record never called; outcome releaseFailed with the code" | AC2 |
| `removal-flow.test.ts` › "Identity failure (each non-404 code, network): outcome identityFailed, record never called" | AC2 |
| `removal-flow.test.ts` › "member_not_found counts as done and records" | AC2 |
| `removal-flow.test.ts` › "record failure: outcome recordFailed; a second run reaches done" | AC2 |
| `removal-flow.test.ts` › "a thrown dep never escapes: request throw -> releaseFailed internal; Identity throw -> identityFailed unknown" | AC2 |
| `removal-flow.test.ts` › "isPermanentRemovalRefusal: true for last_org_owner, member_outranks_caller, self_removal_forbidden; false for rate_limited, session_invalid, network" | AC2 |
| `src/ui/members/remove-flow.test.ts` › "each of the nine refusal codes maps to its own message; unknown is generic" | AC3 |
| `remove-flow.test.ts` › "rate_limited with retryAfterSeconds names the wait" | AC3 |
| `remove-flow.test.ts` › "permanent refusals add the reactivate hint; pending outcomes add the pending note" | AC2, AC3 |
| `remove-flow.test.ts` › "releaseFailed cannot_deactivate_self reads 'You can't remove yourself.'" | AC4 |
| `remove-flow.test.ts` › "done message mentions the token lag" | AC1 |
| `remove-flow.test.ts` › "removeStep: pending -> retry; impact with seats or devices -> release; else plain" | dialog step |
| `src/lib/identity/errors.test.ts` › "removal codes are accepted only with REMOVE_MEMBER_ERROR_CODES; origin_not_allowed stays unknown on other calls" | AC3, no regression |
| `src/ui/copy/auth.test.ts` › "returns a non-empty string for every AuthErrorCode" (CODES extended) and "removal error codes each have their own message" | AC3 |
| `src/ui/auth/identityClient.test.ts` › "removeMember: cookie POST to /auth/orgs/{org}/members/{sub}/remove with {account_id}" (URL, `credentials: "include"`, headers `Content-Type` + `X-MM-App`, body exactly `{ account_id }` = the caller's accountId and not the userId, 204 resolves) | AC1 |
| `identityClient.test.ts` › "removeMember maps 404 member_not_found, 403 origin_not_allowed, 409 last_org_owner and 429 with Retry-After" | AC2, AC3 |
| `identityClient.test.ts` › "removeMember rejects unknown for a non-UUID accountId, orgId or userId without fetching" | input validation |
| `identityClient.test.ts` › "remove URL origin is in buildCsp connect-src" (the origin of the request URL equals `identityOriginFrom(BASE)`, and `buildCsp({...identityOrigin})` `connect-src` contains it, as in `src/ui/report/reportClient.test.ts:59-73`) | Ticket bullet 6 (CSP) |
| `src/app/api/members/removal-routes.test.ts` › "no Authorization -> 401 on both" | R7 |
| `removal-routes.test.ts` › "User and Manager get 403 forbidden on /removal and /removed; the service is never called" | AC4 |
| `removal-routes.test.ts` › "Admin passes the guard; /removal returns {sub, member}, /removed returns the DTO, both no-store" | AC4 |
| `removal-routes.test.ts` › "non-canonical id -> 404 without the service; no pool -> 503" | input |
| `removal-routes.test.ts` › "route codes are only 401/403 from the wrapper and domain 404/409/503" (service refusals `cannot_deactivate_self` and `removal_not_requested` map to 409) | AC3 (R7) |
| `src/server/members/manage.db.test.ts` › "requestMemberRemoval releases seats and devices, deactivates, sets removal_requested_at and returns sub" | AC1 |
| `manage.db.test.ts` › "requestMemberRemoval twice: second call returns sub, writes no second audit" | AC5 idempotency |
| `manage.db.test.ts` › "self removal -> 409 cannot_deactivate_self; no status change, no marker, no audit" | AC4 |
| `manage.db.test.ts` › "refused removal (self, other org, unknown id) leaves no marker and no audit" | AC2, R6 |
| `manage.db.test.ts` › "removal pending survives: list DTO has removalPending true until markMemberRemoved" | AC2 |
| `manage.db.test.ts` › "markMemberRemoved twice: one member.removed audit, left_org_at unchanged, removalPending false" | AC5 |
| `manage.db.test.ts` › "markMemberRemoved keeps an earlier left_org_at set by a sync" | sync interaction |
| `manage.db.test.ts` › "markMemberRemoved without a request -> 409 removal_not_requested, no write" | stray call |
| `manage.db.test.ts` › "other org id -> 404 for requestMemberRemoval and markMemberRemoved" | R6 |
| `manage.db.test.ts` › "reactivate clears a pending removal (removalPending false, audit meta cancelledRemoval)" | escape route |
| `src/ui/members/members-api.test.ts` › "requestRemoval posts to /removal and validates {sub, member}; recordRemoved posts to /removed; error codes pass through" | client |
| `src/ui/members/MembersView.test.tsx` › "Remove from org shown only when canRemove; not on a row with leftOrgAt" | AC4 (UI) |
| `MembersView.test.tsx` › "Removal pending pill and Retry removal for Admin; pill without Retry for a Manager" | AC2 (UI) |
| `scripts/schema-check.mjs` item 17 | migration |

Domain focus: test names use Vietnamese diacritics (for example "Nguyễn Thị Hạnh") in the dialog and message tests.
Empty or null fields: `email` is null and `leftOrgAt` is null in the fixtures.

## Approach
1. **Migration and schema check** (R2): add the migration file and schema-check item 17. Run `pnpm migrate`,
   `pnpm migrate:smoke` and `pnpm schema:check` on the compose DB.
2. **Service** (`manage.ts`):
   - Refactor `deactivateMember`'s tx body into `deactivateLocked` without changing behaviour. The existing
     `manage.db.test.ts` deactivate tests must stay green unchanged.
   - Add `requestMemberRemoval` and `markMemberRemoved` (semantics under API contract), the `reactivateMember` clear,
     and `removal_pending` in `memberSelect` and `toDto`.
   - Every query goes through `orgQuery` with `org_id = $1` (R6). Each function is one `inTx`, so a failed release
     rolls back and leaves no marker.
3. **Routes**: copy the `reactivate/route.ts` shape and use `{ tier: "admin" }`.
   - Only `withAuth` emits 401/403, before any call (R7). The routes never see Identity, so they cannot forward an
     Identity code.
   - `routes-guarded.test.ts` discovers the new files automatically.
   - Add `removal_not_requested` to `API_ERROR_CODES` and its copy.
4. **Identity codes**: extend `AuthErrorCode` and add `REMOVE_MEMBER_ERROR_CODES`. `toAuthError` gets an optional
   `extra` list. Only the remove call passes that list, so login, forgot and invite keep mapping `origin_not_allowed`
   to `unknown`, and `errors.test.ts:16` and `identityClient.test.ts:275` stay valid.
   - Add messages for the seven codes to `authCopy.errors`, for example:
     - `origin_not_allowed`: "This simap address isn't registered with mmlabs Identity. Contact the operator."
     - `org_member_remove_unavailable`: "Removing members isn't set up for simap yet. Contact the operator."
     - `member_outranks_caller`: "This person has a higher role than you, so you can't remove them."
     - `last_org_owner`: "This person is the organization's last owner and can't be removed."
   - `session_invalid`, `org_access_denied` and `rate_limited` keep their existing texts.
5. **Identity client**: add `removeMember({ accountId, orgId, userId })`.
   - It checks all three with `UUID_RE` (`members.sub` is a uuid column; see `manage.ts:164` `::uuid`) and rejects
     `unknown` without fetching.
   - It calls `post(`/auth/orgs/${encodeURIComponent(orgId)}/members/${encodeURIComponent(userId)}/remove`, { account_id: accountId }, "cookie", AbortSignal.timeout(REMOVE_TIMEOUT_MS), REMOVE_MEMBER_ERROR_CODES)`
     and resolves `void` on 2xx.
   - `baseUrl` already ends in `/api/v1` (`src/lib/identity/config.test.ts:16-19`). 404 handling stays in the flow, not
     in the client.
6. **Pure step machine** (`src/lib/members/removal-flow.ts`, lib layer, no UI or server imports):
   - Signature: `runRemoval({ requestRemoval, removeInIdentity, recordRemoved })`, returning `RemovalOutcome =
     done | releaseFailed{code} | identityFailed{error: AuthError} | recordFailed{code}`.
   - Order and rules:
     - Request first. On failure, stop.
     - Then Identity with the returned `sub`. Code `member_not_found` counts as success, in this one place only. Any
       other error stops with `identityFailed`.
     - Then record.
   - Errors thrown by the deps are caught and mapped. A retry is always a fresh `runRemoval`: step 2 is a no-op on
     the server, so the `sub` is never cached in the browser.
   - `isPermanentRemovalRefusal` lists `last_org_owner`, `member_outranks_caller` and `self_removal_forbidden`.
7. **UI**:
   - `RemoveMemberDialog` follows the structure of `DeactivateMemberDialog`: it loads the impact via `api.impact`,
     shows `impactLines` when releasing, and its body says roles are removed in Identity and the account is not
     deleted.
   - On submit it reads `getAuthRuntime()` → `rt.store.accountId()`, `rt.store.orgId()` and `rt.client`, as in
     `InvitePeople.tsx:67-70`. A missing accountId or orgId gives a message and no call.
   - It runs the flow with a `busy` ref against double submit.
   - Outcomes:
     - `done` shows the done text with the 12 h note and a Close button.
     - `identityFailed` and `recordFailed` show `removalOutcomeMessage` (plus the pending note) and keep the dialog
       open with "Retry removal".
     - A permanent refusal shows the reactivate hint and no retry button.
     - `releaseFailed` `not_found` closes and reloads.
   - Closing always reloads the list, so the pending pill reflects the server.
   - `MembersView`: for an Admin (`canRemove`) and a row with `leftOrgAt === null`, show "Remove from org" (variant
     `danger`), or "Retry removal" when `removalPending`. Show the "Removal pending" pill (tone `warning`) to
     `canManage`.
   - `MembersPage`: `canRemove = atLeastTier(tier, "admin") && !session.devToken`, because dev-token mode has no
     Identity cookie session (same rule as `InvitePeople.tsx:32`).
8. **Copy and docs**: add the `membersCopy` additions (English, D36, no server text interpolated, only the display
   name) and the `go-live.md` line.
9. Run all Checks. CLAUDE.md rules:
   - R1: the flow is in lib; the dialog imports only ui and lib; the routes are the only entry to `manage.ts`
     (`pnpm check:layers`).
   - R2, R6 and R7 as described above.
   - R3: no new env.
   - R5: the tests above.

## Specialist input used
- api-platform-engineer:
  - Adopted:
    - §1/§2: reuse `deactivateMember` and use the Admin tier.
    - §3: the codes must be allow-listed. I took the consult's "safer option" (Risks): a separate list for the remove
      call instead of changing `SERVER_AUTH_ERROR_CODES`.
    - §4: copy the `invite()` model.
    - §5: `baseUrl` includes `/api/v1`, verified in `config.test.ts`.
    - §6: the CSP test, with no `proxy.ts` edit.
    - §7: `coalesce` in `/removed` and the audit only on the first transition.
    - §8: the route names `/removal` and `/removed`.
    - §9: R6 404 tests.
    - The migration and schema-check recommendations.
    - The step order and failure states.
    - The R7 notes, the controller kept apart from the dialog, the copy guidance (`origin_not_allowed` as a config
      problem, no Retry for permanent refusals, the reactivate hint) and the `go-live` note.
  - Answered:
    - OQ1: no extra state; "Left the org" already shows after removal.
    - OQ2: already-deactivated members are accepted (noop plus marker).
    - OQ3: `sub` is a uuid column, so it is checked with `UUID_RE`.
    - OQ4: reactivation clears the marker.
    - OQ5: `rt.store` as in `InvitePeople`.
  - Changed: the consult preferred keeping `removal_requested_at` set after completion. This plan clears it in
    `/removed` instead, so that a re-invited member who returns via sync never shows as "pending" forever, with no edit
    to `src/server/identity/sync.ts` (a High path). History stays in the audit log.
- frontend-developer:
  - Adopted: the reuse list (`impactLines`, the `InvitePeople` runtime and busy-ref pattern, the `post()` 204
    handling), a one-transaction `requestMemberRemoval`, the `member.removal_requested` audit, `/removed` refusing 409
    when no removal was requested, the derived (not stored) pending flag, the separate pure step module, retry by
    re-calling `/removal` (no cached `sub`), the Admin-only gating, the done-state 12 h note and the `account_id`
    mix-up test.
  - Changed:
    - The step module lives in `src/lib/members/` (pure, lib layer), not `src/ui/members/`, so it is testable with no
      UI imports. Only the copy mapping is in `src/ui/members/remove-flow.ts`.
    - Self rows are not hidden in the UI: `Session` has no `sub` (`src/lib/session.ts:4`). The server refuses with 409
      before any write and the dialog shows "You can't remove yourself."
  - Rejected: the sync-interaction DB test. The sync's `leave` diff already skips members with `leftOrgAt` set
    (`src/lib/members/sync-diff.ts:62`, covered by `sync-diff.test.ts`), and this ticket does not touch sync.

## Assumptions
- A1: A deactivated member holds no seats or placed devices, because assignment and ownership refuse deactivated
  members (`member_not_assignable`). So `/removal` on an already-deactivated member is a `noop` deactivation plus the
  marker, with no second release. If that ever turns out false, it is a follow-up.
- A2: Marker lifecycle: `/removed` clears `removal_requested_at`, and so does reactivation. A narrow race remains:
  Identity removes the person, `/removed` fails, a sync marks them left, then they are re-invited and return. They
  would show "pending" again. This is accepted: Reactivate or Retry clears it, and it is noted as a follow-up for
  Ming. No sync change.
- A3: `removalPending` is computed for every tier, because the DTO is shared. Only `canManage` renders the pill, and
  it reveals nothing beyond the already visible "Deactivated" status.
- A4: Both Deactivate and "Remove from org" are offered to Admins on active rows. Deactivated rows get Reactivate and
  Remove. Rows with `leftOrgAt` get no Remove.
- A5: The audit page shows the raw action codes `member.removal_requested` and `member.removed`: `actionLabel` falls
  back to the code. Labels are a follow-up.
- A6: Size: about 450-520 production lines plus tests, at the upper end of one cycle. It stays one slice because the
  step machine is only verifiable end to end. Fallback if review finds it too big: see Split proposal.
- Hotspots: no other ticket is IN_PROGRESS, REVIEW or DONE (`work/backlog.md`). The shared files `manage.ts`,
  `src/lib/api/error.ts`, `src/ui/copy/api.ts` and `src/ui/copy/auth.ts` therefore carry no rebase risk now.

## Blocking questions
None.

## Split proposal
None. Fallback only if the implementer exceeds about 600 changed production lines:
- slice A = the migration, service, routes, Identity codes, client `removeMember` and the pure flow, with their tests;
- slice B = the dialog, row actions, pill and copy.

The implementer records the split in impl-log and stops after slice A.
