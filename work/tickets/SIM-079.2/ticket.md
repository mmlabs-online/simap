# SIM-079.2: Report a problem from the sign-in screens

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P2 |
| Size | S |
| Areas | ui, ux, api, security |
| Gate | plan-approval |
| Depends on | SIM-079.1 |
| Needs Ming | M-102 |
| Attempts | 0 |
| Created | 2026-11-30 |
| Claimed by | — |
| PR | — |

## Goal
Let someone who cannot sign in, or hits an error on the sign-in screens, still report the problem.

## Scope reference
- `docs/spec-v1.md` SYS-05 Report a problem (sign-in part), D89.
- Ming, 2026-11-30: "có cả nút report trên page login".

## Scope
- Every `AuthLayout` screen (sign in, sign up, forgot/reset password, verify email): a "Report a problem" link below
  the card; an error on these screens (for example Identity not reachable) offers "Report this problem" with the error
  code prefilled.
- The same report dialog as SIM-079.1, plus an optional contact email; technical details carry no member, org or tier.
- Sent without a bearer to the same `POST /api/reports`: a report without a token needs a Turnstile token (the widget
  the sign-up screens already use) and is forwarded to org-admin-api marked anonymous, with the Turnstile token for
  org-admin-api to verify (planner default: simap holds no Turnstile secret). Rate limit per IP (planner default:
  3 per hour). A valid anonymous report is not answered with 401/403 (R7).
- CSP/proxy changes only if the report flow needs them.

## Out of scope
- In-app reporting (SIM-079.1); screenshots; any account action from the report form.

## Acceptance criteria
- [ ] Every sign-in screen shows "Report a problem"; an error there offers "Report this problem" with the code
      prefilled.
- [ ] A report without a token is refused unless it carries a Turnstile token, and is forwarded marked anonymous with
      the optional contact email and no member/org data.
- [ ] More than the allowed number of anonymous reports per IP per hour is refused with a clear message.
- [ ] Nothing is stored in simap's database and no report text or personal data is logged.

## Technical notes
- Builds on SIM-079.1's dialog, route and forwarder. Waits for the org-admin-api contract (M-101), which must accept
  anonymous reports and say who verifies Turnstile.
- Likely High paths: `src/proxy.*` (CSP), `.env.example`.

## Test plan
- Unit: anonymous payload (no claims, contact email validated), Turnstile required without a token, per-IP limit.
- Browser: report from the sign-in screen with Turnstile in test mode.

## Notes / answers from Ming
- 2026-11-30 Ming: report button also on the login page; spec and ticket first, the org-admin-api API is in development.
- 2026-11-30 Ming: "duyệt hết" — on hold until org-admin-api accepts reports without a session (D90, M-102); the shipped API needs a session, a verified email and app membership. Re-plan from the org-admin-api answer when M-102 is ticked.

## Handoff
