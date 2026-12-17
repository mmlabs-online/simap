# SIM-242: Verified email domains and auto-join as User

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P2 |
| Size | M |
| Areas | ui, api, security |
| Gate | none |
| Depends on | SIM-240 |
| Needs Ming | M-223 |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | — |

## Goal
Admins add and verify the org's email domains so accounts with a verified email in them join the org as Users automatically.

## Scope reference
Spec AUT-09 (D220); OQ-316 to OQ-320; AUT-06 (picker); SYS-03 (`email_domain.add` / `.verify` / `.remove`). Depends on org-admin-api part C (`docs/requests/org-admin-api-org-join.md`).

## Scope
- Members → Join links → *Email domains* (Admin only, not a D86 grant account): add, show the DNS TXT record, Verify, remove; at most 10 domains.
- Show Identity's refusals (webmail, subdomain, domain owned by another org) in plain English.
- AUT-06: an account auto-joined by domain enters the org at its next sign-in; audit of domain changes made from simap.

## Out of scope
- Join links (SIM-240, SIM-241); any role other than `simap:user`.

## Acceptance criteria
- [ ] Only an Admin manages domains; changes are audited without secrets.
- [ ] Verification status and the TXT record come from Identity; simap never claims a domain is verified on its own.
- [ ] An auto-joined account enters the org as a User; removed accounts are not re-added (OQ-317); existing roles never change.
- [ ] Removing a domain stops future joins and keeps people who already joined.

## Technical notes
- Blocked until M-223 is done and Identity ships part C. Shares the Join links tab with SIM-240.

## Test plan
- Unit/API per the plan; manual (Ming): add and verify a test domain, sign up with it.

## Notes / answers from Ming
- 2026-12-17 Ming: "làm theo cả 3 hướng"; "Duyệt mặc định" (OQ-305 to OQ-320, D220).

## Handoff
- 2026-12-17 — claude — BACKLOG; created from /idea (D220). Waits for M-223 and Identity part C.
