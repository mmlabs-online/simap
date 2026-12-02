# BUG-009: Sending a problem report always fails with 422 (request body does not match org-admin-api)

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S1 |
| Priority | P0 |
| Size | S |
| Areas | ui, api |
| Gate | plan-approval |
| Found in | v0.2.6 (production) |
| Introduced in | v0.2.2 (SIM-079.1, 1022f512: assumed contract in `src/lib/report/contract.ts`); attachments path from SIM-079.3 |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-01 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/203 |

## Report
Ming, 2026-12-01: "bug khi send report" — `POST https://api.mmlabs.online/api/v1/auth/bug-reports` answers
`422 Unprocessable Content`. Every "Report a problem" submission fails, so the feature cannot be used.

## Environment
- v0.2.6, production, signed in, "Report a problem" dialog (help menu), any browser.
- org-admin-api `main` at 9c369b6 (read-only clone, 2026-12-01).

## Steps to reproduce
1. Sign in, open the help menu, choose "Report a problem".
2. Fill in the form and send.

## Expected
- 201 from org-admin-api; the dialog shows the "report sent" state; attached images upload to the returned id.

## Actual
- 422 `validation_error` on the create call; the report is never created.

## Root cause
**Confirmed** by reading org-admin-api (`app/modules/bug_reports/schemas.py:34` `BugReportCreate`,
`model_config = ConfigDict(extra="forbid")`, and `docs/consumers.md` §"Reporting a bug"). simap sends the body that
SIM-079.1 *assumed* (`src/lib/report/contract.ts`, marked "Assumed"): `{ summary, details, type, context, account_id }`.
The real contract is:

| Field | Rules |
|---|---|
| `account_id` | Required, UUID (from `GET /auth/accounts`; simap's `rt.store.accountId()`). |
| `description` | Required, 1–5000 characters after trim; no control characters except `\n`, `\r`, `\t`. |
| `org_id` | Optional UUID; only for apps with organizations (wrong org → 403 `org_access_denied`; app without orgs → 422 `org_not_supported`). |
| `page_url` | Optional, absolute `http(s)` URL ≤ 2048; server keeps scheme, host and path only. |
| `app_version` | Optional, printable ASCII, 1–64 characters. |
| `user_agent` | Optional, 1–512 characters, no control characters. |

Unknown fields are refused (422), so `summary`, `details`, `type` and `context` each cause it, and a missing
`description` does too. The 201 body is `{ id, status, created_at }` (no `reference`).
The attachment call also mismatches: it must be `POST /auth/bug-reports/{id}/attachments?account_id=<uuid>`
(query parameter, `auth_router.py` `account_id: uuid.UUID`); simap's `REPORT_PATHS.attachment` sends no
`account_id`, so uploads would get 422 too once the create call works.

## Scope
- Make the create and attachment calls match the real contract: build `description` from the form (summary, type,
  details and, when "Include technical details" is on, the technical lines the API has no field for), send
  `account_id`, `page_url` (absolute), `app_version`, `user_agent` only when technical details are on, optionally
  `org_id`; add `?account_id=` to the attachment URL; read the real 201 body. Keep the dialog UI and copy unless a
  field limit forces a change.
- Update `docs/requests/org-admin-api-bug-reports.md` ("Not yet known" → the confirmed contract) and remove the
  "Assumed" wording in `contract.ts`.

## Out of scope
- New form fields, a reference number shown to the reporter, SIM-079.2 (anonymous reports), EXIF stripping changes.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (name the test) — e.g.
      the request body built for a normal report has exactly the allowed keys (`account_id`, `description`, and
      only optional `org_id`, `page_url`, `app_version`, `user_agent`) and the attachment URL carries `account_id`.
- [ ] The description respects 1–5000 characters after trim and the control-character rule; `page_url` is an
      absolute http(s) URL; `app_version` is printable ASCII ≤ 64; `user_agent` ≤ 512.
- [ ] With "Include technical details" off, no technical fields are sent (no `page_url`, `app_version`,
      `user_agent`, and no technical lines in the description).
- [ ] The 201 body `{ id, status, created_at }` is read; image upload uses the returned id and `account_id`.
- [ ] The contract doc and `contract.ts` say "confirmed against org-admin-api 9c369b6" instead of "Assumed".
- [ ] All checks pass.

## Technical notes
- Files: `src/lib/report/contract.ts`, `src/lib/report/tech-details.ts`, `src/lib/validate/report.ts`,
  `src/ui/report/reportClient.ts`, `src/ui/report/report-state.ts` / `ReportDialog.tsx` if the body builder's inputs
  change, their tests, `docs/requests/org-admin-api-bug-reports.md`.
- Reference: org-admin-api `docs/consumers.md` lines 602–720, `app/modules/bug_reports/{schemas,text,auth_router,service}.py`
  (clone at `/home/user/mmlabs-online/org-admin-api`, read-only).
- Planner decides whether to send `org_id` (simap uses Identity organizations, D5); if unsure, leave it out.
- Test level: Vitest (body builder, URL builder, client with a fake fetch). Real-API check is Ming's after merge.

## Notes / answers from Ming
2026-12-01 Plan approved (Ming, in session: "Duyệt plan"; P0). A1 confirmed: do not send `org_id` ("Không gửi (an toàn)").
2026-12-01 Ming allowed reading `mmlabs-online/org-admin-api` to confirm the contract.

## Handoff

### 2026-12-01 — claude — DONE
- Agent calls: 4, tokens ~209k total (planner×1 sonnet 59k, implementer×1 54k, reviewer×1 58k, security-ai-generated-code-auditor×1 37k)
- Done: root cause confirmed from org-admin-api (Ming allowed the read); Ming approved the plan in session (P0, no org_id); regression test failed before, passes after (reviewer re-ran it on main's code); review PASS; security review no blockers. PR https://github.com/mmlabs-online/simap/pull/203.
- In progress / next: Ming sends real reports (tech on / off / with an image) in production after merge, then merges follow-ups as tickets.
- Gotchas: upload error mapping still guessed (errors.ts:60-75); org_id deferred until org mode is confirmed.
