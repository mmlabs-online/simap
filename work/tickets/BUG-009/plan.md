Status: READY

# Plan — BUG-009: Sending a problem report always fails with 422 (request body does not match org-admin-api)

No High path is touched (only `src/lib/**`, `src/ui/**`, `docs/**`). The assumptions below (A1-A8) are the points for
Ming to approve; none of them blocks the plan.

## Scope summary
Bug ticket, so the scope reference is the bug report in `ticket.md`. Root cause **confirmed** (file:line):

- `/home/user/simap/src/lib/report/contract.ts:44-62`: `toRequestBody` sends `{ summary, details, type, context?, account_id? }`.
- org-admin-api `app/modules/bug_reports/schemas.py:34-44`: `BugReportCreate` has `model_config = ConfigDict(extra="forbid")` and
  only `account_id: UUID`, `description`, `org_id?`, `page_url?`, `app_version?`, `user_agent?`. So `summary`, `details`,
  `type`, `context` each give 422, and the missing `description` does too.
- Attachment: `contract.ts:10` `REPORT_PATHS.attachment` has no query. The real route is (consumers.md:645-646)
  `POST /api/v1/auth/bug-reports/${reportId}/attachments?account_id=${accountId}`; `auth_router.py:124` declares
  `account_id: uuid.UUID`, so uploads would get 422 once create works.
- 201 body is `{ id, status, created_at }` (`BugReportCreated`, schemas.py:47-50), no `reference`. simap's `readCreated`
  reads `reference` (`contract.ts:64-72`); `report-state.ts:72` falls back to `id`, so it works by accident.

The real contract wins over simap's assumed one (Ming). Quoted from `docs/consumers.md` (lines 625-640, 654, 640):

> `body: JSON.stringify({ account_id, description, page_url: location.href, app_version: "1.4.2", user_agent: navigator.userAgent })` ... `// 201 {"id", "status": "open", "created_at"}`
>
> | `account_id` | Required, UUID. |
> | `description` | Required, 1-5000 characters after trimming; control characters other than newline, carriage return and tab are refused. |
> | `org_id` | Optional UUID. Only for apps that use organizations; a wrong org gives 403 `org_access_denied`, an app without orgs gives 422 `org_not_supported`. |
> | `page_url` | Optional, `http`/`https`, at most 2048 characters. The server keeps scheme, host and path only (query, fragment and user info are dropped), so do not rely on them. |
> | `app_version` | Optional, printable ASCII, 1-64 characters. |
> | `user_agent` | Optional, 1-512 characters, no control characters. |
>
> Unknown fields are refused (422). The app comes from `X-MM-App`, never from the body.

`text.py:15-17` (the exact rules): description control regex is `[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\ud800-\udfff]`,
length is counted in Python characters (code points) after `strip()`; `app_version` must fullmatch `^[\x20-\x7e]{1,64}$`;
`user_agent` must have no `[\x00-\x1f\x7f-\x9f\ud800-\udfff]`; `page_url` must have no whitespace or control characters.

Ticket scope (quoted): "build `description` from the form (summary, type, details and, when "Include technical details"
is on, the technical lines the API has no field for), send `account_id`, `page_url` (absolute), `app_version`,
`user_agent` only when technical details are on, optionally `org_id`; add `?account_id=` to the attachment URL; read the
real 201 body. Keep the dialog UI and copy unless a field limit forces a change." and "Update
`docs/requests/org-admin-api-bug-reports.md` ... and remove the "Assumed" wording in `contract.ts`."

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression test: body for a normal report has exactly the allowed keys; attachment URL carries `account_id`. Fails on `main`, passes after. | `pnpm vitest run src/lib/report/contract.test.ts -t "regression BUG-009"`: on `main` the body has `summary/details/type/context` and the URL has no `account_id`, so it fails; after the fix it passes. Companion at client level: `reportClient.test.ts › create sends only org-admin-api fields` and `upload URL carries account_id`. |
| 2 | Description 1-5000 chars after trim, no control chars; `page_url` absolute http(s); `app_version` printable ASCII <= 64; `user_agent` <= 512. | `contract.test.ts › description fits 5000 for the largest allowed form`, `› control characters never reach description`, `› page_url is absolute http(s) without query`, `› app_version dropped when not printable ASCII or > 64`, `› user_agent cut to 512`; `validate/report.test.ts › strips control characters, keeps \n \r \t`. |
| 3 | Technical details off: no `page_url`, `app_version`, `user_agent`, no technical lines in description. | `contract.test.ts › tech off: body has only account_id and description` and `› description has no technical lines when tech is off`. |
| 4 | 201 body `{ id, status, created_at }` is read; upload uses returned id and `account_id`. | `contract.test.ts › readCreated reads id from the real 201 body`; `reportClient.test.ts › create: 201 {id,status,created_at} gives created.id`; `report-state.test.ts › upload receives the returned id and the account id`. |
| 5 | Contract doc and `contract.ts` say "confirmed against org-admin-api 9c369b6", not "Assumed". | `rg -n "Assumed\|assumed" src/lib/report docs/requests/org-admin-api-bug-reports.md` finds nothing stale; header comment and doc text read "confirmed against org-admin-api 9c369b6". |
| 6 | All checks pass. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. |

## Ming verification after merge
- On production, "Report a problem" with technical details on and off, then with one image: expect the "report sent"
  state and no 422 in the browser network tab. Staff view (`GET /api/v1/bug-reports/{id}`) shows the folded description,
  `page_url` (origin + path only), `app_version`, `user_agent` and the image.
- Confirm simap's origin is in org-admin-api `apps.origins` and simap users are members of the simap app (still listed
  as "not yet known" in the request doc; a 403 `origin_not_allowed` / `not_member` would show here, not a 422).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `/home/user/simap/src/lib/report/contract.ts` | Replace body type/builder (`account_id`, `description`, optional `page_url`, `app_version`, `user_agent`); add `buildDescription`; `REPORT_PATHS.attachment(id, accountId)` with `?account_id=`; `readCreated` reads `{ id, status, created_at }` (drop `reference`); `detailsMax` 5000 → 4500 (A4); header comment "confirmed against org-admin-api 9c369b6" | Root cause | no |
| `/home/user/simap/src/lib/report/contract.test.ts` | Rewrite: regression test first, then body/description/limit tests | Tests | no |
| `/home/user/simap/src/lib/report/tech-details.ts` | No logic change expected; only if A5 needs `app_version` printable check there (prefer doing it in `contract.ts`). Listed so the implementer need not record a deviation | Possible | no |
| `/home/user/simap/src/lib/validate/report.ts` | Strip disallowed control characters from summary and details before measuring (A3) | Control-char rule | no |
| `/home/user/simap/src/lib/validate/report.test.ts` | Control-char cases; limit test uses new `detailsMax` | Tests | no |
| `/home/user/simap/src/ui/report/reportClient.ts` | `upload(reportId, accountId, file)`; use new attachment URL; `create` unchanged apart from body type | Attachment query | no |
| `/home/user/simap/src/ui/report/reportClient.test.ts` | New body (`{account_id, description}`), 201 body `{id,status,created_at}`, upload URL `?account_id=` | Tests | no |
| `/home/user/simap/src/ui/report/report-state.ts` | `submitReport` takes `pageOrigin`; `accountId` null → `editing` with `{kind:"session"}` and no `create` call (A6); `reference = created.id` (A7); upload fn already `(id, file)`, unchanged | Caller of builder | no |
| `/home/user/simap/src/ui/report/report-state.test.ts` | Update bodies/created shapes; add no-account and upload-args tests | Tests | no |
| `/home/user/simap/src/ui/report/ReportProvider.tsx` | Pass `pageOrigin: window.location.origin`; wrap upload as `(id, file) => rt.report.upload(id, accountId, file)` (account read when sending; at retry read again, `null` → `{ok:false,error:{kind:"session"}}`) | Wires new args | no |
| `/home/user/simap/src/ui/report/ReportDialog.test.tsx` | Only if its fixtures use `reference`/old `ReportBody`; adjust types | Compiles | no |
| `/home/user/simap/docs/requests/org-admin-api-bug-reports.md` | Replace "Not yet known" with the confirmed contract (fields table, `?account_id=`, 201 body, upload window "about 15 minutes, server setting", limits); add "confirmed against org-admin-api 9c369b6"; remove the "assumed until confirmed" bullet; add the attachment route query to the routes table | Doc | no |

`src/ui/copy/report.ts` and `ReportDialog.tsx` stay unchanged (the preview still renders the same `TechLine`s; the
"Reference" line keeps showing the report id). `src/lib/report/errors.ts` unchanged (see Assumptions A8).

## Data model / migration
None.

## API contract
simap calls org-admin-api (cookie class: `credentials: "include"`, `X-MM-App`, no `Authorization`); simap has no new endpoint.

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `{identity base}/auth/bug-reports` | JSON `{ account_id, description, page_url?, app_version?, user_agent? }` (`org_id` not sent, A1) | 201 `{ id, status, created_at }` | 401 `session_invalid`, 403, 422, 429 | signed-in verified member of the app |
| POST | `{identity base}/auth/bug-reports/{id}/attachments?account_id=<uuid>` | raw image, `Content-Type` = image type | 201 `{ id, content_type, size_bytes, created_at }` | 401/403/409/411/413/415/422/429/503 | the reporter |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/report/contract.test.ts › regression BUG-009: body has exactly the org-admin-api keys and the attachment URL carries account_id` (FIRST; fails on `main`) | Allowed keys only: `account_id`, `description`, subset of `{org_id, page_url, app_version, user_agent}`; no `summary/details/type/context`; `REPORT_PATHS.attachment("r1","A")` ends `?account_id=A` |
| `contract.test.ts › tech off: body has only account_id and description` | Criterion 3 |
| `contract.test.ts › tech on: page_url = origin + path (no query), app_version, user_agent sent; viewport/occurred_at/tier/error_code folded into description; page_path/app_version/browser not duplicated there` | Criterion 2, A2 |
| `contract.test.ts › description fits 5000 for the largest allowed form` | Summary 200 + details `detailsMax` + longest type label + max tech lines (error_code 64, big viewport) + all separators <= 5000 code points after trim (also with astral characters, e.g. emoji, counted as one) |
| `contract.test.ts › description layout` | Exact string for type, summary, details (empty details gives no blank block), tech block; Vietnamese diacritics survive (NFC) |
| `contract.test.ts › control characters never reach description` | `\x00`, `\x1b`, `\x7f`, `\x85`, lone surrogate removed; `\n \r \t` kept; description never empty after trim |
| `contract.test.ts › app_version dropped when not printable ASCII or > 64; user_agent cut to 512 and dropped when it has controls or is empty; page_url dropped when origin is not http(s) or > 2048` | Optional-field rules (omit, never send an invalid optional) |
| `contract.test.ts › readCreated reads id from the real 201 body` | `{id,status,created_at}` gives `{id}`; unreadable body gives `{id:null}`; non-string id gives null |
| `src/lib/validate/report.test.ts › strips control characters, keeps \n \r \t`; `› details limit is REPORT_LIMITS.detailsMax` | Validation edge cases (empty/null, diacritics already covered) |
| `src/ui/report/reportClient.test.ts › create sends only org-admin-api fields` | JSON body parsed and compared to the builder output; `X-MM-App`, cookie mode unchanged |
| `reportClient.test.ts › upload URL carries account_id` | `${BASE}/auth/bug-reports/r%2F1/attachments?account_id=<uuid>`; raw `File` body; headers unchanged |
| `src/ui/report/report-state.test.ts › no account id: no create call, phase editing with kind session` | A6 |
| `report-state.test.ts › upload receives the returned id` | Criterion 4 (provider-level account wiring is covered by the client URL test) |
| existing `report-state` / `ReportDialog` tests | Updated for the new body and created shapes, behaviour otherwise unchanged |

## Approach
1. Write the regression test first in `contract.test.ts`; run it on the untouched code and record the failure in `impl-log.md`.
2. `contract.ts`: header comment to "Confirmed against org-admin-api 9c369b6 (`docs/consumers.md` "Reporting a bug", `app/modules/bug_reports/{schemas,text}.py`)". New `ReportBody` type. `buildDescription(report, tech)` (pure, A2):
   ```
   [<type label>] <summary>

   <details>                       (block omitted when empty)

   Technical details               (block omitted when tech is off)
   viewport: 390x844
   occurred_at: 2026-11-30T10:00:00.000Z
   tier: user
   error_code: render_error        (only when present)
   ```
   Type labels are fixed English strings in `contract.ts` (data for staff, not UI copy): broken → "Something is broken",
   looks_wrong → "Something looks wrong", other → "Other" (match the existing labels in `src/ui/copy/report.ts`; read that
   file first and reuse its wording). Strip disallowed control characters (regex from `text.py:16`, `u` flag), then trim.
   `toRequestBody(report, tech, accountId, pageOrigin)`: `account_id`, `description`; with tech on also `page_url`
   (`pageOrigin + page_path value`, only when `new URL()` parses, protocol is http/https and length <= 2048; no query or
   fragment), `app_version` (only if `/^[\x20-\x7e]{1,64}$/`), `user_agent` (the `browser` line, only if no
   `/[\x00-\x1f\x7f-\x9f]/` and 1-512 chars). Invalid optionals are omitted, never sent.
3. `validate/report.ts`: remove the same control characters from summary and details (after NFC, before trim and
   measure) so the user's text is never rejected for an invisible character. `REPORT_LIMITS.detailsMax` = 4500 (A4).
4. `reportClient.ts`: `upload(reportId, accountId, file)`; URL via `REPORT_PATHS.attachment(id, accountId)`
   (`encodeURIComponent` on both). Create parses the real 201 via `readCreated`.
5. `report-state.ts` / `ReportProvider.tsx`: wire `pageOrigin`, account id guard, upload wrapper (see Files table).
6. Update the doc; run all checks. Rules: R1 (all code stays in `lib`/`ui`; `pnpm check:layers`), R3/R4 (no config or
   env change; no extra fields), R5 (tests above), no server code, so R6/R7 do not apply.

## Specialist input used
None (fast lane: Size S, Gate none, no consult files).

## Assumptions
For Ming to approve:
- **A1 `org_id` is not sent.** The API accepts it only for apps that use organizations (`service.py:133-141`: app with
  `org_mode == NONE` gives 422 `org_not_supported`). simap's org lives in the Identity token (D5), but whether the simap
  app is registered with organizations in org-admin-api is unknown, and a wrong guess would again make every report fail
  (S1). The report still reaches staff without it. Follow-up: send `store.orgId()` once Ming confirms the simap app has
  org mode on and that staff want the org on a report.
- **A2 Folding into `description`** (layout above): `[type label] summary`, then details, then a "Technical details"
  block holding only the lines with no API field (`viewport`, `occurred_at`, `tier`, `error_code`). `page_path`,
  `app_version`, `browser` go to `page_url`, `app_version`, `user_agent` and are not repeated. With tech off the
  description has no technical block and no optional field is sent. The preview in the dialog is unchanged.
- **A3 Control characters** are stripped silently from summary and details (no new error code or copy) instead of
  refusing the form.
- **A4 `detailsMax` 5000 → 4500** ("a field limit forces a change"): summary (<= 200) + type label + separators +
  technical block (about 200) are folded in front of and behind the details, and the whole must stay <= 5000 after
  trim. The test `description fits 5000 for the largest allowed form` pins this. The dialog's counter/hint, if any,
  reads `REPORT_LIMITS.detailsMax`; the implementer checks `ReportDialog.tsx` and `copy/report.ts` for a hard-coded 5000
  (grep `5000`) and only changes it if found.
- **A5 `page_url`** is `window.location.origin` + the path already in the `page_path` line (query and fragment are
  already removed by `buildTechDetails`, and the server drops them anyway). Sent only with tech on.
- **A6 No account id** (`store.accountId()` is null, e.g. mid sign-in): `submitReport` returns `editing` with
  `{kind:"session"}` and makes no request, because `account_id` is required.
- **A7 "Reference" line**: the 201 has no `reference`, so the dialog keeps showing the report `id` (as today via the
  fallback). Showing a reporter-facing reference stays out of scope; consumers.md says "Show 'report sent' and nothing
  more", so Ming may later prefer to drop the line (follow-up, copy change).
- **A8 Upload error mapping unchanged** (`errors.ts:61-75`, SIM-079.3 A2 guessed 404/409/410 = closed). The real codes
  are 403 `attachment_upload_closed` (details.reason) / `attachment_upload_denied`, 409 `attachment_limit_reached`,
  411, 422 `attachment_incomplete`, 429 `attachment_upload_busy`, 503 retryable. This is a different defect from the 422
  and stays out of scope (R4); record as a follow-up ticket.
- Hotspots: `contract.ts`, `report-state.ts`, `ReportProvider.tsx` and `reportClient.ts` are edited only by this
  ticket among the open tickets I could see; check `work/backlog.md` for another open SIM-079.x ticket before rebasing.
- Local `pnpm dev` cannot call the real API (cookie class, registered origins), so the real check is Ming's, after merge.

## Blocking questions
None.

## Split proposal
None. Estimated 250-350 changed lines including tests.
