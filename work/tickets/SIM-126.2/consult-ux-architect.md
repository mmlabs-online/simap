# Consult: ux-architect (2026-12-03)

**Findings**
- The API contract (src/lib/devices/import.ts) fixes the UI inputs. A report holds `okToImport`, `rows`, `errors[]` and `warnings[]` as `{row, column|null, code}`, and `summary {create, assign, inventory}`. Issues carry codes only, so the UI must map each code to English copy (D36) and the server sends no text. Whole-file refusals are `import_not_csv`, `import_bad_csv`, `import_bad_header`, `import_no_rows`, `import_too_many_rows`, plus `import_too_large` and `import_busy` (src/ui/copy/api.ts, src/lib/api/error.ts). Check that each of these has copy there.
- Pattern to reuse: `EntityFormDialog` (src/ui/EntityFormDialog.tsx) is a native `<dialog>` with focus trap, Esc, focus return, a `role="alert"` error line, `scrollable` and `dismissible={false}` while a request runs. Its `max-w-md` is too narrow for a table, and its footer is one Cancel plus one submit button. Either add a `size`/`wide` prop (a small, backward-compatible change) or build the table in a wide dialog. `ReportDialog` (src/ui/report/ReportDialog.tsx) is the closest example of a file picker with `role="status"` and `aria-describedby`. Also copy the `*Dialog.test.tsx` style. The tier-gating pattern is already in the other Devices dialogs, so check how `DeviceTable` and the devices page gate Admin actions.

**Recommendations**
1. Layout: one wide dialog opened from an Admin-only "Import devices" button. It is a single-view state machine, not a wizard: `idle` → `checking` → `preview` | `refused` → `importing` → `done`. Keep a visible 1-2-3 step caption (Template → File → Review → Done). Step 1 is a "Download template" link (client Blob built from `deviceImportTemplate()`, which is pure lib code) with a note on columns and limits (1,000 rows, 1 MB). Step 2 is `<input type="file" accept=".csv,text/csv">` with a labelled button. Picking a file starts the dry run at once, so there is no separate "check" button.
2. Preview: show a counts bar first, "N errors, M warnings, R rows", using `role="status"` so screen readers hear it. Below it show the summary "Would create X; assign Y; org inventory Z". Errors come first in the list, then warnings. Group by row, with one line per row listing its issues as `Column: reason` (a null column reads "Whole row"). Use tabs or a filter (All / Errors / Warnings) only if that stays simple. Error rows get danger styling, an icon and the word "Error". Warning rows get a warning style, an icon and the word "Warning". Never rely on colour alone. Make the list a semantic `<table>` with `<th scope>`, in a scroll region with a sticky header, and cap the visible rows. Render the first 100 row groups with a "Show all" button instead of virtualising. 1,000 rows with many issues is still cheap as plain DOM, but this keeps the first paint small. Show the row number as the spreadsheet row (header = 1), as the server defines it.
3. Confirm: the primary button reads "Import N devices" and is disabled while `errors.length > 0` or `!okToImport`. Give it `aria-describedby` pointing to a line that says why ("Fix the 12 errors and upload again"). Offer "Choose another file" next to it. With warnings only, confirm stays enabled and the copy says the affected values will be stored empty. Confirm re-sends the file (the dry run writes nothing), so keep the `File` object in state.
4. Failures:
   - A refusal at the dry run replaces the preview with one `role="alert"` message plus "Choose another file" and the template link. `import_bad_header` should name the expected columns. `import_too_large` and `import_too_many_rows` should state the limits.
   - `import_busy` offers "Try again" with the same file, not a new pick.
   - A 409/422 at confirm keeps the preview open and shows the server message in the alert line. Nothing was created, and the buttons re-enable.
   - A network error gets a generic retry message.
   - The `checking` and `importing` states disable close (`dismissible={false}`) and show a busy label. Use `aria-busy` and a status text, not a spinner alone.
5. Done: show the summary (created, assigned, in org inventory) and a note that assigned members were notified. Offer "Close" and refresh the device list on close (or immediately).
6. Accessibility:
   - Put initial focus on the heading or the first control.
   - After the dry run, move focus to the counts heading and make it `tabIndex=-1`.
   - Give the file input a visible label and put its status text in `aria-describedby`.
   - Keep 44 px targets (`min-h-control`), and test contrast for the warning colour in light and dark themes.
7. Security: render every cell, including echoed row values, as React text only. Never use `dangerouslySetInnerHTML`. Show the file name as text. The report carries codes, so injection risk is low, but it should stay that way. Do not echo cell contents, to avoid showing CSV-injection payloads such as `=cmd`.
8. Tests: errors block confirm and warnings do not. The entry is hidden for Manager and User. Each refusal code has copy. The row grouping and counts are right. The confirm error path leaves the preview in place.

**Risks**
- `EntityFormDialog`'s `max-w-md` and its single submit slot may force a shell change, which is touching a shared component (R4). Keep the change additive.
- Confirm re-uploads the file. If the file changed on disk between the two calls, the server re-validates anyway, but the user may see a different outcome than the preview. Show the confirm result as authoritative.
- An `apiFetch` re-send on 401/403 could repeat a write (R7). That is server-side, but the UI should still not auto-retry confirm.

**Open questions**
- Does the confirm call take the file again, or a preview token? Check SIM-126.1's route and the `confirm` parameter.
- Is the template download client-built or an API GET? The server filename constant exists, so the UI can use either.
- Should "assigned" counts name the members? The summary only has counts.
