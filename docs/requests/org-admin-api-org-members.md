# Request to org-admin-api: org members read and remove-from-org (from simap)

Status: **shipped** (2026-11-24) as org-admin-api USR-29 (#92, members read) and USR-30 (#93, remove from org).
Decisions: simap D16 (b), D34. The contract is org-admin-api `docs/consumers.md`; it wins over the request below.

Differences from the request (org-admin-api defaults):
- Auth of the read: a separate runtime app key with scope `org-members:read` (ADR-0025), not a wider manifest
  credential. simap needs that key (`work/ming-todo.md` M-42).
- Remove: an unknown or suspended org answers `403 org_access_denied`, as invitations; the read route keeps the 404.
- Permission name: `simap:org:remove-member` (the 4-part `simap:org:members:remove` is invalid under ADR-0003). simap
  declares it in its manifest and staff grant it to `simap:admin` (M-43).
- Added: a rank rule (`member_outranks_caller`), and removing a member also revokes their pending invitations.
- Not done (possible follow-ups USR-31, USR-32, P2): pending invitations in the members read; a `name` claim in
  access tokens.

The original request, as sent:

```text
/ticket "App-facing read of an org's members for org-mode apps (requested by simap) P1"

Context (from the simap project, an org_mode = required consumer like calechip):
- simap assigns seats and devices to people in an org. Every person must be an mmlabs Identity account (simap keeps no
  person records of its own). Today an app only learns about an account when that person opens the app, because the
  only org member list is the staff endpoint GET /api/v1/organizations/{org_id}/members (USR-23, Bearer aud=admin).
- simap needs its backend to list the members of one org for its own app, so Managers can assign seats to people who
  have not opened simap yet, and so simap can show display names.

Request:
- A server-to-server read, authenticated with the existing app credential (ADR-0016, `Authorization: Bearer mmak_…`),
  for example GET /api/v1/apps/{key}/orgs/{org_id}/members. The credential's app must equal {key}
  (403 app_credential_mismatch otherwise). This needs an ADR-0016 amendment, because class 4 is allowed today only on
  PUT /apps/{key}/manifest. Add the route to APP_CREDENTIAL in tests/test_route_auth_classes.py.
- Response: Page of { user_id (= token sub), email, email_verified, display_name, status (active/disabled),
  org_roles (role keys of {key} held in that org), joined_at }. Only users holding at least one org-scoped role of {key}
  in that org. Stable sort, the same pagination as other lists, Cache-Control: no-store, never log emails.
- Optional filters: updated_since (for incremental sync), status.
- Optional extra: the pending invitations of that org for {key} (id, role, expires_at; no invitee email or token,
  as USR-23).
- Errors: 404 for an unknown org, an org with no relation to {key}, or a suspended org (one answer, as
  org_access_denied); 422 org_not_supported for org_mode = none apps; per-credential rate limit.
- Audit: one audit row per call (actor_kind app), without the response body.

Second request (same ticket or a follow-up, your call):
- Let an org member holding a new permission `<app>:org:members:remove` (simap gives it to its org owner role
  simap:admin) remove another member's org-scoped roles of that app in that org. Cookie class like invitations
  (POST /api/v1/auth/orgs/{org_id}/members/{user_id}/remove {account_id}), or app credential; your call.
- Never deletes or disables the account (only the admin portal does that). Cannot remove the last holder of the org
  owner role, nor yourself. Audited. Takes effect on tokens at `exp` (documented revocation lag).
- Out of scope: role changes from the app (admin portal only for now).

Acceptance (draft):
- With simap's credential, simap gets the members of an org where people hold simap org roles; another app's
  credential gets 403; an admin JWT is refused on this route.
- A user with no simap org role in that org is not listed; a disabled user is listed with status disabled.
- The contract is documented in docs/consumers.md (section "Organizations").

Alternative to weigh: a `name` claim in access tokens (display_name), as a smaller first step for the name only.
```

## Answer from org-admin-api (2026-11-30)

Read from org-admin-api `main` (docs/consumers.md, ADR-0016, ADR-0025, ADR-0026, deploy.md, work/backlog.md). These
facts replace the request above where they differ.

### Runtime key (`org-members:read`, ADR-0025)
- Ming issues it in the admin portal: **Apps → simap → Credentials → Issue credential → scope `org-members:read`**
  (needs `admin:*` + `admin:apps:write`; PAN-034). The value is shown once and not kept.
- Store it only in simap's backend deploy environment as **`MMLABS_ORG_MEMBERS_CREDENTIAL`** (ADR-0025 §2), and in a
  local env file outside the repo. Never in CI variables or browser code. The `key_id` may be shared; the value never.
- Format `mmak_<key_id>_<secret>` (16-hex key_id, 43-char secret; the API stores only its SHA-256).
  Header `Authorization: Bearer mmak_…` only (query, body and cookie are refused).
- No expiry in v1. One scope per key, at most 2 active keys per (app, scope).
- Rotation: issue a second key, update the secret, deploy once, then revoke the old `key_id`. Revocation is
  immediate. A value lost before it was stored: revoke that `key_id` at once (it counts toward the limit of 2).
- Local dev: a production key does not work against a local org-admin-api. Issue a separate key on the local API.

### Org owner role
- It must be `simap:admin` (consumers.md, simap setup step 4). Ming sets it at **Apps → simap → Edit → Org owner role**
  (PAN-034b). Until it is set, invitations answer `403 org_invite_unavailable` and remove answers
  `403 org_member_remove_unavailable`.
- Each higher role must be a strict superset of the lower one: `simap:admin` (invite, manage, remove-member) ⊃
  `simap:manager` (invite) ⊃ `simap:user` (nothing). If admin and manager held the same set, a manager could invite an
  admin.
- Once the owner role is set, simap's manifest must **not** list `simap:admin` under roles (push fails with
  `409 role_not_manifest_managed`); staff change that role's permissions instead. Never create `simap:org:create`.

### Members read (USR-29)
- `GET /api/v1/apps/simap/orgs/{org_id}/members` with the runtime key. Server to server only, no CORS. The key works
  only for simap.
- Query: `limit` (≤ 100), `offset`, `status` (`active` | `disabled`), `updated_since` (RFC 3339 with offset).
- Response: `Page[T]` ordered by `user_id`, `Cache-Control: no-store`. Fields: `user_id` (= token `sub`), `email`,
  `email_verified`, `display_name` (may be null), `status`, `org_roles`, `joined_at`.
  - `email` and `display_name` are always null for disabled users.
  - `joined_at` is the earliest of the member's current role assignments, not the org join date.
- Listed: users holding at least one org-scoped simap role in that org, disabled users included.
- `updated_since` is additive only: removals and expiry do not show up in it, so run a **full read at least daily**.
- Rate limit: 120 per 60 s per IP and 60 per 60 s per key by default (multiplied by the number of API workers). The
  invitations read shares the budget.
- Errors: 401 `unauthorized` (missing, malformed, unknown or revoked key); 403 `app_credential_mismatch`,
  `app_credential_scope`, `app_disabled`; 404 `org_access_denied` (unknown, unrelated or suspended org, one answer);
  422 `org_not_supported`, `validation_error` (value not echoed); 429 `rate_limited` (honour `Retry-After`).

### Remove from org (USR-30) — a browser call, not a server call
- `POST /api/v1/auth/orgs/{org_id}/members/{user_id}/remove`, body `{account_id}` (the caller's account;
  `{user_id}` is the person removed).
- Made from the browser with the user's Identity sign-in cookie: `credentials: "include"`, the request `Origin` and
  `X-MM-App: simap`. simap's server cannot make it; it is not an end-user Bearer call.
- The caller needs `simap:org:remove-member` in that org. Callers cannot remove themselves, anyone holding more than
  they do, or the last owner. Owners may remove co-owners.
- Success: `204`, no body. It deletes the person's simap org roles in that org and revokes their pending invitations
  to it. Account, app-level roles and other orgs are untouched.
- Errors: 401 `session_invalid`; 403 `origin_not_allowed`, `email_unverified`, `org_access_denied`,
  `org_remove_member_forbidden`, `self_removal_forbidden`, `member_outranks_caller`, `org_member_remove_unavailable`;
  404 `member_not_found` (also on a retry after success: treat as done); 409 `last_org_owner`; 422
  `org_not_supported`, `validation_error`; 429 `rate_limited` (honour `Retry-After`).
- Token lag: tokens issued before a removal keep the old `org_roles` for up to 12 h in production; a new
  `/auth/token` for that org is refused at once. Removals do not show in `updated_since`.
- Origins: remove needs simap's origin registered on app simap: `https://simap.mmlabs.online` in production.
  `http://localhost:3000` can be registered only on a local API (production refuses localhost).

### Follow-ups (all MERGED)
- USR-31 (2026-11-24): `GET /api/v1/apps/simap/orgs/{org_id}/invitations` (same key and budget) → `Page[T]` of
  `{id, role, created_at, expires_at}`, oldest first, `limit`/`offset`, never the invitee email. An org with no simap
  members left answers 404 even with pending invitations.
- USR-32 (2026-11-24): app tokens carry an optional `name` claim, absent (never null) when unset, up to one token TTL
  stale, untrusted text.
- USR-33 (2026-11-25): users and staff can set their display name.

### Per-org enablement
None beyond the above. An org is visible to the reads once someone holds an org-scoped simap role there (for
example the owner staff appoint). Entitlements are not checked.
