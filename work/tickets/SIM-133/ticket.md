# SIM-133: Email each member who receives devices in a device CSV import (via Identity mail)

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P2 |
| Size | M |
| Areas | api, architecture, security |
| Gate | plan-approval |
| Depends on | SIM-126.1 |
| Needs Ming | M-143 |
| Attempts | 0 |
| Created | 2026-12-04 |
| Claimed by | — |
| PR | — |

## Goal
A member who is assigned devices by an Admin's CSV import also gets one summary email, sent through mmlabs Identity
(org-admin-api) mail, so they learn about it without opening simap.

## Scope reference
- `docs/spec-v1.md` DEV-13 (device CSV import, D128: "one NTF-01 notification per member per import") and NTF-01.
- Conflicts with D118, NTF-01 ("No email, no push") and §9 Non-goals ("Notifications by email …"). Ming asked for it on
  2026-12-04 ("tạo ticket gửi email khi import device, dùng mail của Identity"). The plan must record a new decision
  (next free D-number) that amends D118/NTF-01/§9 **for this event only**, and update the spec.
- Pattern for calling org-admin-api server-to-server: `docs/requests/org-admin-api-org-members.md` (app credential
  `mmak_…`, ADR-0016/0025) and `src/server/identity/org-members.ts`.

## Scope
- A request document `docs/requests/org-admin-api-app-mail.md` for org-admin-api, if it has no endpoint yet for an app to
  send a transactional email to a member of one of its orgs (app credential, the recipient by Identity user id/`sub`,
  subject and text/HTML body or a template id, rate limit, no logging of the body).
- A server client in `src/server/identity/` that calls that endpoint with simap's server-side app credential (new env
  name in `.env.example`, no value; or the existing credential if Identity grants it the mail scope).
- After a confirmed import commits, one email per receiving member: the import date, the number of devices and a short
  list (name, type, inventory number, expiry date; capped list with "and N more"), and a link to My Portal → My devices.
- Sending is best effort and after commit (e.g. `after()`), never inside the import transaction: a mail failure never
  rolls back or fails the import, and never turns into a 401/403 (R7). Failures are logged without the email address or
  body (R3).
- Email copy in English in `src/ui/copy/` or a server-side template module, per the plan.

## Out of scope
- Email for any other event (manual assign DEV-07, transfers, returns, seat events, chat mentions).
- Notification preferences, unsubscribe, digests, email history in simap.
- Changing the existing in-app notification (`device_import_assigned`) — it stays as is.
- Building the endpoint in org-admin-api (that is Identity's work; tracked by M-143).

## Acceptance criteria
- [ ] After a confirmed import that assigns devices to members A and B, A and B each get exactly one email listing their
  own devices; no email goes to members who got none, nor to the Admin running the import (unless they assigned to
  themselves — plan decides and states it).
- [ ] A dry run, a failed or rolled-back confirm, and an import that only fills the inventory send no email.
- [ ] When the Identity mail call fails, times out or the credential is missing, the import still succeeds with the same
  response, and the failure is logged without addresses or content.
- [ ] Recipients come only from the import's own org-scoped result (R6); the email shows only that member's devices.
- [ ] The credential is read from env on the server only; it is never sent to the client or logged (R3).
- [ ] Unit tests cover building the email (grouping per member, list cap, copy) and the client (request shape, error
  handling); a DB or route test shows the import result is unchanged when sending fails.

## Technical notes
- Files: `src/server/devices/import.ts` (hook after commit), new `src/server/identity/mail.ts` (client),
  `src/lib/devices/` or `src/lib/notifications/` (pure email builder), `.env.example`, `docs/spec-v1.md`,
  `work/decisions.md`, `docs/requests/org-admin-api-app-mail.md`, deploy draft if a new secret is added.
- High paths: `src/server/identity/**`, `.env.example` → Gate `plan-approval`.
- Risks / open questions:
  - Does org-admin-api already offer app-initiated mail? Which auth, payload and limits? (M-143)
  - Recipient address: does Identity resolve it from the user id (preferred; simap's `members.email` may be stale), or
    does simap send the address?
  - One import can reach up to 1,000 devices and many members: batch or sequential sends, and Identity's rate limit.
  - Language: English only (D36) unless Identity templates are localised.

## Test plan
- Unit: email builder (one member, many members, > cap devices, missing expiry); mail client with a mocked fetch
  (success, 4xx, 5xx, timeout, missing credential).
- DB/route: confirm import with a failing mail client still returns the normal result and writes the same rows.
- Manual: after deploy, import a small CSV with your own email as owner in a test org and check the inbox.

## Notes / answers from Ming
- 2026-12-04 Ming: "tạo ticket gửi email khi import device, dùng mail của Identity".
- 2026-12-04 Ming: "note lại kêu tôi tạo 1 email service" — Ming will create an email service; SIM-133 waits for it (M-143). The plan uses its API once it exists.

## Handoff
