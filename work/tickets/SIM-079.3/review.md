## Attempt 1 — 2026-12-01
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0; "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0; "Types generated successfully"; "check-layers: 1159 files, no violations".
- `pnpm test` — exit 0; Test Files 450 passed | 1 skipped (451); Tests 4460 passed | 7 skipped (4467). Matches impl-log.
- `pnpm build` — exit 0; build completed, route table printed.
- `pnpm test:db` — CI-only; this ticket touches no `src/server/**` or `db/**`.
- `grep -rn "console\." src/ui/report src/lib/report` — no matches.

### Acceptance criteria
- [x] Up to 5 PNG/JPEG/WebP/GIF images of at most 5 MB each can be added and removed; other files are refused with a
      reason — evidence: `src/lib/report/images.test.ts` (types; svg/pdf/empty type refused; 5 MB ok, 5 MB + 1
      `too_large`, 0 byte `empty`; count cap counts existing rows; same name twice and Vietnamese names);
      `src/ui/report/image-list.test.ts` (add with one URL each, refused list with reason, cap across picks, remove);
      `ReportDialog.test.tsx › image picker: hidden multiple input with the accept list…`; refused list rendered with
      `role="status"` at `src/ui/report/ReportDialog.tsx` (refused block). Click interaction itself is untested
      (no DOM in Vitest); see Ming checks.
- [x] After a successful create, each image is uploaded once, in order, as a raw body with the session cookie and
      `X-MM-App` — evidence: `reportClient.test.ts › upload: POST path with id, raw File body, …` (exact headers
      `{Content-Type, X-MM-App}` via `toEqual`, so no Content-Length / Authorization; `credentials: "include"`; body is
      the File; id URL-encoded); `upload-state.test.ts › sequential, once each, in order`;
      `report-state.test.ts › images are uploaded after create; all ok → sent` (one create, then f0, f1).
- [x] If an image fails, the report is not created again; only the failed images are retried; a closed upload window
      or a 429 shows a clear message — evidence: `report-state.test.ts › a failed image gives partial with the report
      id; retry uploads only it and never creates`; `upload-state.test.ts › retry only failed`, `› 429 stops and marks
      the rest not_sent`, `› 404/409/410 gives window_closed per image…`; `errors.test.ts › uploadErrorFrom maps each
      status`; `ReportDialog.test.tsx › partial phase` (retry + Done, closed-window text without retry, 429 text
      "Try again in 2 minutes").
- [x] Object URLs are revoked and nothing about the report or images is logged — evidence: `image-list.test.ts ›
      revokes object URLs on remove and on close/unmount (revokeAll)`; dialog wires `removeImage(…, URL.revokeObjectURL)`
      and an unmount effect `revokeAll(imagesRef.current, …)` (`ReportDialog.tsx`, the `useEffect` after the refs);
      closing sets `tech` to null in `ReportProvider.tsx`, which unmounts the dialog. No `console.*` in the report code;
      upload errors carry only a kind (and Retry-After), never server text or file names.

### Ming verification after merge (not verified here; carry into the PR)
- With the real org-admin-api and a real session: attach 2 images, confirm they appear in the staff view
  (`GET /api/v1/bug-reports/{id}`), and that simap's origin is accepted for uploads (`apps.origins`).
- Confirm the real upload window length and the status code used when it is closed (Assumption A2: 404/409/410).
- Browser checks (no browser in this run, plan A6):
  - "Add images" opens the file picker; picking several files adds rows with thumbnail, name, size; × removes a row;
    a 6th image / a PDF / a >5 MB file is listed as refused with its reason; the button disables at 5.
  - Send with two images where one fails (e.g. block the second request in devtools): partial view shows per-image
    status, "Retry failed images" re-uploads only that one and no second report appears.
  - 390 px wide: the dialog with 5 image rows and long file names still scrolls and the sticky buttons stay reachable.
  - Devtools → Memory/Application: no lingering `blob:` URLs after remove and after closing the dialog.

### Issues
None blocking.

### Scope
- Changed files match the plan's file list, plus `src/ui/report/image-list.ts` / `image-list.test.ts`, justified in
  impl-log "Out-of-plan files" (pure helper so URL revocation is testable without a DOM). Accepted.
- `work/backlog.md` / `work/tickets/SIM-084/ticket.md` SIM-084 MERGED lines are earlier board bookkeeping (ignored as
  instructed).
- No High path touched; no `src/app/api/**`, `src/server/**`, `db/**`, dependency or env change.

### Rules (CLAUDE.md)
No violations found. R1: UI files import only `@/lib/**` and `../` UI modules (`check:layers` clean). R3: no config
added. R4: within plan (see Scope). R5: checks green, new logic tested. R7: not applicable (no route handler).

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- `ReportDialog.tsx` `partialMessage`: with mixed failures (one `window_closed`, one `network`), the summary says the
  upload time has passed while "Retry failed images" is still offered, and the retry re-sends the window-closed image
  too (`uploadImages` retries every non-done item). Harmless (it fails the same way) but slightly confusing; could skip
  `window_closed` items on retry or use the generic partial text when retry is offered.
- `ReportDialog.tsx` `{/* eslint-disable-next-line @next/next/no-img-element … */}` — the project has no ESLint (D2);
  the comment is dead weight.
- `reportClient.upload` treats only 201 as success (A1); a 200 from upstream would mark the image failed and a retry
  could upload it twice. Fine against the documented contract.

### Follow-ups (out of scope)
- Stop the upload run on the first `window_closed` (impl-log follow-up) once A2 is confirmed.
- Optional Playwright smoke for the dialog (A6) if Ming wants browser coverage.
