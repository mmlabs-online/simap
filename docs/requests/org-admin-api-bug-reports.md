# org-admin-api bug reports (contract as received) and a follow-up request for anonymous reports

Status: **shipped** in org-admin-api as ADM-028 (text report) and ADM-030 (image attachments), both merged on its
`main` (relayed by Ming, 2026-11-30). The org-admin-api code and `docs/consumers.md` win over this note.
Decisions: simap D89 (amended by D90), SYS-05. Tickets: SIM-079.1 (in app), SIM-079.2 (sign-in screens, on hold).

## App-facing routes (auth class `cookie`)
Every request needs the `mm_device` cookie (`credentials: "include"`), an `Origin` listed in the app's
`apps.origins`, and the header `X-MM-App: <key>`. The account must have a verified email and be a member of the app.
simap's `identityClient` already has this mode (`cookie` = credentials include + `X-MM-App`).

| Method | Path | Result | Notes |
|---|---|---|---|
| POST | `/api/v1/auth/bug-reports` | 201 `BugReportCreated` | Text report. The reporter comes from the session and the app from `X-MM-App`, never from the body. Rate limit `bug_report_create`. Errors: 401 / 403 / 422 / 429. |
| POST | `/api/v1/auth/bug-reports/{report_id}/attachments` | 201 `BugReportAttachmentRead` | One image per request (PNG / JPEG / WebP / GIF, at most 5 MB, at most 5 per report). The body is the raw file; `Content-Length` is required. The type is checked from the content, not the header. Only the reporter may upload, while the report is open and inside its upload window. |

Code (org-admin-api): `app/modules/bug_reports/auth_router.py:35`, `:107`.

Staff side (Bearer `admin:*`, `app/modules/bug_reports/router.py`): `GET /api/v1/bug-reports` (Page),
`GET /api/v1/bug-reports/{report_id}`, `PATCH /api/v1/bug-reports/{report_id}` (done / reopen),
`GET /api/v1/bug-reports/{report_id}/attachments/{attachment_id}/content`.

## Not yet known in simap (planner reads org-admin-api `docs/consumers.md` if reachable, else assumes)
- The request body of `POST /bug-reports` (field names, length limits, whether free-form context such as page, app
  version, browser or org is accepted) and the fields of `BugReportCreated` (id or reference to show the reporter).
- The upload window after creating a report, and what "open" means.
- Assumed by SIM-079.1 until confirmed: `src/lib/report/contract.ts` (plan A1-A5).
- Whether simap's production origin (and localhost for dev) is in `apps.origins`, and whether every simap member is
  a member of the simap app.

## Request to org-admin-api (follow-up, for SIM-079.2)
Allow a bug report from someone who is not signed in (the sign-in screens of a consumer app): no session; the app
from `X-MM-App` and the `Origin` check as today; a Turnstile token verified by org-admin-api; an optional contact
email; a stricter rate limit (for example per IP); marked anonymous for staff. Attachments for such reports are
optional. Until then simap shows no report entry on the sign-in screens.
