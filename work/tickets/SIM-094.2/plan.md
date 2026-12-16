Status: BLOCKED

# Plan — SIM-094.2: Import rooms page: template download, upload, preview with row errors, confirm

The plan is complete and written against the proposed defaults in `## Blocking questions`. If Ming accepts the
defaults, set Status to READY and implement as written. No High path is touched.

## Scope summary
`docs/spec-v1.md` ROO-04 (lines 329-342):
> **ROO-04 Bulk import of rooms and seats from CSV** (Admin; D119, Ming 2026-12-03; P2)
> - [ ] Only an Admin (including the D86 super-admin grant) imports; a Manager or User cannot (422 `not_allowed`) and
>   sees no import entry.
> - [ ] Input is a CSV file only: no `.xlsx` and no new dependency. One row = one room: code, name, floor and number of seats.
> - [ ] Each row creates one room and that number of seats. Seat codes come from the room counter (ROO-02, D30) ...
> - [ ] Create-only: a row whose room code already exists in the org (or repeats another row's code) is a row error.
> - [ ] **Dry run** first: lists every invalid row (row number, field, reason) and writes nothing.
> - [ ] **Confirm** applies every row in one transaction, or nothing if any row fails at write time (SYS-02). Re-checks
>   run inside the transaction; domain refusals are 409/422, never 401/403 (R7).

`docs/spec-v1.md` §9 (lines 3061-3063): "**CSV create-only import of rooms and seats** (ROO-04, D119) ... **is in scope.**"

`work/decisions.md` D119: "Bulk import of rooms and seats from CSV only ..., Admin only ... A dry run lists every
invalid row and writes nothing; confirm applies everything in one transaction or nothing."
D108 (3): the Admin gets create/edit/disable/delete on the Rooms list; Managers see the list without write actions.
D36: UI copy is English and lives in copy files. D52/D139: management screens stay on the clean UI kit.

Ticket scope: "Import rooms" entry on the Rooms page (Admin only), clean UI kit (D52). Download template; choose
file; preview from the dry run with per-row errors; Confirm (disabled while any row has an error); result summary.
Copy in `src/ui/copy/import.ts`. Out of scope: editing rows in the browser.

The server side is merged (SIM-094) and is not changed by this ticket:
- `src/lib/rooms/import.ts`: `ROOM_IMPORT_COLUMNS`, `ROOM_IMPORT_LIMITS` (1000 rows, 1 MB, 5000 seats),
  `ROOM_IMPORT_FILENAME`, `canImportRooms(tier)`, types `RoomImportReport`, `RoomImportIssue`, `RoomImportErrorCode`,
  `RoomImportRefusalCode`.
- `GET /api/rooms/import/template`, `POST /api/rooms/import/dry-run`, `POST /api/rooms/import` (201,
  `src/app/api/rooms/import/route.ts`). The confirm body is a `RoomImportReport`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only Admins see the entry and the import dialog (ROO-04 "sees no import entry"). | `RoomsView.test.tsx` › "Import rooms button only when onImport is set" (absent for `canManage=false`/no `onImport`, present with it); `room-import-state.test.ts` › "canImportRooms gate: admin only" (asserts `canImportRooms("manager")`/`("user")` false, used by `RoomsPage`); code read of `RoomsPage.tsx`: `onImport` passed only when `canImportRooms(session.tier)`. |
| 2 | Uploading shows the dry-run preview with every row error (row, column, reason); Confirm is disabled while errors remain. | `ImportRoomsDialog.test.tsx` › "preview with errors: every issue row rendered, submit disabled, blocked reason linked by aria-describedby"; › "clean preview: submit enabled and labelled Import N rooms"; › "200-row cap and Show all"; `room-import-state.test.ts` › `canConfirm` cases, `sortIssues` order, `dryRunStep` success → preview. |
| 3 | Confirm creates the rooms and shows how many rooms and seats were created. | `room-import-state.test.ts` › "confirmStep success → done with the confirm report; confirm called once"; `ImportRoomsDialog.test.tsx` › "done step shows rooms and seats created"; `room-import-state.test.ts` › `summaryNotice` singular/plural; `RoomsPage.tsx` code read: `onDone` sets the notice and calls `reload()`. |
| 4 | Whole-file refusals and call failures show a message and never auto-retry a confirm (R7). | `room-import-state.test.ts` › whole-file refusal → pick without retry file; 503 → pick with retry file; `import_invalid` and `room_code_taken` → one re-dry-run, confirm called exactly once; `import_busy` → preview kept with error. |
| 5 | Shared device wording is not changed; rooms show room wording for `import_no_rows` and `import_busy`. | `room-import-state.test.ts` › "roomImportErrorMessage overrides import_no_rows and import_busy, falls back to apiErrorMessage"; `git diff --stat` shows no change to `src/ui/copy/api.ts` or `src/ui/devices/**`; existing `src/ui/devices/*.test.ts*` pass unchanged. |
| 6 | Checks green. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. |

## Ming verification after merge
- Browser flow from the ticket's test plan, on a local or hosted instance signed in as an Admin: open `/rooms`,
  "Import rooms" → Download template → upload a file with one bad row (e.g. a room code that already exists) → the
  error table lists it and Import is disabled → fix the file, choose it again → Import → "N rooms and M seats" shown and
  the list reloads with the new rooms. Signed in as a Manager, no "Import rooms" button appears.
  (The reviewer may run this locally with `pnpm dev` + `pnpm seed:dev` if a DB is available; it is not required for PASS.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/rooms/room-import-api.ts` | create | `createRoomImportApi(fetcher)` → `{template, dryRun(file), confirm(file)}` and `isRoomImportReport` guard; copy of `src/ui/devices/device-import-api.ts` (lines 1-92) with paths `/api/rooms/import/*`, `ROOM_IMPORT_FILENAME`, and a guard for `summary.rooms`/`summary.seats` and no `warnings`. Reuses `filenameFromDisposition` from `../dashboard/export-api`. | Template, dry run, confirm calls | No |
| `src/ui/rooms/room-import-state.ts` | create | State machine copied from `src/ui/devices/import-state.ts` (lines 13-123), typed on `RoomImportReport`: `RoomImportState`, `PICK`, `RoomImportCalls`, `canConfirm`, `precheckFile` (`.csv`, `ROOM_IMPORT_LIMITS.maxBytes`), `isWholeFileRefusal` (adds `import_too_many_seats`), `sortIssues` (errors only, row then `ROOM_IMPORT_COLUMNS` order, null column first), `issueText`, `roomImportErrorMessage`, `dryRunStep`, `confirmStep`, `summaryNotice`. | Pure preview state helpers (ticket test plan "Unit: preview state helpers") | No |
| `src/ui/rooms/ImportRoomsDialog.tsx` | create | `ImportRoomIssuesTable`, `ImportRoomsBody`, `submitState`, `ImportRoomsView` (pure) and `ImportRoomsDialog` (container); copy of `src/ui/devices/ImportDevicesDialog.tsx` (lines 1-416) without the Severity column and warnings, with rooms copy and `roomImportErrorMessage` instead of `apiErrorMessage` for the error slot. | The import UI | No |
| `src/ui/copy/import.ts` | create | `importCopy` (rooms import text, list below); ticket: "Copy in `src/ui/copy/import.ts`". | D36 | No |
| `src/ui/rooms/RoomsPage.tsx` | modify | `importApi` memo; `importing` flag; `notice` state; pass `onImport` only when `session && canImportRooms(session.tier)`; render `ImportRoomsDialog` with `onDone` → notice + `reload()`. | Entry point and list refresh | No |
| `src/ui/rooms/RoomsView.tsx` | modify | Optional `onImport?: () => void` (tonal "Import rooms" button, icon `upload`, before "New room" in the header at lines 46-53, rendered only when `onImport` is set) and optional `notice?: string \| null` (`role="status"` paragraph beside `actionError`, lines 55-59). | Admin-only entry and result notice | No |
| `src/ui/rooms/room-import-api.test.ts` | create | Tests below | R5 | No |
| `src/ui/rooms/room-import-state.test.ts` | create | Tests below | R5 | No |
| `src/ui/rooms/ImportRoomsDialog.test.tsx` | create | Tests below | R5 | No |
| `src/ui/rooms/RoomsView.test.tsx` | modify | Button and notice cases | R5 | No |

Not touched: `src/ui/copy/api.ts`, `src/ui/copy/devices.ts`, `src/ui/devices/**`, `src/lib/**`, `src/server/**`,
`src/app/**`, migrations, env, `package.json`.

`src/ui/copy/import.ts` keys (`importCopy`), worded from consult-ux.md and the DEV-13 copy:
- `entry`: "Import rooms"; `title`: "Import rooms"; `subtitle`: "Add many rooms and their seats from a CSV file. Nothing is saved until you confirm."
- `steps`: "1. Download the template. 2. Fill it in and choose the file. 3. Check the result and import."
- `templateButton`: "Download template"; `templateNote`: "Columns: code, name, floor, seats. Up to 1,000 rows, 5,000 seats in total and 1 MB. Existing rooms are never changed."
- `fileLabel`: "CSV file"; `fileHint`: "A .csv file saved as UTF-8, up to 1,000 rows and 1 MB."
- `checking`: "Checking the file…"; `fileName(name)`: "File: {name}"
- `counts(errors, rows)`: "{rows} rows checked: {errors} errors." (singular forms for 1)
- `wouldDo(rooms, seats)`: "Importing would create {rooms} rooms with {seats} seats." (singular forms)
- `noIssues`: "No errors."; `issuesCaption`: "Errors found in the file"
- `headers`: `{row: "Row", column: "Column", reason: "Reason"}`; `wholeRow`: "Whole row"
- `columns`: `{code, name, floor, seats}` → same words, `satisfies Record<RoomImportColumn, string>`
- `errors` (`satisfies Record<RoomImportErrorCode, string>`): `required` "A value is required."; `invalid` "The value is not valid. Fix it in the file."; `code_repeated` "This room code appears more than once in the file."; `code_taken` "A room with this code already exists."; `bad_columns` "The columns of this row do not match the header."
- `unknownIssue`: "This row has a problem. Check it in the file."
- `blockedReason(n)`: "Fix {n} errors in the file, then choose it again." (singular)
- `confirm(n)`: "Import {n} rooms" / "Import 1 room"; `importing`: "Importing…"; `showAll(n)`: "Show all ({n})"
- `chooseAnother`: "Choose another file"; `checkAgain`: "Check again"; `close`: "Close"
- `done`: `{title: "Import finished", rooms: "Rooms created", seats: "Seats created", close: "Close"}`
- `doneNotice(rooms, seats)`: "Imported {rooms} rooms with {seats} seats." (singular forms)
- `refusals` (room wording for shared codes that are worded for devices in `src/ui/copy/api.ts` lines 130 and 134):
  `import_no_rows` "The file has no room rows."; `import_busy` "Another import or room change is in progress. Try again in a moment."

## Data model / migration
None.

## API contract
None (consumes the merged SIM-094 endpoints unchanged):
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/rooms/import/template` | — | CSV attachment | 200, 401/403 (wrapper), 422 `not_allowed` | Admin |
| POST | `/api/rooms/import/dry-run` | `text/csv` body ≤ 1 MB | `RoomImportReport` | 200; 422 `import_*`, `not_allowed`; 503 `unavailable` | Admin |
| POST | `/api/rooms/import` | `text/csv` body ≤ 1 MB | `RoomImportReport` | 201; 422 `import_*`, `import_invalid`, `not_allowed`; 409 `room_code_taken`, `import_busy`; 503 `unavailable` | Admin |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `room-import-api.test.ts` › dryRun/confirm POST the same File with `content-type: text/csv` to `/api/rooms/import/dry-run` and `/api/rooms/import` | client shape |
| `room-import-api.test.ts` › 201/200 body passing `isRoomImportReport` → ok; body missing `summary.seats` or with non-array `errors` → `internal`; non-JSON → `internal` | guard |
| `room-import-api.test.ts` › error body `{error:{code:"import_bad_header"}}` → that code; `ApiAccessError("signed_out")` → `unauthenticated`; thrown network error → `unavailable` | error mapping |
| `room-import-api.test.ts` › template: blob + filename from content-disposition; no header → `ROOM_IMPORT_FILENAME`; 422 → code | template |
| `room-import-state.test.ts` › canImportRooms gate: admin only | AC1 |
| `room-import-state.test.ts` › canConfirm: true only for preview with okToImport and no errors; false for okToImport false, errors present, pick, checking, importing, done | AC2 |
| `room-import-state.test.ts` › precheckFile: `.txt` → `import_not_csv`; `.CSV` ok; size `maxBytes+1` → `import_too_large`; size 0 → null (server decides) | precheck |
| `room-import-state.test.ts` › isWholeFileRefusal: the six `import_*` refusal codes plus `import_too_large` true; `import_busy`, `import_invalid`, `room_code_taken`, `unavailable` false | refusal split |
| `room-import-state.test.ts` › sortIssues: by row, then code/name/floor/seats order, column null first within a row | AC2 order |
| `room-import-state.test.ts` › issueText: each `RoomImportErrorCode` → its copy; unknown code → `unknownIssue` | AC2 reasons |
| `room-import-state.test.ts` › roomImportErrorMessage overrides import_no_rows and import_busy, falls back to apiErrorMessage (e.g. `import_bad_header`, `room_code_taken`, `unavailable`) | AC5 |
| `room-import-state.test.ts` › dryRunStep: precheck refusal → pick without calling the API; ok → preview; whole-file 422 → pick, retryFile null; 503 → pick with retryFile | AC2/AC4 |
| `room-import-state.test.ts` › confirmStep success → done with the confirm report; confirm called once | AC3 |
| `room-import-state.test.ts` › confirmStep `import_invalid` → one dry run → preview with fresh errors and error code; confirm called once | AC4 |
| `room-import-state.test.ts` › confirmStep `room_code_taken` → one dry run → preview (now with `code_taken` row) and error code; confirm called once | AC4 |
| `room-import-state.test.ts` › confirmStep `import_busy` / `unavailable` → preview kept with the old report and error; whole-file code → pick | AC4 |
| `room-import-state.test.ts` › summaryNotice: "Imported 1 room with 1 seat." and plural | AC3 |
| `ImportRoomsDialog.test.tsx` › pick: template button, labelled file input `accept=".csv,text/csv"` with `aria-describedby` hint; refusal shows room text in `role="alert"`; Check again only with retryFile | pick |
| `ImportRoomsDialog.test.tsx` › preview with errors: every issue row rendered (Row, Column, Reason; "Whole row" for null column), submit disabled, blocked reason linked by aria-describedby | AC2 |
| `ImportRoomsDialog.test.tsx` › clean preview: "No errors.", wouldDo text, submit enabled and labelled "Import 3 rooms" | AC2 |
| `ImportRoomsDialog.test.tsx` › 200-row cap and Show all (201 issues → 200 rows + button; showAll → 201 rows) | large files |
| `ImportRoomsDialog.test.tsx` › file name and nothing from the file is rendered as HTML (`<b>x</b>.csv` escaped) | safety |
| `ImportRoomsDialog.test.tsx` › import_busy in preview shows room wording; submit stays enabled | AC5 |
| `ImportRoomsDialog.test.tsx` › importing: submit shows "Importing…" and Choose another is disabled | double submit |
| `ImportRoomsDialog.test.tsx` › done step shows rooms and seats created; submit is Close; no Cancel | AC3 |
| `RoomsView.test.tsx` › Import rooms button only when onImport is set | AC1 |
| `RoomsView.test.tsx` › notice renders in role=status | AC3 |

## Approach
1. `src/ui/copy/import.ts`: write `importCopy` (list above). Typed with `satisfies` against `RoomImportColumn` and
   `RoomImportErrorCode` so a new server code fails typecheck.
2. `src/ui/rooms/room-import-api.ts`: mirror `device-import-api.ts`. The body is the `File` itself (never a stream) so
   `apiFetch` can re-send once on 401/403. No `FileReader`; the server decodes.
3. `src/ui/rooms/room-import-state.ts`: mirror `import-state.ts`, errors only. Differences from devices:
   - `WHOLE_FILE` adds `import_too_many_seats`.
   - `confirmStep` re-runs the dry run on `import_invalid` **and** `room_code_taken` (both mean the data changed since
     the check; the fresh report then shows the row as `code_taken` and keeps Confirm disabled). Confirm is never
     retried (R7).
   - `roomImportErrorMessage(code) = importCopy.refusals[code] ?? apiErrorMessage(code)` gives room wording for the
     two device-worded shared codes without editing `src/ui/copy/api.ts`.
   - Gate: use `canImportRooms` from `@/lib/rooms/import` directly (no ui wrapper); its `Tier` from `@/lib/auth/tier`
     is the same union as `@/lib/tier`.
4. `src/ui/rooms/ImportRoomsDialog.tsx`: mirror `ImportDevicesDialog.tsx`: wide, scrollable `EntityFormDialog`;
   not dismissible while checking or importing; `busy` ref and `runId` ref against double submit and stale results;
   reset on `[open]`; heading focus on preview/done; `aria-busy` while checking; sticky `<th scope="col">` header,
   `<caption class="sr-only">`, error rows with the `block` icon plus text (not colour alone); `RENDER_CAP = 200`.
   Template download uses `saveBlob` from `../dashboard/save-blob` (bearer in memory, so no plain `<a href>`).
   Error slot uses `roomImportErrorMessage`.
5. `RoomsView.tsx` / `RoomsPage.tsx`: add the entry and notice; `onDone` → `setNotice(summaryNotice(report))` and
   `void reload()`; opening the dialog clears the notice. The dialog stays open on the done step with Close (as DEV-13).
6. Tests as listed; then run every check in `.claude/loop.config.md` → Checks.

Rules: R1 (ui imports only `@/lib/**` and `../` ui modules; nothing from `src/server`; `pnpm check:layers`); R4 (no
server or shared-copy changes; no valid-rows table); R5 (tests above); R7 (client never auto-retries confirm; the
server's auth wrapper is unchanged); D36 (all text in `src/ui/copy/import.ts`); D52 (clean UI kit components
`Button`, `EntityFormDialog`, `Icon`).

## Specialist input used
- consult-ux.md finding 1 / consult-frontend.md "Mirror it": adopted; copy the DEV-13 files with room types instead of
  generalizing (devices have warnings and a different summary).
- consult-ux.md finding 3 / consult-frontend.md Q4 (no per-room rows in the dry run): adopted as the default for
  blocking question 2: summary counts plus the error table.
- consult-ux.md finding 4 (override locally) vs consult-frontend.md (make `api.ts` neutral): adopted the local override,
  because it leaves the device UI text unchanged (orchestrator instruction). Only the two device-worded codes are
  overridden; `import_bad_header`, `import_invalid`, `import_too_many_seats` and `room_code_taken` shared texts are
  already neutral or room-worded, so UX's extra overrides for them are not adopted (fewer strings, same meaning).
- consult-ux.md "re-run on room_code_taken": adopted over consult-frontend.md "keep preview", so Confirm cannot be
  pressed again on a file that now has a taken code.
- consult-frontend.md "everything in `src/ui/rooms/room-import-state.ts`" (not a lib split): adopted, matches DEV-13.
- consult-frontend.md "use `canImportRooms`": adopted.
- consult-frontend.md "add `room_code_taken` to api.ts if missing": not needed; it exists (`src/ui/copy/api.ts:16`).
- consult-frontend.md "entry label in `src/ui/copy/rooms.ts`": rejected; the ticket puts the copy in `import.ts`.
- consult-ux.md a11y list: adopted (all of it already exists in the DEV-13 dialog).

## Assumptions
- Manager and User see no entry at all (hidden, not disabled): ROO-04 says "sees no import entry". Not a question.
- Confirm label includes the count ("Import 12 rooms"), as DEV-13 does (consult-ux Q3); not blocking.
- After success the dialog shows the done step with Close, the page shows a notice and the list reloads, as DEV-13
  (consult-frontend Q3); not blocking.
- Seat codes are not shown in the preview; they are issued from the room counter at confirm (ROO-02, D30).
- Hotspots: no other ticket is open (no `IN_PROGRESS`, `REVIEW` or `DONE` rows in `work/backlog.md`), so no rebase is
  expected on `RoomsPage.tsx` / `RoomsView.tsx`.
- `src/ui/copy/no-literals.test.ts` scans copy files; the new `import.ts` follows the existing copy-file shape.

## Blocking questions
1. **Dialog or separate page?** The ticket title says "page"; its scope says an "Import rooms" entry on the Rooms page,
   and the DEV-13 precedent is a dialog. **Default: a dialog opened from an "Import rooms" button beside "New room" on
   `/rooms`** (no new route, no nav entry). A `/rooms/import` route would add an `src/app/rooms/import/page.tsx`, an
   Admin redirect, and a page wrapper; the state and API files stay the same.
2. **Is a table of the valid rooms to be created needed in the preview?** The merged dry run returns only counts and
   errors (`RoomImportReport`), so such a table needs client-side CSV parsing or an API change (both outside this
   ticket, R4). **Default: summary ("Importing would create R rooms with S seats.") plus the error table only**; a
   valid-rows preview goes to a follow-up if Ming wants it.
3. **Shared device wording in `src/ui/copy/api.ts` (`import_no_rows` "no device rows", `import_busy` "device change"):
   make it neutral there, or override locally?** **Default: override locally** with `importCopy.refusals` through
   `roomImportErrorMessage`, so the device UI text does not change. This is the option the orchestrator asked for;
   listed only so Ming can choose the neutral shared wording instead (that would change two device messages and the
   device tests that pin them).

## Split proposal
None. The change is about 650 lines of product code plus tests, above the ~400-line guide, but it is a mechanical
mirror of DEV-13 and the pieces (API client, state, dialog, entry) are not useful on their own. If a split is
wanted: slice 1 = copy + `room-import-api.ts` + `room-import-state.ts` with tests; slice 2 = dialog + Rooms page entry.
