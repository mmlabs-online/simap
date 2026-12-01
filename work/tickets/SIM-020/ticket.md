# SIM-020: Sync members from Identity and remove from org

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, security |
| Gate | plan-approval |
| Depends on | SIM-011 |
| Needs Ming | M-42, M-43, M-98, M-99 |
| Attempts | 0 |
| Created | 2026-11-20 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/180 |

## Goal
Managers can assign seats to org members who have not opened simap yet, and Admins remove people from the org from simap.

## Scope reference
spec MEM-01; D16 (b), D34.

## Scope
- Server-to-server sync from the app-facing members endpoint (app credential, secret in env only).
- Remove from org via the new Identity endpoint (Admin), with the D34 seat/device release.
- Mark members who left the org.

## Out of scope
- Changing roles from simap.

## Acceptance criteria
- [ ] Members appear in simap before their first visit after a sync.
- [ ] Removing a member releases their seats/devices and they lose org access at token expiry.
- [ ] The app credential never reaches the browser or logs.

## Technical notes
- Files: `src/server/identity/sync*`, `.env.example`.
- Contract: org-admin-api `docs/consumers.md` (USR-29 members read, USR-30 remove from org; both merged 2026-11-24).
  Read the contract there before planning; `docs/requests/org-admin-api-org-members.md` lists how it differs from the
  request: `org-members:read` runtime key (ADR-0025), permission `simap:org:remove-member`, remove answers
  `403 org_access_denied` for an unknown or suspended org (an upstream error, not a simap route code; map it to a
  simap domain refusal, R7), `member_outranks_caller`, and remove also revokes the member's pending invitations.
- Risks / open questions: Blocked until Ming does M-42 (key) and M-43 (permission). Display names from Identity and
  invitations in the members read are not shipped (org-admin-api follow-ups USR-31, USR-32).

## Test plan
- Unit: sync diff.
- Manual: sync against Identity.

## Notes / answers from Ming
- 2026-11-30: org-admin-api answered the contract questions (via the admin-portal session, read from org-admin-api
  `main`). Full answer: `docs/requests/org-admin-api-org-members.md` → "Answer from org-admin-api (2026-11-30)".
  Points that change this ticket:
  - **Remove from org is a browser call**, not a server call: `POST /api/v1/auth/orgs/{org_id}/members/{user_id}/remove`
    with the Identity sign-in cookie (`credentials: "include"`, `Origin`, `X-MM-App: simap`), `204` on success,
    `404 member_not_found` on retry = done. The "D34 seat/device release" must be a separate simap server call
    (ordering and failure handling are a plan question), and the request needs simap's origin registered (M-99) and
    the Identity origin in CSP `connect-src` (High path: `src/proxy.*`).
  - Members read: `GET /api/v1/apps/simap/orgs/{org_id}/members`, key in env `MMLABS_ORG_MEMBERS_CREDENTIAL`
    (server only), `limit` ≤ 100 / `offset`, `display_name` is included (may be null), `updated_since` misses
    removals, so a full read at least daily. Rate limits and error codes are in the doc.
  - USR-31 (invitations read), USR-32 (`name` claim) and USR-33 (display names) are merged.
  - Still needed from Ming: M-42 (key), M-98 (org owner role), M-99 (origin).
- 2026-11-30: Ming did M-42, M-98 and M-99. The key is a **deployment-repo** Actions secret
  `SIMAP_MMLABS_ORG_MEMBERS_CREDENTIAL` (not a simap-repo secret); SIM-020 must make `deploy-simap.yml` write it to
  the host env file as `MMLABS_ORG_MEMBERS_CREDENTIAL` (like the `SIMAP_GOOGLE_*` secrets), name it in
  `.env.example` and add it to `docs/go-live.md` step 5. Then rerun deploy-simap (workflow_dispatch) after release.

- Plan approved (2026-11-30): Ming "duyệt plan SIM-020 theo mặc định" — split (SIM-020 = sync, SIM-020.1 = remove from org) and assumptions A1–A8 take their defaults (M-103).

## Handoff

### 2026-11-30 — claude — BLOCKED
- Agent calls: 2, tokens ~181k total (api-platform-engineer×1 default 57k, planner×1 default 123k)
- Done: consult (api) saved; plan.md READY. Split: SIM-020 = members sync (migration `20261130120000_member_sync.sql`, credential loader, Identity reader, pure diff, `/api/members/sync`, Members page Sync button, deploy draft wiring); SIM-020.1 = remove from org (outlined in plan.md, ticket to create after approval).
- In progress / next: Ming approves the plan and assumptions A1–A8 (M-103), then `/run SIM-020` resumes at IMPLEMENT.
- Gotchas: High paths (migration, `src/server/identity/**`, `.env.example`, `deploy/deployment-repo/**`); no CSP/proxy change; ~550 production lines, top of one cycle.

### 2026-11-30 — claude — DONE
- Agent calls: 5, tokens ~460k total (api-platform-engineer×1 57k, planner×1 123k, implementer×1 143k, reviewer×1 78k, security-ai-generated-code-auditor×1 59k; default models)
- Done: slice 1 (members sync) implemented; review PASS attempt 1; security review no 🔴/🟡; PR https://github.com/mmlabs-online/simap/pull/180.
- In progress / next: Ming reviews and merges PR #180, then copies the deploy draft to the deployment repo, releases and reruns deploy-simap; SIM-020.1 (remove from org) next, needs plan approval.
- Gotchas: High paths (migration, `src/server/identity/**`, `.env.example`, deploy draft); schema:check/test:db were run on a throwaway local Postgres (no Docker here).
