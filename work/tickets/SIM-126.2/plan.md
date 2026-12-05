Status: READY

# Plan — SIM-126.2: Import devices UI: template download, upload, preview with errors and warnings, confirm

## Scope summary
From `docs/spec-v1.md` DEV-13 (D128, Ming 2026-12-03), lines 493-532:
- "Only an Admin (including the D86 super-admin grant) imports; a Manager or User gets 422 `not_allowed` and sees no
  import entry on the Devices page."
- "A template is downloadable: CSV, UTF-8 with BOM and CRLF line endings ... a header row and one example row."
- "Input is a CSV file only: no `.xlsx` and no new dependency (D119, D120). At most 1,000 data rows and 1 MB per file;
  a larger file is refused as a whole (422) before any row is checked."
- "**Dry run** first: lists every row error and warning (row number, column, reason) and writes nothing."
- "**Confirm** applies every row in one transaction, or nothing if any row fails at write time (SYS-02) ... domain
  refusals are 409/422, never 401/403 (R7)."
- Lenient optional values / D129: invalid or duplicate optional values are stored as null **with a warning**; the row
  is still created (so warnings never block confirm).

Decisions: D36 ("all user-facing text lives in copy files"), D52 (management screens such as devices use the clean UI
kit, not the pixel style), D128/D129 as above. CLAUDE.md R1 (UI never imports server code).

Follow-ups this plan honours:
- `work/tickets/SIM-126/security-review.md` 🟢 1: "SIM-126.2 must render cell values only as React text, never as HTML."
- `work/tickets/SIM-126.1/review.md` Follow-ups: "SIM-126.2: disable the confirm button while the request runs; re-run
  the dry run on `import_invalid`; render `import_busy` copy."
- Both import POSTs accept only `text/csv` or `text/plain` (`src/app/api/devices/import/route.ts:17`,
  `dry-run/route.ts:17`), so the client always sends `Content-Type: text/csv` (a browser may give a `.csv` File the
  type `application/vnd.ms-excel` or an empty type).

### Server contract confirmed on `main` (read, not changed)
| Call | Success | Refusals the UI must handle |
|---|---|---|
| `GET /api/devices/import/template` (`template/route.ts`) | 200 `text/csv`, `Content-Disposition: attachment; filename="devices-import-template.csv"` | 422 `not_allowed` |
| `POST /api/devices/import/dry-run` (`dry-run/route.ts`) | 200 `ImportReport` (`src/lib/devices/import.ts:58-64`) | 422 `not_allowed`, `import_too_large`, `import_not_csv`, `import_bad_csv`, `import_bad_header`, `import_no_rows`, `import_too_many_rows`; 400 `invalid_request`; 503 `unavailable` |
| `POST /api/devices/import` (`route.ts`) | **201 with the full `ImportReport`** (`route.ts:24`; `ConfirmResult` at `src/server/devices/import.ts:114-120`) — the confirm re-reads the file, there is no preview token | as dry run, plus 422 `import_invalid` (row error at write time, nothing written, `import.ts:172`), 409 `import_busy` (lock timeout, `import.ts:200`), 409/422 unique-race codes from `Refusal` (e.g. `inventory_number_taken`), 503 `unavailable` (statement timeout, `import.ts:201`) |

The confirm report's `summary {create, assign, inventory}` is the authoritative result; its `warnings` may differ from
the dry run (e.g. member deactivated since the dry run → `owner_not_found`, per SIM-126.1 review). Every refusal code
already has English copy in `src/ui/copy/api.ts:99-106` (`satisfies Record<ApiErrorCode, string>`), read through
`apiErrorMessage`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only Admins see the import entry; Manager and User do not. | `DevicesView.test.tsx` › "Import devices button only when onImport is set"; `DevicesPage.tsx` passes `onImport={session && canCreate(session.tier) ? … : undefined}` (read the diff); `import-state.test.ts` › "canImport: admin only" (user, manager, admin, undefined). Users never reach the page (`devicesPageRedirect`). |
| 2 | Admin downloads the template and uploads a `.csv`; the dry run lists every error and warning with row, column and reason; errors visually distinct from warnings. | `device-import-api.test.ts` › "template: GET, blob and filename from Content-Disposition (fallback DEVICE_IMPORT_FILENAME)", › "dryRun: POST text/csv with the File as body"; `import-state.test.ts` › "sortIssues lists every issue: errors first, then warnings, each by row then template column order", › "issueText has copy for every error and warning code; null column reads Whole row"; `ImportDevicesDialog.test.tsx` › "preview table: one row per issue with Row, Column, Severity, Reason", › "error rows carry the Error label, block icon and danger class; warning rows the Warning label, info icon and warning class". Local run (`pnpm dev`, Admin): download, upload a file with errors. |
| 3 | Confirm disabled while any row error remains; with only warnings, the Admin can confirm. | `import-state.test.ts` › "canConfirm: false with errors, true with warnings only, false while checking/importing/done"; `ImportDevicesDialog.test.tsx` › "submit disabled with aria-describedby reason when errors remain", › "submit enabled and reads Import N devices with warnings only", › "submit disabled while importing (Importing… label)". `kit.test.tsx` › "submitDisabled disables only the submit button". |
| 4 | After confirm, a summary shows created / assigned / in org inventory and the list refreshes; a 409/422 from confirm shows its message and nothing is created. | `import-state.test.ts` › "confirmStep: 201 → done with the confirm report (not the dry-run one)", › "confirmStep: 409 import_busy keeps the preview with the busy message, confirm called once", › "confirmStep: 422 import_invalid re-runs the dry run and shows the new report with the message, confirm called once", › "confirmStep: 409 inventory_number_taken / 503 keep the preview with the message", › "confirmStep: whole-file refusal goes back to pick with the message"; `ImportDevicesDialog.test.tsx` › "done step shows the three counts". `DevicesPage.tsx` diff: `onDone` refreshes (or switches Placed → All via `filterAfterCreate`) and sets a status notice. "Nothing is created" is the server's guarantee (SIM-126.1 DB tests); the UI only must not retry confirm, covered by the "confirm called once" assertions. |
| 5 | Copy in `src/ui/copy/`; the page imports no server code. | `pnpm check:layers`; `pnpm typecheck` (copy maps typed `satisfies Record<ImportErrorCode, string>` / `Record<ImportWarningCode, string>` / `Record<ImportColumn, string>`); `rg -n "dangerouslySetInnerHTML" src/ui/devices` returns nothing; `ImportDevicesDialog.test.tsx` › "file name renders as text (a `<b>` in the name is escaped)". |
| — | Checks | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` all exit 0. |

## Ming verification after merge
None required for acceptance. Optional smoke on a deployed org (not blocking): import a small file with one assigned
row and check Devices and the member's My devices.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/devices/import-state.ts` (new) | Pure state: `ImportState` union, `canImport(tier)`, `canConfirm`, `precheckFile`, `sortIssues`, `issueText`, `isWholeFileRefusal`, `dryRunStep`, `confirmStep`, `summaryNotice` | Pure logic first (planner rule 6); tested without a DOM | No |
| `src/ui/devices/import-state.test.ts` (new) | Unit tests listed below | R5 | No |
| `src/ui/devices/device-import-api.ts` (new) | `createDeviceImportApi(fetcher)`: `template()`, `dryRun(file)`, `confirm(file)`; never throws, `{ok,value}|{ok:false,code}`, validates the report shape | API calls via the one bearer `apiFetch` | No |
| `src/ui/devices/device-import-api.test.ts` (new) | Fake-fetcher tests | R5 | No |
| `src/ui/devices/ImportDevicesDialog.tsx` (new) | Container (`ImportDevicesDialog`, hooks, refs) + exported pure `ImportDevicesBody` and `ImportIssuesTable` | The dialog | No |
| `src/ui/devices/ImportDevicesDialog.test.tsx` (new) | `renderToStaticMarkup` tests of `ImportDevicesBody` / `ImportIssuesTable` / dialog submit state | R5 | No |
| `src/ui/devices/DevicesView.tsx` | Optional `onImport?: () => void` prop; tonal "Import devices" button (icon `upload`) next to "New device" in the header row (l.47-56) | Admin entry | No |
| `src/ui/devices/DevicesView.test.tsx` | Button present only with `onImport` | AC 1 | No |
| `src/ui/devices/DevicesPage.tsx` | `importing` state; `onImport` gated by `canCreate`; mount `<ImportDevicesDialog>` beside the other dialogs (after l.443); `onDone` refresh + notice | Wiring | No |
| `src/ui/EntityFormDialog.tsx` | **Additive** optional props `wide?: boolean` (`max-w-3xl` instead of `max-w-md`), `submitDisabled?: boolean`, `submitDescribedBy?: string`; defaults keep today's markup byte-for-byte | Table needs width; confirm needs a real `disabled` + `aria-describedby` (AC 3) | No |
| `src/ui/kit.test.tsx` | Tests for the three new props and that defaults are unchanged | R5, shared component | No |
| `src/ui/copy/devices.ts` | New `devicesCopy.import` block (see Approach step 2); `importDevices` button label | D36 | No |

Not touched: `src/ui/dashboard/export-api.ts` and `save-blob.ts` are imported (ui → ui, allowed by R1), not edited.
`src/lib/icons.ts` is not edited (existing `block`, `info`, `upload`, `description` icons suffice). No server, lib or
copy/api change.

## Data model / migration
None.

## API contract
None (consumes the three endpoints merged in SIM-126 / SIM-126.1; contract table above).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `import-state.test.ts` › canImport: admin only (user, manager, admin, undefined session) | AC 1 tier gating |
| `import-state.test.ts` › precheckFile: `.csv` / `.CSV` ok; `.xlsx` → `import_not_csv`; size > `DEVICE_IMPORT_LIMITS.maxBytes` → `import_too_large`; exactly maxBytes ok; empty file passes to the server | Client precheck bounds |
| `import-state.test.ts` › canConfirm: false with errors, false when `okToImport` false, true with warnings only, false in pick/checking/importing/done | AC 3 |
| `import-state.test.ts` › sortIssues: errors before warnings; within each by row ascending then `DEVICE_IMPORT_COLUMNS` order, null column first; keeps every issue (count in = count out) | AC 2 "every" |
| `import-state.test.ts` › issueText: every `ImportErrorCode` and `ImportWarningCode` has non-empty copy; `invalid` differs by severity; unknown code falls back to the generic text | AC 2, forward compatibility |
| `import-state.test.ts` › dryRunStep: ok → preview, no error; whole-file refusal → pick with code; `unavailable` / network → pick with code and `retryFile` kept; precheck failure never calls the api | Dry-run mapping |
| `import-state.test.ts` › confirmStep: 201 → done with the confirm report (not the dry-run one) | AC 4 |
| `import-state.test.ts` › confirmStep: 422 `import_invalid` re-runs the dry run once and shows the new report with error `import_invalid`; confirm called exactly once | Follow-up (SIM-126.1 review) |
| `import-state.test.ts` › confirmStep: `import_invalid` then dry run refused → pick with that code | Edge |
| `import-state.test.ts` › confirmStep: 409 `import_busy` keeps the preview and report with error `import_busy`; confirm called exactly once (no auto-retry) | Follow-up |
| `import-state.test.ts` › confirmStep: 409 `inventory_number_taken`, 503 `unavailable`, 422 `not_allowed` keep the preview with the code | AC 4 |
| `import-state.test.ts` › confirmStep: whole-file refusal (`import_bad_header`, `import_too_large`, …) → pick with the code | File changed on disk |
| `import-state.test.ts` › summaryNotice: counts with singular/plural, zeros | Done text |
| `device-import-api.test.ts` › template: GET `/api/devices/import/template`, returns blob and filename from Content-Disposition; fallback `DEVICE_IMPORT_FILENAME` | AC 2 |
| `device-import-api.test.ts` › dryRun / confirm: POST to the right path with `content-type: text/csv` and the File itself as body, even when `file.type` is `application/vnd.ms-excel` or empty | Follow-up (Content-Type) |
| `device-import-api.test.ts` › confirm accepts 201; malformed report (missing `errors` array, non-number summary) → `internal` | Shape validation |
| `device-import-api.test.ts` › error body `{error:{code}}` → that code; `ApiAccessError("signed_out")` → `unauthenticated`; network throw → `unavailable` | Failure mapping |
| `ImportDevicesDialog.test.tsx` › pick step: template button, labelled file input with `accept=".csv,text/csv"` and `aria-describedby` hint naming 1,000 rows / 1 MB | AC 2 |
| `ImportDevicesDialog.test.tsx` › pick step with refusal code shows `apiErrorMessage(code)` in `role="alert"` | Refusals |
| `ImportDevicesDialog.test.tsx` › preview table: semantic `<table>` with `<th scope="col">` Row, Column, Severity, Reason; one `<tr>` per issue; counts line in `role="status"` | AC 2 |
| `ImportDevicesDialog.test.tsx` › error rows: "Error" label + `block` icon + danger class; warning rows: "Warning" label + `info` icon + warning class | AC 2 distinct, not colour alone |
| `ImportDevicesDialog.test.tsx` › more than 200 issues: first 200 rendered + "Show all (N)" button | Render cap |
| `ImportDevicesDialog.test.tsx` › submit disabled with aria-describedby reason when errors remain; enabled and reads "Import N devices" with warnings only; disabled with "Importing…" while importing | AC 3, follow-up |
| `ImportDevicesDialog.test.tsx` › preview with `import_busy` error shows its copy in the alert line and submit enabled | Follow-up |
| `ImportDevicesDialog.test.tsx` › done step shows created / assigned / in org inventory counts and the confirm-report warnings, if any | AC 4 |
| `ImportDevicesDialog.test.tsx` › file name renders as text: `<b>x</b>.csv` appears escaped (`&lt;b&gt;`) | Security follow-up |
| `DevicesView.test.tsx` › Import devices button only when onImport is set | AC 1 |
| `kit.test.tsx` › EntityFormDialog wide / submitDisabled / submitDescribedBy; defaults keep `max-w-md`, enabled submit, no aria-describedby on submit | Shared shell stays backward compatible |

## Approach
1. **API client** `src/ui/devices/device-import-api.ts`, modelled on `createExportApi` (`src/ui/dashboard/export-api.ts`) and
   `createDevicesApi.call` (`src/ui/devices/devices-api.ts:33-53`): same `fail` / `errorCode` / `ApiAccessError` mapping.
   - `template()`: `GET /api/devices/import/template` → `{ok, blob, filename}` with `filenameFromDisposition(...) ??
     DEVICE_IMPORT_FILENAME`.
   - `dryRun(file: Blob)` → `POST /api/devices/import/dry-run`, `confirm(file: Blob)` → `POST /api/devices/import`;
     both `{ method: "POST", headers: { "content-type": "text/csv" }, body: file }`. Never a ReadableStream (so
     `apiFetch`'s single 401/403 resend can re-send the File; `src/lib/api/fetch.ts:64`).
   - `isImportReport(body)`: `okToImport` boolean, `rows` number, `errors`/`warnings` arrays, `summary.create/assign/
     inventory` numbers; otherwise `internal`. `res.ok` covers both 200 and 201.
   - Types `ImportReport`, `ImportIssue`, codes and limits come from `@/lib/devices/import` (pure lib, R1 OK).
2. **Copy** `devicesCopy.import` in `src/ui/copy/devices.ts` (and `importDevices: "Import devices"` next to `newDevice`
   at l.185): title, subtitle, steps caption, template button + note (columns and "Up to 1,000 rows and 1 MB"), file
   label/hint, "Checking the file…", "Choose another file", "Check again", counts line `(errors, warnings, rows)`, would-
   do line `(create, assign, inventory)`, table headers, `severity: {error, warning}`, `wholeRow: "Whole row"`,
   `columns: Record<ImportColumn,string>` (the raw template header, e.g. `inventory_no`, so it matches the file),
   `errors: Record<ImportErrorCode,string>`, `warnings: Record<ImportWarningCode,string>` (e.g. warning `invalid` "Value
   is not valid; it will be stored empty", `duplicate` "Another device or row already has this value; it will be stored
   empty", `no_owner` "Only kept for an assigned device; it will be stored empty", `owner_not_found` "No active member
   with this email; the device goes to the org inventory"), `unknownIssue`, `blockedReason(n)`, `confirm(n)` "Import N
   device(s)", `importing: "Importing…"`, done texts and `doneNotice(create, assign, inventory)`, `showAll(n)`, `close`.
   Every map uses `satisfies Record<…>` so typecheck forces copy for a new code. Refusal messages reuse
   `apiErrorMessage` (no duplication).
3. **Pure state** `src/ui/devices/import-state.ts` (imports only `@/lib/**` and `../copy/*`, type-only api import):
   ```ts
   type ImportState =
     | { phase: "pick"; error: string | null; retryFile: File | null }
     | { phase: "checking"; file: File }
     | { phase: "preview"; file: File; report: ImportReport; error: string | null }
     | { phase: "importing"; file: File; report: ImportReport }
     | { phase: "done"; report: ImportReport };
   ```
   State holds codes, the view maps them to copy. `canImport(tier?)` = `tier !== undefined && canCreate(tier)` (the
   server's own predicate, `src/lib/devices/rules.ts:18`). `canConfirm(s)` = `s.phase === "preview" &&
   s.report.okToImport && s.report.errors.length === 0`. `precheckFile(file)` checks only `.csv` extension and
   `size <= DEVICE_IMPORT_LIMITS.maxBytes`; the server stays the authority. `isWholeFileRefusal(code)` = the five
   `ImportRefusalCode`s + `import_too_large`. `dryRunStep(api, file)` and `confirmStep(api, file, report)` are async,
   take a minimal `{dryRun, confirm}` interface and return the next `ImportState`; `confirmStep` calls `confirm` exactly
   once and on `import_invalid` calls `dryRun` once (writes nothing), never `confirm` again.
4. **Dialog** `ImportDevicesDialog({ open, api, onClose, onDone })`, built on `EntityFormDialog` with `wide`,
   `scrollable`, `dismissible={phase !== "checking" && phase !== "importing"}`:
   - Pick: steps caption; "Download template" tonal button (`api.template()` → `saveBlob`; a failure shows
     `apiErrorMessage` in the alert line); `<input type="file" accept=".csv,text/csv">` with a visible label and
     `aria-describedby` hint. Choosing a file starts the dry run at once (no separate Check button). The input is
     disabled while checking/importing and its value is reset after each pick so the same file can be picked again.
     A non-whole-file failure (e.g. `unavailable`) shows "Check again" with `retryFile`.
   - Checking: `aria-busy` region + status text "Checking the file…".
   - Preview: file name (React text), counts line in `role="status"` on a heading with `tabIndex={-1}` focused after
     the dry run, the would-do line, then `ImportIssuesTable` (sticky header in the scroll body; first 200 issues,
     "Show all (N)" button) and "Choose another file" (back to pick). No issues → a "No errors or warnings" line.
   - Submit button = confirm: `submitLabel = confirm(report.summary.create)`, `submitDisabled = !canConfirm`,
     `submitDescribedBy` → the `blockedReason` line when errors remain, `submitting` + `submittingLabel = "Importing…"`
     while importing. A `useRef` busy flag ignores a second submit before the re-render (double click). No automatic
     retry of confirm anywhere; on `import_busy` the Admin presses the (re-enabled) button again.
   - Done: summary counts (created, assigned, in org inventory), a note that assigned members were notified (NTF-01,
     D128), the confirm report's warnings (if any) in the same table; `showCancel={false}`, submit label "Close",
     submit closes.
   - Error line: `EntityFormDialog`'s `error` prop = `apiErrorMessage(state.error)` (role="alert").
   - A `runId` ref ignores a dry-run/confirm result that resolves after the dialog was closed or a new file picked.
   - Everything is rendered as JSX text children: no `dangerouslySetInnerHTML`, no cell values (the report carries
     only `row`, `column`, `code`).
5. **Shared shell** `src/ui/EntityFormDialog.tsx` (additive, defaults unchanged): `wide` swaps `max-w-md` for
   `max-w-3xl` in the l.87 class string; the submit `<Button>` (l.126) gets `disabled={submitting || submitDisabled}`
   and `aria-describedby={submitDescribedBy}`. No other usage changes.
6. **Entry** `DevicesView.tsx`: wrap the header buttons in a `flex gap-2` group; render `<Button variant="tonal"
   icon="upload" onClick={onImport}>{devicesCopy.importDevices}</Button>` only when `onImport` is set.
   `DevicesPage.tsx`: `const importApi = useMemo(() => createDeviceImportApi(apiFetch), [apiFetch])`; `const
   [importing, setImporting] = useState(false)`; `onImport={canImport(session?.tier) ? () => { setNotice(null);
   setImporting(true); } : undefined}`; mount the dialog. `onDone(report)`: `setNotice({tone: "status", text:
   devicesCopy.import.doneNotice(...)})`; `const next = filterAfterCreate(filter)`; switch filter or `void
   refreshDevices()` (imported devices are unplaced, same rule as DEV-01, `device-form.ts:96`). `onClose`:
   `setImporting(false)` (focus returns to the Import button via the shell).
7. Run all Checks.

Rules: R1 (only ui/lib/copy imports; `pnpm check:layers`), R3 (no env), R4 (only the files above), R5 (tests above),
D36 (all strings in `src/ui/copy/devices.ts`), D52 (clean kit components, tokens `text-danger`, `bg-danger-tint`,
`text-warning`, `bg-warning-tint` from `src/styles/tokens.css:36-41`; 44 px targets via kit `Button`). R7 is the
server's; the UI's part is not retrying confirm.

## Specialist input used
- frontend-developer 1 (dialog not page, `onImport` prop, refresh + notice): **adopted**.
- frontend-developer 2 (separate api client, never throws, `text/csv`, shape check): **adopted**; open question on the
  confirm body resolved: 201 with the full `ImportReport` (`route.ts:24`).
- frontend-developer 3 (pure state, keep the File, re-run on `import_invalid`, keep preview on `import_busy`):
  **adopted**, with one change: only whole-file refusals return to pick; other confirm refusals keep the preview (the
  UX consult's rule, so the Admin keeps context).
- frontend-developer 4 (disable confirm while running, ref guard, `dismissible={false}`): **adopted**.
- frontend-developer 5-7 (file input, client size/extension precheck, table, text-only rendering, copy maps):
  **adopted**; icons from the existing set (`block` / `info`) to avoid touching `src/lib/icons.ts`.
- frontend-developer 8 (tests): **adopted**, adapted to the repo's `renderToStaticMarkup` style (no DOM test library
  in `package.json`), so the async flow is tested through `dryRunStep` / `confirmStep` with a fake api.
- frontend-developer open question "in-dialog vs page summary": **both** — in-dialog done step plus a page status notice
  (A2).
- ux-architect 1 (one wide dialog, step caption, pick starts the dry run): **adopted**, except the template is fetched
  from the API, not built client-side (A1).
- ux-architect 2 (counts in `role="status"`, semantic table, severity label + icon + colour, render cap): **adopted**
  with a flat table, one row per issue, sorted errors first then warnings by row, capped at 200 issues. Row grouping
  and All/Errors/Warnings filters **rejected** for simplicity (errors-first sort already surfaces blockers).
- ux-architect 3 (button "Import N devices", disabled with `aria-describedby` reason, "Choose another file"):
  **adopted**; needs the additive `submitDisabled` / `submitDescribedBy` shell props (A3).
- ux-architect 4 (failure handling, `import_busy` retries with the same file, network error message, busy states):
  **adopted**.
- ux-architect 5-7 (done step with notify note, focus management, text-only rendering, no cell echo): **adopted**.
- ux-architect open questions: confirm re-sends the file (no token) — confirmed; template via API GET (A1); naming the
  assigned members — **not done**, the summary has counts only and the API is out of scope.

## Assumptions
- **A1 Template via API GET**, not a client-built Blob. The route exists for this UI, is Admin-gated, and sets the
  filename and `nosniff`; reusing `createExportApi`'s pattern and `saveBlob` keeps one download path (as DSH-02).
  A client Blob from `deviceImportTemplate()` would leave the route without a consumer. Cost: one small request.
- **A2 Summary in the dialog and on the page.** The done step shows the counts until the Admin closes it; on success the
  page immediately refreshes the list (or switches Placed → All) and sets a status notice with the same counts, so the
  result is still visible after closing.
- **A3 Shared dialog change is additive.** `EntityFormDialog` gets three optional props (`wide`, `submitDisabled`,
  `submitDescribedBy`); with them unset the rendered markup is unchanged, which `kit.test.tsx` asserts. No other
  dialog is edited. Rejected: a separate wide dialog shell (duplicates focus/Esc/scrim logic).
- **A4** Only the five `ImportRefusalCode`s and `import_too_large` send the dialog back to pick; every other confirm
  refusal (`import_busy`, unique-race 409s, `unavailable`, `not_allowed`, auth codes) keeps the preview with its
  message, and confirm can be pressed again by hand.
- **A5** The client precheck (`.csv` extension, ≤ 1 MB) only saves a round trip; MIME type of the File is ignored
  (unreliable across OSes) and the body is always sent as `text/csv`.
- **A6** Column labels show the template header names (`inventory_no`, `owner_email`, …) so the Admin can find the
  column in the spreadsheet; row numbers are the spreadsheet rows as the server defines them (header = 1).
- **A7** Size: about 450 changed product lines plus tests. It stays one slice because no part is usable alone; if the
  implementer exceeds ~600 product lines, record it in impl-log.
- **Hotspots:** no other ticket on the board is `IN_PROGRESS`, `REVIEW` or `DONE` (`work/backlog.md`), so no rebase is
  expected. `DevicesPage.tsx`, `DevicesView.tsx`, `copy/devices.ts` and `EntityFormDialog.tsx` are frequently edited
  files; rebase on current `main` before implementing.

## Blocking questions
None.

## Split proposal
None (see A7).
