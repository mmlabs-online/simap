# SIM-128.1 consult — frontend-developer

Consult report for SIM-128.1 (read-only; I ran no checks).

## Findings

**Page and list**
- `src/app/(app)/devices/page.tsx:1-5` only renders `DevicesPage` from `@/ui`.
- `src/ui/devices/DevicesPage.tsx:53-62` redirects Users away via `devicesPageRedirect`.
- `DevicesPageContent` (`DevicesPage.tsx:65-471`) is the container. It owns filter state (`useState<PlacementFilter>("all")`, line 71), `useDevices(api, filter)` (line 81), a page `notice` (line 87), and every dialog.
- `DevicesView.tsx:32-138` is the pure view. It takes `devices`, `filter`, `notice`, `onNew` and `onImport`. The `notice` area (lines 68-79) is a single line (`role=status` or `alert`). It is too small for a skipped list.
- `DeviceTable.tsx:20-102` renders a table at `lg` and up and a stacked list below it, from the same `devices` array. A checkbox is needed in both layouts (table `<th>`/`<td>` near lines 37-47 and 53, `<li>` card near line 84).

**Admin tier client-side**
- `DevicesPage.tsx:74-75`: `isAdmin = atLeastTier(session.tier, "admin")` from `useSession()`.
- This is how `onNew` is gated (line 242). `canImport(session?.tier)` (`import-state.ts:30`, wraps `canCreate`) is how `onImport` is gated (lines 243-250).
- The server gate is `canBulk` in `src/lib/devices/rules.ts` (SIM-128 plan). It is a pure lib function, so `src/ui` can import it. Use it, or `isAdmin`, for the UI gate. The D86 super-admin grant arrives as `tier === "admin"`.
- Managers get 422 `not_allowed` from the bulk routes. The UI only has to hide the controls.

**Pagination and select-all**
- There is no pagination. `api.list(filter)` calls `/api/devices?placement=<filter>` and returns `{items, truncated}` (`devices-api.ts:237-247`).
- The server caps at `DEVICE_LIMITS.list = 1000` (`src/lib/devices/types.ts:1-2`, `truncated` set at `src/server/devices/devices.ts:219`). `DevicesView.tsx:127-131` already shows "Showing the first 1000 devices".
- "Select all of the current filter" is therefore the same as "select all loaded rows". It is at most 1000, which equals `BULK_MAX_IDS` (`src/lib/devices/bulk.ts:2`), so it never trips `bulk_too_many`.
- The one gap is when `truncated` is true. "Select all" then covers only the first 1000 rows. Say so in the copy, e.g. "Selected all 1000 shown".
- `useDevices` (`useDevices.ts:9-41`) drops stale answers by request id. A filter change calls `reload`, which clears rows via `INITIAL_DEVICES`. `refresh` keeps rows until the answer.

**Existing single-assign dialog and validation (reuse)**
- `AssignDeviceDialog.tsx:30-88` exports `AssignDeviceFields`. It is a props-only component with `mode`, `device`, `picker`, `form`, `min`, `onNote`, `onNoExpiry` and `onDate`.
  - It reads `device` only for the edit-mode holder line (lines 53-62).
  - For the bulk dialog, either call it with `mode="assign"` and a dummy device, or make `device` optional. Making it optional is cleaner.
- The member picker is `MemberPickerFields` + `useMemberPicker(seatsApi.activeMembers, reloadToken)` + `selectedMember` + `canLoadMore` (`AssignDeviceDialog.tsx:129-189`).
- The shell is `EntityFormDialog` (`title`, `subtitle`, `submitLabel`, `submitting`, `error`, `onSubmit`). `TakeBackDeviceDialog.tsx:63-76` and `DeleteDeviceDialog.tsx:58-70` use it for confirmations. Their `<Body>` components take a single device, so the bulk versions need new bodies that show the count.
- Validation is in `assign-device.ts`:
  - `emptyAssignForm`, `todayNow` (UTC+7, read once per dialog open) and `expiryMin("assign", null, today)`.
  - `toAssignBody(form, memberId, today)` (lines 56-70) wraps `validateAssign` and returns `{kind:"ok", body: AssignValue}` or an invalid message. It is reusable as is. `AssignValue` is `{memberId, note, expiresOn}`, which matches the bulk body minus `ids`.
  - The bulk validator (`src/lib/validate/device-bulk.ts`) delegates to `validateAssign`, so the UI and server rules match.

**Bulk API (built in SIM-128)**
- Files: `src/app/api/devices/bulk/{assign,take-back,delete,export}/route.ts`, with `src/lib/devices/bulk.ts` for the types.
- Request bodies:
  - assign: `{ids, memberId, note?, expiresOn?}`
  - take-back: `{ids}`
  - delete: `{ids}`
  - export: `{ids}`
- The response `BulkReport` is `{action: "assign"|"take_back"|"delete", requested, done: {id}[], skipped: {id, code}[]}` (`bulk.ts:6-16`).
  - The report has no name or inventory number per skipped item. The plan rejected adding `inventoryNumber`. The UI must join `skipped[].id` to the loaded `items` to show name and inventory number, which the ticket requires.
  - Do this join in a pure function in `src/ui/devices`. If an id is not in `items`, fall back to the bare id.
  - Snapshot the selected devices (id to name and inventory number) when the action starts, because the list reloads after the action.
- Skip codes:
  - `not_found`, `device_owned`, `device_unowned`, `device_placed`, `handoff_pending`, `placement_changed`, `member_not_assignable`, `busy`, plus any other single-device refusal code.
  - The plan (line 225) says UI copy for these is owed here.
  - Fall back to a generic "Could not be changed" for unknown codes, as `issueText` does (`import-state.ts:75-79`).
- Request-level 422 codes need no new copy: `not_allowed`, `invalid_request`, `member_not_assignable`, `bulk_empty` and `bulk_too_many` all exist in `apiErrorMessage` (SIM-128 added the last two).
- Partial writes: a 500 mid-run can leave some devices changed. Refresh the list on any outcome that may have written, and tell the user a retry is safe, because done devices come back as skips.

**CSV download today**
- `src/ui/dashboard/export-api.ts:26-52` has `createExportApi(fetcher).download(kind)`. It calls GET `/api/export/${kind}` through `apiFetch`, reads `res.blob()`, parses the filename with `filenameFromDisposition` (exported, lines 11-14), and reads the `x-export-truncated` header.
- It returns `{ok, blob, filename, truncated} | {ok:false, code}`.
- `src/ui/dashboard/save-blob.ts:2-12` is `saveBlob(blob, filename)`. It uses an anchor click and `URL.revokeObjectURL`.
- The bulk export is a POST with a JSON body, so `download(kind)` does not fit. Add a `bulkExport(ids)` call that does the same blob handling.
  - Put it in `devices-api.ts` (it has the `call` helper, but that helper is JSON-oriented), or a small new function reusing `filenameFromDisposition`.
  - The response also carries `X-Export-Skipped: <n>`, meaning requested ids not found in the org. Surface it in the notice when above 0.
  - Importing `src/ui/dashboard/*` from `src/ui/devices` is fine under R1 (ui to ui).

**Selection state (R1 layering)**
- A pure reducer fits the existing pattern.
  - `devices-state.ts`/`devices-state.test.ts` and `device-types-state.ts` already hold pure state in `src/ui/<feature>/`.
  - Add `src/ui/devices/device-selection.ts` plus a test. It can live in `src/lib/devices/` too, but there is no need.
  - The reducer is pure, with a `Set<string>` or sorted `string[]`.
  - Events: `toggle(id)`, `selectAll(ids)`, `clear`, `filterChanged`, and `listLoaded(items)`.
  - On `listLoaded`, prune ids that are no longer in the list (a device placed or deleted elsewhere).
  - Derive the all/none/indeterminate state for the header checkbox as a pure selector.
- Filter-change clearing:
  - `onFilter={setFilter}` is passed straight to the view (`DevicesPage.tsx:239`).
  - Other code also sets the filter: `setFilter("overdue")` from the banner (line 261), and `filterAfterCreate`/`setFilter(next)` after create and import (lines 441-445, 464-466).
  - A `useEffect` keyed on `filter` would clear the selection for all of these, but that is a render behind. Safer to dispatch `clear` in a wrapped `setFilter`, or key the selection on filter inside the reducer.
- Do not clear selection on `refresh`, only prune it. Only clear it after a bulk action completes, as the ticket says.

**Result summary and refresh**
- The existing `notice` is one line. For done and skipped, add a dedicated results panel:
  - A new component, e.g. `BulkResult.tsx`, as a `Card` above the filter chips.
  - It shows "N done", then a list of skipped devices (name, inventory number, reason).
  - It is dismissible, with `role=status` or an `aria-live` region.
  - It moves focus to the heading afterwards, via `headingRef.current?.focus()` (the pattern at `DevicesPage.tsx:362`, 376 and so on).
  - Putting the summary where the table rows were, rather than in a toast, keeps it visible.
- Skipped-result formatting (name, inventory number, reason code mapped to copy) goes in a pure function with a test. The ticket's test plan asks for this.
- Reload: `refreshAll()` (lines 123-134) refreshes devices, overdue and the handoff lists and badge. `refreshDevices()` (line 137) refreshes only devices and overdue.
  - Bulk take-back cancels pending transfers, and bulk assign affects handoff counts and the overdue banner. `refreshAll()` is the safer choice for take-back.
  - Clear the selection after the refresh resolves.
  - Do not leave the Assign dialog open while refreshing. Close it, then refresh.

**Layout and state wiring**
- `DevicesPage.tsx` is already 471 lines and at the point of needing extraction. Put bulk logic in `useBulkSelection.ts` and `useBulkActions.ts` hooks, with `BulkActionBar.tsx`, `BulkAssignDialog.tsx`, `BulkConfirmDialog.tsx` and `BulkResult.tsx` components, rather than growing the page further.
- `bulk-api.ts` (or methods on `createDevicesApi`) provides `bulkAssign`, `bulkTakeBack`, `bulkDelete` and `bulkExport`. These return `DevicesResult<BulkReport>`, following the same `call` + `errorCode` shape.
- Selection is passed down as props: `selectedIds`, `onToggle`, `onToggleAll`. `DevicesView` and `DeviceTable` stay pure.
- The action bar needs room so it does not cover the last rows:
  - Use a `sticky bottom-*` bar plus bottom padding on the table container, or place the bar above the table.
  - The ticket flags this risk. A bar above the table, below the chips, avoids it entirely.

**Copy (D36)**
- `src/ui/copy/devices.ts` is a single exported object `devicesCopy` (line 5) with sub-objects: `delete` (line 181), `takeBack` (95), `assign` (284), `import` (188), `columns` (15), `filters` (8), `summary` (351) and `truncated` (353).
- Add a `devicesCopy.bulk` sub-object:
  - Bar: selected count (pluralised), Select all, Clear selection, and the four action labels.
  - Row checkbox aria-label with the device name, and the header checkbox label.
  - Dialog titles, a count-based confirmation body for Take back and Delete, and the submit labels.
  - Result lines (done count, skipped heading, the skip reason map keyed by code, a generic fallback, and the `X-Export-Skipped` line).
  - A note that Delete is permanent.
- Reuse `devicesCopy.assign.*` for the member, note, expiry and error strings.
- Extend `devicesCopy.columns` with a `select` header label (sr-only).

## Recommendations
- AC1 (Admin only): gate the checkbox column, bar, and handlers on `isAdmin` or `canBulk(session.tier)`. Pass no selection props for a Manager, so `DeviceTable` renders unchanged. Add a `DeviceTable`/`DevicesView` test that a Manager gets no checkboxes.
- AC2 (select-all and filter clear):
  - Write the pure reducer `device-selection.ts` with a test, as above.
  - Select all means every id in `items`. Disable it while status is not `ready`.
  - Clear on any filter change.
  - Show the bar only when the count is above 0.
- AC3 (assign validation):
  - Make `AssignDeviceFields`' `device` prop optional (or add a bulk variant).
  - Add a `BulkAssignDialog` that uses `toAssignBody` + `useMemberPicker(seatsApi.activeMembers)` + `todayNow` + `expiryMin("assign", null, today)`, then calls `bulkAssign({ids, ...body})`.
  - Settle request-level errors in the dialog, with `reloadMembers` on `member_not_assignable`.
  - Take back and Delete use `EntityFormDialog` with count confirmation text.
- AC4 (summary, reload, clear): follow the Result summary section. Do the id-to-device join at submit time from the snapshotted selection. Treat a 200 report as a successful call even when everything was skipped. Distinguish request-level failure (an error in the dialog) from item-level skips.
- AC5 (export): add `bulkExport(ids)`, then `saveBlob(blob, filename)`. Export does not mutate, so it does not need a confirm dialog and need not clear the selection or refresh. Show an error notice on failure.
- Test plan: add unit tests for the reducer and for skip formatting (including unknown-code and unknown-id fallbacks). Add `DevicesView`/`DeviceTable` tests for Admin versus Manager. Mock-based dialog tests can follow `AssignDeviceDialog.test.tsx`.
- Per R4, do not touch the API. If a bulk report per-item name is wanted later, it is a SIM-128 follow-up. Consider flagging it, since the UI join is doable but loses names for devices that vanished.

## Risks
- **Stale snapshot join:** after `refreshAll()` the loaded items change, so the id-to-name join must use the pre-action snapshot.
- **Double submit:** the single-action handlers guard with `acting.current` (`DevicesPage.tsx:86,146,208`). Bulk actions must do the same, since a retried 401/403 re-sends a write (R7 note in CLAUDE.md). Disable the bar and the dialog submit while running. The actions are slow, up to a 25 s budget, so show a busy state and keep the dialog open until the response.
- **Page size and truncation:** with `truncated` true, "select all" covers only the 1000 shown. The user may believe it covers all.
- **Partial writes on 5xx** after a mid-run failure: refresh the list regardless, and tell the user a retry is safe.
- **Selection drift:** devices changed elsewhere between select and action come back as skips. This is expected; prune on reload.
- **Accessibility:**
  - Each row checkbox needs a unique accessible name (device name and inventory number). The header checkbox needs `indeterminate`.
  - Keep touch targets at `min-h-control` size, as the dialogs do.
  - The results region should be announced once, not re-announced on every reload.
- **Mobile layout:** the stacked-card view needs its own checkbox placement, and the sticky bar must not overflow the viewport.
- **File size:** `DevicesPage.tsx` is large. Adding bulk state inline raises the review risk, hence the hook extraction.

## Open questions
1. Should "select all" be disabled or labelled when `truncated` is true (only 1000 of more)? Suggest keeping it enabled with copy "Selected the first 1000 shown".
2. Result panel versus a modal for the summary: the ticket says "the page shows", so I assumed an inline dismissible panel. Please confirm.
3. Should Export selected also clear the selection and show a result line? I assumed no, because it changes nothing.
4. Reason copy for `busy` and `placement_changed`: is "Try again in a moment" acceptable?
5. Is changing `AssignDeviceFields`' `device` prop (optional) acceptable for reuse, or should the bulk dialog use a separate small field component? That is a plan-level decision.

Key files:
- `src/ui/devices/DevicesPage.tsx`
- `src/ui/devices/DevicesView.tsx`
- `src/ui/devices/DeviceTable.tsx`
- `src/ui/devices/devices-api.ts`
- `src/ui/devices/devices-state.ts`
- `src/ui/devices/useDevices.ts`
- `src/ui/devices/AssignDeviceDialog.tsx`
- `src/ui/devices/assign-device.ts`
- `src/ui/devices/TakeBackDeviceDialog.tsx`
- `src/ui/devices/DeleteDeviceDialog.tsx`
- `src/ui/dashboard/export-api.ts`
- `src/ui/dashboard/save-blob.ts`
- `src/ui/copy/devices.ts`
- `src/lib/devices/bulk.ts`
- `src/app/api/devices/bulk/`
