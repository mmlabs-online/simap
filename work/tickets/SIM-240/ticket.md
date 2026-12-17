# SIM-240: Join links admin: create, list, revoke and see who joined

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P1 |
| Size | M |
| Areas | ui, api, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | M-223 |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | — |

## Goal
Admins create, list and revoke org join links and codes (role `simap:user`) and see who joined through each, so people can join without one-by-one invites.

## Scope reference
Spec AUT-08 (D220) list, create, revoke and joined-list bullets; OQ-310 to OQ-314, OQ-317, OQ-320; MEM-01 (Join links tab, how a member joined); SYS-03 (`join_link.create` / `join_link.revoke`, `joinedVia`). Depends on org-admin-api part A (`docs/requests/org-admin-api-org-join.md`).

## Scope
- Members → **Join links** tab (Admin only; hidden for a D86 grant account).
- Create: label, expiry (default 7 days, max 90), max uses (default 50, 1–1,000), optional email domains; at most 20 active links.
- List: label, link and code with copy buttons, created by, expires, uses / max, status; revoke with confirmation.
- Joined list per link, read from Identity; "how each member joined" on the Members page and `joinedVia` in `member.create` / `member.sync` audit meta when Identity reports it.
- Audit of create and revoke made from simap (no token or code in the audit).

## Out of scope
- The `/join` page and redeeming (SIM-241); email domains (SIM-242).

## Acceptance criteria
- [ ] Only an Admin (with an Identity org role) can create, list and revoke; others never see the tab.
- [ ] Limits from OQ-312 are enforced in the form and the role is fixed to `simap:user`.
- [ ] Revoke is immediate; people who already joined stay.
- [ ] The joined list and "how joined" show what Identity returns; audit rows never carry the token or code.
- [ ] No token or code is logged or sent to simap's server except as needed for the audit record (R3).

## Technical notes
- Blocked until Ming sends the request (M-223) and Identity ships part A; the plan follows the shipped contract, not the draft.
- Files (expected): `src/ui/members/`, `src/ui/auth/identityClient.ts`, `src/app/api/**` record route, `src/server/identity/**` (members read: High path), `src/ui/copy/`.

## Test plan
- Unit/API per the plan; manual (Ming): create, copy, revoke, see a test join.

## Notes / answers from Ming
- 2026-12-17 Ming: "làm theo cả 3 hướng"; "Duyệt mặc định" (OQ-305 to OQ-320, D220).

## Handoff
- 2026-12-17 — claude — BACKLOG; created from /idea (D220). Waits for M-223 and Identity part A.
