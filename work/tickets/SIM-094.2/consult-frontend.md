# SIM-094.2 consult: frontend-developer

## SIM-094.2 consult: Import rooms UI (frontend)

### Findings
- The DEV-13 device import (SIM-0xx, merged) is a complete template. It sits in `src/ui/devices/`: `device-import-api.ts`, `import-state.ts`, `ImportDevicesDialog.tsx` and their tests. Mirror it, don't invent a new shape.
- The ticket says "page", but the precedent is a dialog opened from the list page (`DevicesPage` has `onImport` plus `canImport(session?.tier)`). The ticket scope says 'an "Import rooms" entry on the Rooms page', so a dialog on `RoomsPage` fits. No new route is needed. See Q1.
- The room import server API is merged:
  - `GET /api/rooms/import/template`
  - `POST /api/rooms/import/dry-run` and `POST /api/rooms/import` (201). The body is raw `text/csv`, max 1 MB.
  - The report is `RoomImportReport` in `src/lib/rooms/import.ts`: `{okToImport, rows, errors[{row, column|null, code}], summary{rooms, seats}}`. There are no warnings.
- Pure helpers are already in `src/lib/rooms/import.ts`: `ROOM_IMPORT_COLUMNS`, `ROOM_IMPORT_LIMITS`, `ROOM_IMPORT_FILENAME`, `canImportRooms(tier)`, and the types `RoomImportIssue`, `RoomImportErrorCode` (`required|invalid|code_repeated|code_taken|bad_columns`) and `RoomImportRefusalCode`.
- The confirm route can return these codes:
  - `not_allowed` (422)
  - `import_*` whole-file refusals (422), including `import_too_many_seats`
  - `import_invalid` (422)
  - `room_code_taken` (409)
  - `import_busy` (409)
  - `unavailable` (503)
- Existing copy to reuse in `src/ui/copy/api.ts` (lines 125-134):
  - Most `import_*` codes already exist.
  - `import_no_rows` says "no device rows". This is wrong for rooms. Make it neutral, e.g. "The file has no data rows." Check that `src/ui/copy/api.test.ts` or a device test doesn't pin the old text.
  - `room_code_taken` needs an entry in `apiErrorMessage` if one is missing (grep first).
  - `import_busy` says "Another import or device change". Make it neutral too.
- `RoomsPage` already has the `useMemo(createRoomsApi(apiFetch))` pattern, a `Dialog` union state, `canManage` via `atLeastTier(session.tier, "admin")`, and `reload()`. `RoomsView` has a header with a `canManage && <Button icon="add">` slot.

### Recommendations

**1. State structure (pure reducer in lib, UI in ui, page in app)**
- Keep R1. `src/lib` can't import copy or UI, so follow the device precedent for placement:
  - Pure, UI-free logic goes in `src/lib/rooms/import-flow.ts`. It holds the `RoomImportState` union (`pick | checking | preview | importing | done`, same shape as devices), `PICK`, `canConfirm`, `precheckFile` (ext `.csv`, size above `ROOM_IMPORT_LIMITS.maxBytes`), `isWholeFileRefusal` (the six `import_*` codes including `import_too_many_seats`), and `sortIssues`. Sort errors by row, then by `ROOM_IMPORT_COLUMNS` index, with `null` column first.
  - The async steps `dryRunStep` and `confirmStep` take an injected `api` and live next to the helpers. `confirmStep` copies the device logic: it never retries, `import_invalid` re-runs the dry run, whole-file refusals go back to `pick`, and other codes keep the preview with `error`.
  - `src/ui/rooms/room-import-state.ts` is the thin part that touches copy: `issueText(issue)` maps `RoomImportErrorCode` to copy, with an unknown-code fallback, and `summaryNotice(report)` builds the page notice. The spec says "Unit: preview state helpers".
- Simpler alternative: put everything in `src/ui/rooms/room-import-state.ts` as the devices code does. It imports only `lib`, so R1 holds. I recommend this alternative to match the precedent (fewer files) unless the planner wants the lib split. Either is R1-safe.
- No `canImport` is needed in ui: use `canImportRooms` from `@/lib/rooms/import`. It is admin-only, which matches the server. The page's `canManage` is equivalent but use `canImportRooms(session.tier)` so the gate is the server's predicate.

**2. Reading and sending the file**
- Don't read the file in the browser (no `FileReader`, no text decoding). Send the `File` itself as the body with `content-type: text/csv`. The server decodes UTF-8 and BOM. A `File` body (not a stream) lets `apiFetch` re-send it once on 401/403.
- Precheck only extension and size (saves a round trip). Empty files go to the server.
- Keep a `<input type="file" accept=".csv,text/csv">` and reset `e.currentTarget.value = ""` after reading so the same file can be re-picked after the user fixes it. This is the "fix and re-upload" flow in the test plan.

**3. Template download**
- `api.template()` does `GET /api/rooms/import/template` via `apiFetch`, reads `res.blob()`, and takes the filename from `filenameFromDisposition(...)` with `ROOM_IMPORT_FILENAME` as fallback. Then call `saveBlob(blob, filename)` from `../dashboard/save-blob`. Do not use a plain `<a href>`, because the bearer token is in memory.
- Show a template failure as the pick-step error and never throw.

**4. Dry run, apply, and double submits**
- Add `src/ui/rooms/room-import-api.ts` as `createRoomImportApi(fetcher)` returning `{template, dryRun(file), confirm(file)}`. Copy the device version: it catches `ApiAccessError` and other errors into `{ok:false, code}`, parses `{error:{code}}`, and validates the body with an `isRoomImportReport` guard. The guard checks `okToImport` boolean, `rows` finite, `errors` array, and `summary.rooms` and `summary.seats` finite. It could be generic but copying is simpler (R4).
- Double submits, as in the device dialog:
  - A `busy` ref set synchronously in `confirm()` before any `await`.
  - A `runId` ref so stale results are ignored.
  - State moves to `importing` with the submit button `submitting` and `disabled`.
  - The dialog is not dismissible while `checking` or `importing`.
  - A reset effect on `[open]`.
  - `confirm` guards on `canConfirm(state)`.
- Never auto-retry a confirm. R7: `apiFetch` re-sends once on 401/403, and the server gates auth before any write, so this is safe.
- Confirm is disabled when `!okToImport || errors.length > 0`. Also show a blocked reason with `aria-describedby`.

**5. Error mapping**
- Row issues: a table with Row, Column, Reason columns. Use `scope="col"` on the headers and React text only, so nothing from the file is rendered as HTML. Cap at 200 rows with "Show all".
  - Column null renders as "Whole row". Column names come from `roomsCopy.import.columns`, with the raw name as fallback.
  - Reasons per code (copy in `src/ui/copy/import.ts`, per ticket):
    - `required`: "Required"
    - `invalid`: "Not valid"
    - `code_repeated`: "Code is used by another row in this file"
    - `code_taken`: "A room with this code already exists"
    - `bad_columns`: a short header message
  - An unknown code gets the generic text.
- Call-level codes (including `room_code_taken`, `import_busy`, `unavailable`, `unauthenticated`) go through `apiErrorMessage(code)` in the dialog `error` slot.
- Done step: "Created N rooms and M seats" (`summary.rooms`, `summary.seats`). Use singular and plural forms for 1. The page also shows a notice and calls `reload()`.
- Copy lives in `src/ui/copy/import.ts` as the ticket says. A new file is fine. A single `importCopy` can hold rooms text, or a `rooms` key. Don't repurpose `devicesCopy.import`. If `import.ts` is meant to be shared by both features, keep it rooms-only for this ticket (R4).

**6. Tests (Vitest, existing patterns)**
- `src/ui/rooms/room-import-state.test.ts`: `precheckFile`, `canConfirm` (blocked on errors or `okToImport` false), `sortIssues` ordering, `issueText` known and unknown, `dryRunStep` and `confirmStep` branches with a fake api (not csv, 422 whole-file leads to pick without retry, `import_invalid` re-dry-run, `room_code_taken` keeps the preview, success leads to done, confirm called exactly once).
- `src/ui/rooms/room-import-api.test.ts`: mock fetcher. Check method, path, content-type, and that the body is the same File. Check the template filename fallback, error-code parsing, a bad body mapping to `internal`, and `ApiAccessError` mapping (`signed_out` to `unauthenticated`).
- `src/ui/rooms/ImportRoomsDialog.test.tsx`: `renderToStaticMarkup` of the pure view for each step (pick, preview with errors where the submit is disabled and the blocked text is shown, preview clean where it is enabled, done summary with counts, HTML in file name or cell escaped, 200-row cap). Copy the structure of `ImportDevicesDialog.test.tsx`.
- `RoomsView.test.tsx`: the Import button shows only when `canManage` and `onImport` are set, and is absent otherwise (not Admin).
- Browser check (template, upload with one bad row, fix, confirm) is manual or deferred, as in the test plan.

**7. Exact files to touch**
New:
- `src/ui/rooms/room-import-api.ts`
- `src/ui/rooms/room-import-state.ts`
- `src/ui/rooms/ImportRoomsDialog.tsx` (exports `ImportRoomsDialog`, `ImportRoomsView`, `ImportRoomIssuesTable`)
- `src/ui/copy/import.ts`
- tests: `room-import-state.test.ts`, `room-import-api.test.ts`, `ImportRoomsDialog.test.tsx`

Edit:
- `src/ui/rooms/RoomsPage.tsx`: add `importApi` memo, an `importing` flag or a `{kind:"import"}` dialog, a `canImportRooms(session.tier)` gate, a notice on done, and `reload()`.
- `src/ui/rooms/RoomsView.tsx`: optional `onImport` prop and a tonal "Import rooms" button beside "New room", rendered only when `onImport` is given. Note it needs a notice display slot, since `RoomsView` has `actionError` but no success notice. Either reuse `actionError`-style props or add an optional `notice` prop.
- `src/ui/copy/api.ts`: fix the `import_no_rows` and `import_busy` wording to be neutral and add `room_code_taken` if missing.
- `src/ui/copy/rooms.ts`: only if the entry label lives there (`importRooms: "Import rooms"`).
- `RoomsView.test.tsx`: add the button cases.

No server, API route, migration, env or `package.json` changes. `pnpm check:layers`, `typecheck`, `test` and `format:check` apply.

### Risks
- The reuse temptation: don't import from `@/ui/devices/*` into `ui/rooms` for device types. `ImportReport` there has warnings and a different summary, so copy instead of generalizing (R4). A later refactor ticket can unify them.
- The shared `apiErrorMessage` copy edits touch device-import tests. Run `src/ui/devices/*` and `copy/api` tests after the change.
- `import_invalid` after a dry run that was clean means data changed between check and confirm (e.g. a room code taken). The re-dry-run flow shows the new errors, and `room_code_taken` (409) can happen only on a race at write time. Both keep the Admin on the preview.
- Rooms of many seats (up to 5,000 total) mean a large confirm transaction. Show the importing state clearly with no cancel.
- Focus handling and `aria-busy`/`role="status"` as in the device dialog need to be carried over for a11y (heading focus after preview or done).

### Blocking questions for Ming (each with a default)
1. Dialog or separate page? The ticket says "page"; the DEV-13 precedent and the scope line ('"Import rooms" entry on the Rooms page') suggest a dialog. Default: dialog on `/rooms` like Import devices, no new route.
2. Should Managers see the Import button disabled or hidden? Spec ROO-04 says no entry for non-Admins. Default: hidden, Admin only.
3. After a successful import, close the dialog or leave the summary visible? Default: show the done summary in the dialog with a Close button, plus a page notice, and reload the list (as devices do).
4. Should the preview list only errors, or also a table of the valid rows to be created? Spec says dry run lists invalid rows only. Default: errors table plus the counts "N rooms, M seats would be created" (no valid-row table).

No other open questions.
