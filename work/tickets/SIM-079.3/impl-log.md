
## Attempt 1

### Files touched
- `src/lib/report/contract.ts` — `REPORT_PATHS.attachment`, `IMAGE_LIMITS` (single place for contract shapes).
- `src/lib/report/images.ts` (new), `images.test.ts` (new) — pure `checkImages`, `formatBytes`.
- `src/lib/report/errors.ts`, `errors.test.ts` — `UploadError`, `uploadErrorFrom` (404/409/410 → window_closed, A2), `networkUploadError`.
- `src/ui/report/reportClient.ts`, `reportClient.test.ts` — `upload(reportId, file)`.
- `src/ui/report/upload-state.ts` (new), `upload-state.test.ts` (new) — sequential upload, stop on 429/session, retry only non-done.
- `src/ui/report/report-state.ts`, `report-state.test.ts` — `images`/`upload` in `submitReport`, `partial` phase, `retryImages`.
- `src/ui/report/ReportDialog.tsx`, `ReportDialog.test.tsx` — picker, rows, refused list, partial phase, retry.
- `src/ui/report/ReportProvider.tsx` — passes images and `upload`, `onRetry`.
- `src/ui/copy/report.ts` — `images` copy group.

### Tests added
All listed in the plan, with the DOM change below. Report-state also covers "created without an id".

### Plan deviation (no DOM in Vitest)
- Plan's `ReportDialog.test.tsx › revokes object URLs on remove, close, unmount` needs a DOM. Logic moved to the pure helper
  `src/ui/report/image-list.ts` (new, `image-list.test.ts` new: add/refuse/cap, revoke on remove, `revokeAll`); the dialog calls
  these helpers and `revokeAll` in an unmount effect (closing unmounts the dialog). Dialog tests use `renderToStaticMarkup`
  (accept attribute, multiple, partial phase, closed window, 429). Click interaction itself (add/remove in the browser) is not
  covered by an automated test.
- `image-list.ts` / `.test.ts` are not in the plan's file list; required for the above.
- A6: 390 px scroll check not run (no browser); the dialog reuses the existing `scrollable` layout, rows use `min-w-0` + `truncate`.

### Checks
- `pnpm format:check`: all matched files use the correct format.
- `pnpm typecheck && pnpm check:layers`: pass.
- `pnpm test`: Test Files 450 passed | 1 skipped; Tests 4460 passed | 7 skipped.
- `pnpm build`: Compiled successfully.
- `rg "console\." src/ui/report src/lib/report`: nothing.

### Out-of-plan files
`src/ui/report/image-list.ts`, `image-list.test.ts` (see above).

### Follow-ups
- Partial phase for a created report with no `id` in the response shows images as not sent with no retry (edge case, A1).
- Window-closed does not stop the run (each remaining image gets one call, all expected to fail the same way).

### Scope self-check
No change to `src/app/api/**`, `src/server/**`, `db/**`, no new dependency, no logging.
