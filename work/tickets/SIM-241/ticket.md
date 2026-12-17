# SIM-241: /join page: join an org with a link or a code

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P1 |
| Size | M |
| Areas | ui, ux, security |
| Gate | plan-approval |
| Depends on | SIM-240 |
| Needs Ming | M-223 |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | — |

## Goal
A person opens a join link or types a join code, signs up or signs in with mmlabs Identity, clicks "Join <org>" and enters the org as a User.

## Scope reference
Spec AUT-08 (D220) `/join` bullets; AUT-06 ("Have a join code?" link); AUT-03 (fragment and no-referrer pattern); OQ-311, OQ-314, OQ-315; D8, D16, D53.

## Scope
- `/join#<token>`: clear the fragment at once, `Referrer-Policy: no-referrer`; without a token, a code field (`XXXXX-XXXXX`, case-insensitive, dash optional).
- Preview shows only the org name; not signed in → sign-in or sign-up keeping the token/code (as the invitation token); signed in → "Join <org> as <email>" joins only on click, then the token is re-minted for that org.
- Already in the org → "You are already in <org>", role unchanged. Any invalid link/code → one generic message; domain mismatch names the accepted domains; `Retry-After` shown, no client retry loop.
- AUT-06 org picker: "Have a join code?" link.

## Out of scope
- Managing links (SIM-240); email domains (SIM-242).

## Acceptance criteria
- [ ] The fragment is cleared before any network call and `/join` sends no referrer.
- [ ] Join happens only on the explicit click; the role is `simap:user`; an existing role is never changed.
- [ ] Invalid, expired, revoked and used-up links or codes all show the same message; rate limits show `Retry-After`.
- [ ] The token or code survives sign-up and sign-in and is never logged or stored server-side (R3).
- [ ] After joining, the person lands in the org and the member row is created on the first visit (D16).

## Technical notes
- Blocked until M-223 is done and Identity ships part A; SIM-240 first (links must exist to test).
- Files (expected): `src/app/join/`, `src/proxy.ts` or headers config for the referrer policy (High path), `src/ui/auth/`, `src/ui/copy/`.

## Test plan
- Unit: code normaliser, fragment handling, controller states; manual (Ming): new account via a link, existing account via a code.

## Notes / answers from Ming
- 2026-12-17 Ming: "làm theo cả 3 hướng"; "Duyệt mặc định" (OQ-305 to OQ-320, D220).

## Handoff
- 2026-12-17 — claude — BACKLOG; created from /idea (D220). Waits for M-223, Identity part A and SIM-240.
