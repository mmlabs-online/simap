Verdict: PASS
## Attempt 1 — 2026-12-03

### Checks (run by reviewer)
- `pnpm format:check` — exit 0 ("All matched files use the correct format").
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1369 files, no violations".
- `pnpm test` — exit 0; Test Files 533 passed | 1 skipped (534); Tests 5344 passed | 7 skipped (5351). Same as impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` — CI-only; this diff touches no server, lib or DB code.
- `rg dangerouslySetInnerHTML src/ui/devices` — no matches.
- Browser smoke test: not run. The Devices page needs an Identity sign-in and a database, so a Playwright render of the
  built page cannot reach the dialog without them. Listed under Ming's manual check below.

### Acceptance criteria
- [x] Only Admins see the import entry — evidence: `DevicesView.test.tsx` › "Import devices button only when onImport
  is set"; `import-state.test.ts` › "canImport › admin only"; `DevicesPage.tsx` passes `onImport` only when
  `canImport(session?.tier)` (`import-state.ts:30`, which is the server's `canCreate`, `rules.ts:18` `tier === "admin"`).
  Users are redirected off the page by `devicesPageRedirect`.
- [x] Template download, `.csv` upload, every error and warning with row, column and reason, errors distinct from
  warnings — evidence: `device-import-api.test.ts` › template (GET + Content-Disposition filename + fallback), › "POST
  text/csv with the File itself as body, whatever file.type says"; `import-state.test.ts` › sortIssues (keeps every
  issue), › issueText (copy for every code); `ImportDevicesDialog.test.tsx` › "semantic table … one row per issue", ›
  "error rows carry label, block icon and danger class; warning rows the info icon and warning class" (label + icon +
  colour, not colour alone), › 200 cap + "Show all".
- [x] Confirm disabled while any row error remains; warnings only can confirm — evidence: `import-state.test.ts` ›
  canConfirm; `ImportDevicesDialog.test.tsx` › "submit disabled with a described reason when errors remain", › "submit
  enabled and reads Import N devices with warnings only", › "submit disabled with the Importing label while
  importing"; `kit.test.tsx` › "wide, submitDisabled and submitDescribedBy are additive; defaults are unchanged".
- [x] After confirm, summary of created / assigned / in org inventory and list refresh; 409/422 shows its message,
  nothing created — evidence: `import-state.test.ts` › confirmStep (201 → done with the confirm report; import_invalid
  re-runs dry run, confirm called once; import_busy keeps preview, confirm called once; inventory_number_taken /
  unavailable / not_allowed keep preview; whole-file refusals → pick); `ImportDevicesDialog.test.tsx` › "done step shows
  the three counts …", › "import_busy shows its copy and keeps submit enabled"; `DevicesPage.tsx` `onDone` sets the
  status notice and switches the filter via `filterAfterCreate` or calls `refreshDevices()`. "Nothing is created" is the
  server's transaction (SIM-126.1); the UI never re-sends confirm (`confirmStep` and the `busy` ref in
  `ImportDevicesDialog.tsx:367-379`). Cancel/Esc/scrim are disabled during checking/importing
  (`EntityFormDialog.tsx` `disabled={!dismissible}`), so a confirm result cannot be dropped by closing.
- [x] Copy in `src/ui/copy/`; no server import — evidence: `src/ui/copy/devices.ts` `import` block with
  `satisfies Record<ImportColumn|ImportErrorCode|ImportWarningCode, string>`; refusal messages via `apiErrorMessage`;
  `pnpm check:layers` no violations; file name escaped (`ImportDevicesDialog.test.tsx` › "file name renders as text,
  escaped").

### Scope
All 12 changed product/test files are in the plan's file list. `work/**` changes are loop bookkeeping (board, M-140,
SIM-126.1 → MERGED). No High path touched. Diff is ~630 new product lines + ~150 changed, over the A7 ~600 estimate; the
implementer recorded this in impl-log as the plan asked.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: ui imports only ui, lib and copy (`pnpm check:layers`). R3: no env. R4: in plan. R5: new logic
tested. D36: all strings in `src/ui/copy/devices.ts`. R7 is server-side; the UI does not retry confirm.

### Blockers from review agents
None (no review trigger matches: no `src/server/`, auth, migration or workflow path changed).

### Nits (do not block)
- `ImportDevicesDialog.tsx:162-166`: `role="status"` on the `<h3>` replaces its heading role for assistive tech. The
  plan asked for this, so it is not a deviation; a `<p role="status">` inside the heading, or `aria-live` on a wrapper,
  would keep both.
- `ImportDevicesDialog.tsx:144`: the "Members who received a device were notified." note shows even when
  `summary.assign === 0`.
- `device-import-api.ts:146-161`: `isImportReport` checks the `errors` and `warnings` arrays but not their items
  (`row`, `column`, `code`). The server is trusted, so a bad item would only render as blank or generic text.
- `ImportDevicesDialog.tsx:381-389`: `template()` has no run guard; a late template failure after the dialog closed
  only sets the `templateError` state, which the next open resets.

### Ming verification (manual, not blocking acceptance)
- On `pnpm dev` as Admin, open Devices → Import devices. Download the template, then upload (a) the template
  unchanged, (b) a file with errors and (c) a file with warnings only. Check that the table is readable at
  `max-w-3xl`, that the sticky header and footer work while scrolling, that focus moves to the counts line after the
  dry run, and that the page notice and list refresh show after Close. Then check My devices for the assigned member.
  Sign in as Manager to confirm the button is hidden.

### Follow-ups (out of scope)
- Consider hiding the notify note when no device was assigned (nit above).
