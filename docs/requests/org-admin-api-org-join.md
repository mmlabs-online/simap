# Request to org-admin-api: org join links and codes, and auto-join by verified email domain (from simap)

Status: **draft, not sent** (2026-12-17). Ming sends it (`work/ming-todo.md`, Needs Ming item for D220).
Decisions: simap D220 (Ming, 2026-12-17: "làm theo cả 3 hướng"), D11, D14, D16. Spec: `docs/spec-v1.md` AUT-08
(join link and code) and AUT-09 (auto-join by verified domain); open points OQ-310 to OQ-320. The contract is
org-admin-api `docs/consumers.md`; once org-admin-api answers, its contract wins over the request below and the
answer is recorded at the end of this file, as in `org-admin-api-org-members.md`.

Why Identity and not simap: simap never grants roles. Roles come only from the token's `org_roles` (simap R6, D14,
AUT-04), and Identity invitations email their token and never return it, so simap cannot build a shareable link on top
of them. The bulk email invite (spec AUT-07) needs nothing new and ships in simap now.

The request, to send:

```text
/ticket "Org join links/codes and auto-join by verified email domain for org-mode apps (requested by simap) P1"

Context (from the simap project, an org_mode = required consumer like calechip):
- Today a person gets an org role of app {key} only by an org invitation to their email (USR-06b) or from staff in the
  admin portal. An org admin with 50 or 500 people must invite each address; the invitation token is emailed and never
  returned, so an app cannot turn it into a link to share.
- simap wants two more ways in, both granting only the app's lowest org role (for simap: simap:user):
  (A) a shareable org join link and a short join code, and
  (C) automatic join for accounts whose verified email is in a domain the org has verified.
- Roles must stay granted only by Identity: the app never writes org roles, it only reads org_roles from tokens.

Part A: org join links and codes
- New org-scoped permission for the app, for example `<app>:org:join-link` (name per ADR-0003); simap grants it to
  simap:admin only (a later choice may add simap:manager).
- Create (cookie class like invitations: POST /api/v1/auth/orgs/{org_id}/join-links {account_id, role, label,
  expires_at, max_uses, email_domains[]}, Origin + X-MM-App):
  - role must be an org-scoped role of {key} that the caller may grant AND is at most a per-app ceiling the app
    declares in its manifest (simap: simap:user). Anything higher is refused (403 or 422, your call).
  - expires_at required, at most 90 days ahead (simap default 7 days). No link without an expiry.
  - max_uses required, 1 to 1,000 (simap default 50).
  - email_domains optional (0 to 10 domains); when set, only accounts whose verified email is in one of them can join.
  - label optional, up to 80 chars, untrusted text.
  - At most 20 active (not expired, not revoked, not used up) links per (org, app).
  - Response: id, a link token (at least 128 bits, URL-safe) and a short code (10 chars Crockford base32 without
    I/L/O/U, about 50 bits, shown as XXXXX-XXXXX), role, label, expires_at, max_uses, uses, email_domains.
- List and read for holders of the permission in that org: the same fields plus created_by, created_at, revoked_at,
  and the token and code while the link is active (simap shows them again so admins can re-copy; if you only keep
  hashes, return them once at create and say so).
- Revoke: POST .../join-links/{id}/revoke. Immediate. People who already joined keep their role.
- Joins of a link: GET .../join-links/{id}/joins -> Page of {user_id, email, joined_at}, newest first. Also readable
  with the runtime key org-members:read for the app's server.
- Preview (public, rate-limited, no account needed): POST /api/v1/auth/join-links/preview {token | code} -> {org_id,
  org_name, app, role, email_domains} for an active link; one generic 404 `join_link_invalid` for unknown, expired,
  revoked or used up (no oracle telling them apart).
- Redeem (cookie class, signed-in account with email_verified): POST /api/v1/auth/join-links/redeem {account_id,
  token | code}:
  - joins the app first if needed (same rules as /auth/apps/{key}/join), then grants the link's role in its org and
    counts one use, in one transaction;
  - an account that already holds any org role of {key} in that org: no change, no use counted, 200 with
    already_member: true (never an upgrade or a downgrade);
  - email not in email_domains: 403 `join_link_domain_mismatch`;
  - an account removed from that org by remove-member (USR-30) can still join by a valid link (a new, explicit act);
  - audited (actor = the joining account, link id, org, role).
- Brute force: codes are guessable in principle, so rate-limit preview and redeem per IP and per account (simap
  suggests 10 failed attempts per 15 minutes per account and per IP, then 429 with Retry-After), and alert staff on
  high global failure rates.
- Members read (USR-29): add `joined_via` per member: invitation | join_link (+ link id) | email_domain | staff, when
  known. simap shows it on its Members page and in its audit.

Part C: auto-join by verified email domain
- New org-scoped resource managed by the same permission (or a separate `<app>:org:domains`):
  POST /api/v1/auth/orgs/{org_id}/email-domains {account_id, domain} -> {id, domain, status: pending,
  verification: {type: dns_txt, name, value}}; POST .../email-domains/{id}/verify checks the DNS TXT record; list;
  delete.
- Rules: a domain is verified by a DNS TXT record only (no email-based shortcut); public webmail and disposable domains
  are refused (your list); exact domain only, subdomains not included; one verified owner org per (domain, app); at most
  10 domains per (org, app); re-verified on a schedule, and a domain that fails re-verification stops granting.
- Effect: when an account with a verified email in a verified domain signs up and joins app {key}, or (existing
  accounts) next asks for its orgs of {key}, Identity grants the app's ceiling role (simap: simap:user) in that org, once.
- Never re-grants to an account that was removed from that org (USR-30) or whose role there was removed by staff;
  only an invitation or a join link brings them back.
- Never changes an account that already holds a role of {key} in that org.
- Audited per grant (actor_kind system, domain id, org, role). Removing a domain stops future grants; people who
  joined keep their role.

Also, for simap's bulk email invite (no new endpoint): please document the rate limit of
POST /api/v1/auth/orgs/{org_id}/invitations (per account, per org, per IP), so simap can pace a batch of up to 200
invitations below it.

Acceptance (draft):
- A link created for simap:user in org X lets a new account sign up, redeem it and get a token with org = X and
  org_roles = [simap:user]; asking for simap:admin or simap:manager on a link is refused.
- An expired, revoked or used-up link and a wrong code all answer the same 404; the 11th failed attempt in 15 minutes
  from one IP answers 429.
- A domain-restricted link refuses an account from another domain.
- After org X verifies example.com, a new account alice@example.com joining simap gets simap:user in X; an account
  removed from X is not re-added.
- The contract is documented in docs/consumers.md (section "Organizations").

Alternative to weigh: ship Part A first (simap P1) and Part C as a follow-up (simap P2).
```
