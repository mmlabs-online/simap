
# Implementation log: BUG-009 (attempt 1)

## Regression test (written first)
`src/lib/report/contract.test.ts > regression BUG-009: body has exactly the org-admin-api keys and the attachment URL
carries account_id`. Run on the untouched code before the fix: FAILED (`AssertionError: expected [ 'account_id',
'description', ...] to include 'summary'`). Passes after the fix.

## Files touched
- `src/lib/report/contract.ts`: new body type, `buildDescription`, `toRequestBody(report, tech, accountId, pageOrigin)`, `?account_id=` on the attachment path, `readCreated` reads `{id}`, `detailsMax` 4500, header "Confirmed against org-admin-api 9c369b6". Required because: root cause.
- `src/lib/report/contract.test.ts`: regression test first, then body/description/limit tests.
- `src/lib/validate/report.ts` (+ test): strips control characters (A3).
- `src/ui/report/reportClient.ts` (+ test): `upload(reportId, accountId, file)`, new URL.
- `src/ui/report/report-state.ts` (+ test): `pageOrigin`; null account gives `editing` with `{kind:"session"}`, no request (A6); reference = id (A7).
- `src/ui/report/ReportProvider.tsx`: passes `window.location.origin`; `uploadWith` binds the account id (null gives session error).
- `docs/requests/org-admin-api-bug-reports.md`: confirmed contract.

## Checks
- `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`, `pnpm build`: exit 0.
- `pnpm test`: all passed (see final run).

## Out-of-plan files
None. `tech-details.ts`, `ReportDialog.tsx`, `copy/report.ts` unchanged (no hard-coded 5000 found).

## Follow-ups
- Send `org_id` once Ming confirms the simap app has org mode on (A1).
- Upload error mapping (`errors.ts`) guesses 404/409/410; real codes are 403 `attachment_upload_closed`, 409 `attachment_limit_reached`, 422 `attachment_incomplete`, 429, 503 (A8).
- The "Reference" line shows the report id; consumers.md says show only "report sent" (A7).
- `ReportProvider.tsx` `uploadWith` has no unit test (UI wiring).

## Scope self-check
Only plan files changed; no extra features.
