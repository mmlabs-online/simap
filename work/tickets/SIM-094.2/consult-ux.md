# SIM-094.2 consult: ux-architect

SIM-094.2 consult (UX/architecture). Read-only; nothing changed. Paths are under /home/user/wt-SIM-094.2.

## Findings
1. **The DEV-13 UI is a close template.** Reuse its structure and test pattern, not its code:
   - `src/ui/devices/ImportDevicesDialog.tsx` is a dialog on `EntityFormDialog` (wide, scrollable) with pure `*Body` and `*View` components and a container.
   - `src/ui/devices/import-state.ts` is the pure state machine: phases pick, checking, preview, importing, done. It has `canConfirm`, `precheckFile`, `dryRunStep`, `confirmStep`, `sortIssues` and `issueText`.
   - `src/ui/devices/device-import-api.ts` is the API client. `import-state.test.ts` and `ImportDevicesDialog.test.tsx` are the tests.
   - The device versions are typed against `@/lib/devices/import`, so rooms need their own typed copies.
2. **The rooms API is merged and complete.**
   - Template: `GET /api/rooms/import/template` returns a CSV attachment.
   - Dry run: `POST /api/rooms/import/dry-run`.
   - Confirm: `POST /api/rooms/import`, which returns 201.
   - Both POSTs take a raw `text/csv` body of at most 1 MB.
   - Types are in `src/lib/rooms/import.ts`. The report is `{okToImport, rows, errors: {row, column|null, code}[], summary: {rooms, seats}}`.
   - There is no `warnings` field, unlike devices.
   - Error codes are `required`, `invalid`, `code_repeated`, `code_taken` and `bad_columns`. `row` is the spreadsheet row, with the header as row 1.
   - Columns are `code`, `name`, `floor`, `seats`. Limits are 1000 rows, 1 MB and 5000 seats in total.
   - Whole-file 422 codes are `import_not_csv`, `import_bad_csv`, `import_bad_header`, `import_no_rows`, `import_too_many_rows` and `import_too_many_seats`. There is also `import_too_large` from the byte read.
   - Confirm refusals are 422 `import_invalid` (re-check inside the transaction), 409 `room_code_taken`, 409 `import_busy`, 503 `unavailable` and 422 `not_allowed`.
3. **The dry run returns no per-room rows, only counts and errors.** The ticket says "preview table from the dry run". With the merged API, the preview can show only the summary (N rooms, M seats) and the error table. A table of the valid rooms needs one of two things: client-side CSV parsing, or a server change that returns the parsed rows. There is no parser in `src/lib` (only `toCsv`). The planner should not widen scope silently (R4).
4. **Shared copy mismatch.** `src/ui/copy/api.ts` lines 125-134 have device wording: `import_no_rows` says "no device rows" and `import_busy` says "device change". These strings are shared by `apiErrorMessage`. Rooms need their own text for those codes, so keep them in `src/ui/copy/import.ts` and map them locally. Do not edit the devices wording.
5. **Entry point.** `RoomsPage.tsx` already computes `canManage = atLeastTier(session.tier, "admin")` and passes it to `RoomsView` (header row, next to the "New room" button). `/rooms` has no `src/app/rooms/**` page of its own that I could find. `canImportRooms(tier)` in `src/lib/rooms/import.ts` is the predicate, so use it or `canManage`.
6. **Page or dialog.** The ticket title says "page". DEV-13 used a dialog, and the spec says only "no import entry" for non-Admins.

## Recommendations
**Flow and states.** Copy the DEV-13 state machine as `src/ui/rooms/import-state.ts`:
- Phases: `pick` → `checking` → `preview` → `importing` → `done`. `pick` carries `{error, retryFile}`.
- `pick` has a template button, a file input (`accept=".csv,text/csv"`) and a hint.
- The client pre-check covers the `.csv` extension and 1 MB only. The server stays the authority.
- Whole-file refusals return to `pick`. A transient failure (503, network) returns to `pick` with `retryFile` so "Check again" works.
- `canConfirm` = phase is `preview` and `okToImport` and `errors.length === 0`.
- Confirm is sent once and never auto-retried (R7; `apiFetch` already re-sends once on 401/403).
- On `import_invalid`, re-run the dry run and show the fresh errors.
- On `room_code_taken`, also re-run the dry run, because the code is now in the table as `code_taken`.
- On `import_busy` or 503, keep the preview and show an error.
- Keep `File` in state, so fixing and choosing the file again is the "fix" path. There is no in-browser editing (out of scope).
- Guard against double submit with a ref, and ignore late results with a run id, as DEV-13 does.
- The `done` phase shows the counts created: "N rooms and M seats", from the confirm response `summary`. After it, call `onDone` so the rooms list reloads. Offer a Close button and a "Import another file" button.
- New files: `src/ui/rooms/room-import-api.ts` (same shape as `device-import-api.ts`, pointing at `/api/rooms/import/*`), `import-state.ts` and `ImportRoomsDialog.tsx`, each with a test.

**Layout and large previews.**
- Use a wide, scrollable `EntityFormDialog`, as DEV-13 does. Top to bottom:
  - file name;
  - a status heading that gets focus ("N rows checked: E errors");
  - a one-line "Importing would create R rooms with S seats.";
  - the blocked reason, when there are errors;
  - the issues table with columns Row, Column, Reason (a Severity column is unnecessary with errors only);
  - a "Choose another file" button.
- Sort issues by row, then by template column order, with row-level issues (column null) first.
- Pagination: 1000 rows can give at most a few thousand issues, so render the first 200 and add a "Show all (N)" button (the DEV-13 `RENDER_CAP` pattern). Real pagination is not needed, because the error table is the only list.
- Make the table header sticky inside the scroll area.
- Render every cell as React text. The file content is never HTML.
- If Ming wants a valid-rooms preview table (see question 1), page it at 50 rows, with a "Showing X-Y of N" line and Previous/Next buttons, or use the same 200 cap with "Show all".

**Error, empty and partial states.**
- Whole-file refusals show one message with an `role="alert"` region, using room-specific text.
- An empty file or a file with only a header gives `import_no_rows`: "The file has no room rows."
- Partial state: some rows are valid and some invalid. Confirm stays disabled, with the text "Fix N errors in the file, then choose it again." Nothing is saved, and the Confirm label shows the would-create count, as in DEV-13.
- If `okToImport` is true and there are no errors, show "No errors" and enable Confirm.
- Template download failure shows an inline error in `pick`.
- A non-Admin who opens the dialog is not possible (the entry is hidden). The server still answers 422 `not_allowed`, so map that code to a message.

**Accessibility.**
- A visible `<label>` on the file input, with `aria-describedby` for the hint.
- A table `<caption class="sr-only">`, `<th scope="col">` and a sticky header.
- Errors use an icon plus text, never colour alone.
- The result heading uses `tabIndex={-1}`, `role="status"`, and takes focus when the phase changes to `preview` or `done`.
- The `checking` phase uses `aria-busy`.
- The disabled Confirm gets `aria-describedby` pointing at the blocked-reason paragraph.
- Dialog focus trap and Escape come from `EntityFormDialog`. The dialog is not dismissible while `checking` or `importing`.
- Keyboard: all controls are native, so no custom keys are needed.

**Copy (D36).** Create `src/ui/copy/import.ts` exporting `importCopy` with these keys:
- `entry`: "Import rooms"
- `title`: "Import rooms"
- `subtitle`: "Add many rooms and their seats from a CSV file. Nothing is saved until you confirm."
- `steps`: "1. Download the template. 2. Fill it in and choose the file. 3. Check the result and import."
- `templateButton`: "Download template"
- `templateNote`: "Columns: code, name, floor, seats. Up to 1,000 rows, 5,000 seats in total and 1 MB. Existing rooms are never changed."
- `fileLabel`: "CSV file"
- `fileHint`: "A .csv file saved as UTF-8."
- `checking`: "Checking the file…"
- `counts(rows, errors)`: "N rows checked: E errors."
- `wouldDo(rooms, seats)`: "Importing would create R rooms with S seats."
- `noIssues`: "No errors."
- `blockedReason(n)`: "Fix N errors in the file, then choose it again."
- `headers`: Row, Column, Reason
- `wholeRow`: "Whole row"
- `errors.required`: "A value is required."
- `errors.invalid`: "The value is not valid. Fix it in the file."
- `errors.code_repeated`: "This room code appears more than once in the file."
- `errors.code_taken`: "A room with this code already exists."
- `errors.bad_columns`: "The columns of this row do not match the header."
- `unknownIssue`: "This row has a problem. Check it in the file."
- `confirm(rooms)`: "Import N rooms" (singular: "Import 1 room")
- `importing`: "Importing…"
- `showAll(n)`: "Show all (N)"
- `chooseAnother`: "Choose another file"
- `checkAgain`: "Check again"
- `done.title`: "Import finished"
- `done.created`: "Rooms created"
- `done.seats`: "Seats created"
- `done.close`: "Close"
- `done.another`: "Import another file"
- `doneNotice(rooms, seats)`: "Imported N rooms with M seats."
- Whole-file messages that override the shared device wording:
  - `import_no_rows`: "The file has no room rows."
  - `import_bad_header`: "The header row must be exactly: code, name, floor, seats."
  - `import_too_many_seats`: "The file would create more than 5,000 seats. Split it into smaller files."
  - `import_busy`: "Another import is in progress. Try again in a moment."
  - `import_invalid` and `room_code_taken`: "The file changed since the check. Review the errors and try again."
  - The rest reuse `apiErrorMessage`.

**Tests (R5).** Unit-test the state helpers as in `import-state.test.ts`: `precheckFile`, `canConfirm`, `sortIssues`, and the `dryRunStep`/`confirmStep` transitions with a fake API. Add a view test for Confirm disabled with errors and enabled without. Add an API client test, and an Admin-only entry test in `RoomsView.test.tsx`.

## Risks
- Building a valid-rooms preview table needs client CSV parsing or an API change, which is out of the ticket as written.
- The `src/ui` layer must not import `src/server`. Types and constants from `@/lib/rooms/import` are fine (R1; run `pnpm check:layers`).
- Seat codes are not shown in the preview. They come from the room counter at confirm time (ROO-02, D30).
- Because confirm re-validates inside the transaction, the result can differ from the preview (`import_invalid`). The UI must handle that path.

## Blocking questions for Ming
1. **Is a preview of the valid rooms needed, or are the summary and the error table enough?** The merged dry run returns only counts and errors. Default: summary plus error table only, with no API change. This matches the acceptance criteria, which require "every row error" and the counts. A valid-rooms table goes to a follow-up.
2. **Dialog or separate page?** The ticket says "page", but DEV-13 uses a dialog opened from the list. Default: a dialog opened from an "Import rooms" button beside "New room" on `/rooms`, for consistency with DEV-13 and no new route or nav entry. A route `/rooms/import` is possible if Ming prefers.
3. **Should the Confirm button label include the count ("Import 12 rooms")?** Default: yes, as in DEV-13.

I assumed Manager and User see no entry, in line with ROO-04 and D108.
