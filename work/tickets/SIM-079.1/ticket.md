# SIM-079.1: Report a problem from inside the app

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P2 |
| Size | M |
| Areas | ui, ux, api, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | M-101 |
| Attempts | 0 |
| Created | 2026-11-30 |
| Claimed by | — |
| PR | — |

## Goal
Let a signed-in member tell the team when something in simap is broken, from anywhere in the app, without simap
storing anything: the report goes to org-admin-api.

## Scope reference
- `docs/spec-v1.md` SYS-05 Report a problem (signed-in part), D89.
- R1 (route handler is the only entry into `src/server/**`), R3 (credential from env only), R7 (auth codes only from
  the auth wrapper), D36 (copy files).
- Ming, 2026-11-30: "User report issue trong trường hợp app có bugs … call API từ org-admin-api … Không lưu trên db".

## Scope
- Shell: a "Report a problem" icon button (`bug_report`, label from copy) in the app header next to the theme toggle,
  at every width (`AppShellView.tsx` header). Not in the sidebar (Ming, 2026-11-30).
- Error screens (route error view, map load error, unexpected API error message): a "Report this problem" button that
  opens the form with the error code and request id prefilled.
- Report dialog (`EntityFormDialog` pattern): summary (required, ≤120), details (required, ≤2000), type (broken /
  looks wrong / other), "Include technical details" (on by default, expandable preview of exactly what is sent: page
  path, app version, browser, viewport, time, tier, error code and request id when known).
- Route handler `POST /api/reports` behind the auth wrapper: validates the body (validator in `src/lib/validate/`),
  adds the verified `sub`, `org` and tier, and forwards to the org-admin-api report endpoint with simap's app
  credential from env (server-side only). No DB write, no table. Report text and personal data are not logged.
- Rate limit per member (planner default: 5 per hour, in memory). org-admin-api failures map to 409/422/503 with the
  app's error shape, never 401/403 after the forward (R7).
- Success: dialog closes, toast "Thanks — report sent" with the reference org-admin-api returns. Failure: the text
  stays in the form so it can be sent again.
- Env names added to `.env.example` (no values); copy in `src/ui/copy/report.ts`.

## Out of scope
- The sign-in screens (SIM-079.2); screenshots; report history or status in simap; notifications.

## Acceptance criteria
- [ ] A signed-in member of every tier sees the "Report a problem" icon button in the app header (desktop and 390 px),
      not in the sidebar, and "Report this problem" on error screens with the error code prefilled.
- [ ] The form requires a summary and details within the limits, shows the technical details before sending, and
      sends them only when the box is ticked.
- [ ] `POST /api/reports` forwards one request to org-admin-api with the verified `sub`/`org`/tier and the app
      credential, writes nothing to the database, and logs no report text, token or personal data.
- [ ] Success shows the returned reference; an org-admin-api failure or timeout shows a plain-English error, keeps the
      text, and never answers 401/403 after the forward.
- [ ] More than the allowed number of reports per member per hour is refused with a clear message.

## Technical notes
- The org-admin-api endpoint is being built (Ming, 2026-11-30); its contract arrives via M-101. Plan after M-101.
- Likely High paths: `.env.example`, `src/server/**/config.*` (hence Gate plan-approval; never auto-merged).
- No DOM test library (D2): pure validator and handler tests with a fake fetch; a Playwright browser check at review.

## Test plan
- Unit: validator (limits, required fields, Vietnamese diacritics kept), forward payload built from the token claims,
  error mapping, rate limit.
- Browser: open from the header button (desktop and 390 px) and an error screen; send; see the reference; failure keeps text.

## Notes / answers from Ming
- 2026-11-30 Ming: report button for users when the app has bugs; handled by an org-admin-api API; nothing stored in
  simap's DB. Defaults accepted with the proposal: every signed-in tier, no screenshot, no history in simap.
- 2026-11-30 Ming: "ghi spec và ticket trước, API đang develop" — spec SYS-05 and D89 written; planning waits for M-101.
- 2026-11-30 Ming: "không đưa report vào link ở sidebar" — the entry point moves to a header icon button.

## Handoff
