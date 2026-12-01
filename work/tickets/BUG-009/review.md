## Attempt 1 — 2026-12-01
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1217 files).
- `pnpm typecheck` — exit 0 (next typegen + tsc --noEmit clean).
- `pnpm check:layers` — exit 0, "1162 files, no violations".
- `pnpm test` — exit 0, Test Files 451 passed | 1 skipped (452); Tests 4488 passed | 7 skipped (4495).
- `pnpm build` — exit 0.
- `pnpm test:db` — CI-only; no DB code touched.
- Regression run by reviewer: `git archive origin/main` into a scratch dir, the branch's `src/lib/report/contract.test.ts`
  and `src/ui/report/reportClient.test.ts` copied over, `vitest run` on them: exit 1, 11 failed, including
  `regression BUG-009: body has exactly the org-admin-api keys and the attachment URL carries account_id` with
  `AssertionError: expected [ 'account_id', 'description', …(4) ] to include 'summary'` (the same failure impl-log
  records), `upload: POST path with id ...` (URL without `?account_id=`) and `readCreated reads id from the real 201
  body`. All pass on the branch.

### Contract check against org-admin-api 9c369b6 (read-only clone)
- Body: `schemas.py:34-44` `BugReportCreate` (`extra="forbid"`; `account_id`, `description`, `org_id?`, `page_url?`,
  `app_version?`, `user_agent?`) matches `ReportBody` in `src/lib/report/contract.ts:50-56`; `org_id` is not sent (A1, Ming).
- `description`: `text.py` `clean_description` strips, needs 1..5000 `len()` (code points) and refuses
  `[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\ud800-\udfff]`. simap uses the same class with the `u` flag (`contract.ts:69`), so
  only lone surrogates are dropped and emoji pairs stay. The result is never empty because the summary is required
  (`validate/report.ts`) and the `[label]` prefix is always there. Length is bounded: summary 200 + details 4500 + label,
  separators and tech block (error_code at most 64 via `tech-details.ts` `ERROR_CODE_RE`). Pinned by `description fits 5000
  code points for the largest allowed form`.
- `page_url`: `reduce_page_url` needs http(s), a host, at most 2048, no whitespace or controls. simap sends
  `url.origin + url.pathname` from `new URL()`, which percent-encodes, only for http(s) (`contract.ts:108-118`).
- `app_version`: `^[\x20-\x7e]{1,64}$` fullmatch, the same regex in `contract.ts:119-120`. `user_agent`: `check_printable`
  needs 1..512 with no `[\x00-\x1f\x7f-\x9f\ud800-\udfff]`, and `contract.ts:121-125` matches it.
- 201: `BugReportCreated {id, status, created_at}`; `readCreated` reads `id` only (`contract.ts:130-134`).
- Attachment: `auth_router.py:124` `account_id: uuid.UUID` query, and consumers.md shows
  `/auth/bug-reports/${reportId}/attachments?account_id=${accountId}`. This matches `REPORT_PATHS.attachment`
  (`contract.ts:11-12`, both parts `encodeURIComponent`-ed).

### Acceptance criteria
- [x] Regression test fails on `main`, passes after. Evidence: `contract.test.ts › regression BUG-009: ...` (reviewer
      ran it against `origin/main` code: FAIL, see Checks; on the branch: pass). The client-level companion is
      `reportClient.test.ts › upload: POST path with id ...`, which asserts `?account_id=${ACC}`.
- [x] Description 1-5000 after trim and control rule; `page_url` absolute http(s); `app_version` printable ASCII <= 64;
      `user_agent` <= 512. Evidence: `contract.test.ts › description fits 5000 ...`, `› control characters never reach
      description ...`, `› optional fields are omitted when invalid, never sent` (ftp origin dropped, `é1` / 65-char
      version dropped, 600-char UA cut to 512, query stripped from page_url); `validate/report.test.ts › strips control
      characters, keeps newline, return and tab`.
- [x] Tech off sends no technical fields. Evidence: `contract.test.ts › tech off: body has only account_id and description,
      no technical lines`; `report-state.test.ts › includeTech false → body has only account_id and description`.
- [x] 201 `{id,status,created_at}` read; upload uses the returned id and `account_id`. Evidence: `contract.test.ts ›
      readCreated reads id from the real 201 body`; `reportClient.test.ts › create: ...` (201 `{id,status,created_at}` →
      `created: {id:"i1"}`); `report-state.test.ts › images` (uploads `r1:f0.png`, `r1:f1.png` use the returned id);
      account binding in `src/ui/report/ReportProvider.tsx:24-30` (`uploadWith`), read by reviewer (no unit test, see Nits).
- [x] "Confirmed against org-admin-api 9c369b6" replaces "Assumed". Evidence: `contract.ts:1-5`,
      `docs/requests/org-admin-api-bug-reports.md` "## Request body (confirmed against org-admin-api 9c369b6)". A
      case-insensitive search for `assumed` finds only `src/lib/report/errors.ts:60` (the SIM-079.3 upload-status
      guess, out of scope per plan A8).
- [x] All checks pass (see Checks).

### Ming verification after merge (from plan; not verified here)
- On production, send "Report a problem" with technical details on, then off, then with one image. Expect "report sent" and
  no 422 in the network tab. The staff view shows the folded description, `page_url` (origin + path), `app_version`,
  `user_agent` and the image.
- Confirm simap's origin is in org-admin-api `apps.origins` and simap users are members of the simap app (a 403
  `origin_not_allowed` / `not_member` would show here).

### Scope
Changed files: `contract.ts` (+test), `validate/report.ts` (+test), `reportClient.ts` (+test), `report-state.ts` (+test),
`ReportProvider.tsx`, `docs/requests/org-admin-api-bug-reports.md`, and the ticket's work files and board row. All of
them are in the plan's file list. No High path is touched (checked against `.github/risk-tiers.yml`).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: changes stay in `lib`/`ui`, and `check:layers` is clean. R3: no config or env change. R4: no
extra fields or features. R5: checks green, and the new logic has tests. R6/R7 do not apply (no server code).

### Blockers from review agents
None.

### Nits (do not block)
- 💭 `uploadWith` in `src/ui/report/ReportProvider.tsx:24-30` (null account → `{kind:"session"}`, otherwise forwards the
  account id) has no unit test. The logic is tiny and the URL side is tested. impl-log already lists it as a follow-up.
- 💭 The plan named companion tests `reportClient.test.ts › create sends only org-admin-api fields` / `› upload URL
  carries account_id` and `report-state.test.ts › upload receives the returned id and the account id`. The existing tests
  were updated to cover the same assertions under their old names instead.
- 💭 The branch adds the BUG-009 row to `work/backlog.md` (the board normally changes only on `main`). This is
  orchestrator bookkeeping on the session branch and has no effect on the code.

### Follow-ups (out of scope)
- Upload error mapping in `src/lib/report/errors.ts:60-75` still guesses 404/409/410. The real codes are 403
  `attachment_upload_closed` / `attachment_upload_denied`, 409 `attachment_limit_reached` (currently shown as "window
  closed"), 411, 422 `attachment_incomplete`, 429 `attachment_upload_busy`, and 503 with `details.retryable` (plan A8).
- Send `org_id` once Ming confirms the simap app has org mode on in org-admin-api (A1).
- consumers.md says "Show 'report sent' and nothing more"; the dialog still shows the report UUID as "Reference" (A7).
