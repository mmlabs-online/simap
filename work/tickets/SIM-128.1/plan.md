Status: READY

# Plan — SIM-128.1: Devices page: select many devices and run bulk actions

## Scope summary
`docs/spec-v1.md` §DEV-14 (lines 534-553), D130:

> - [ ] Only an Admin (including the D86 super-admin grant) selects devices on the Devices page and runs a bulk action;
>   a Manager or User gets 422 `not_allowed` and sees no selection checkboxes or bulk action bar.
> - [ ] The Admin selects devices by row checkbox or "select all" of the current filtered list; at most 1,000 devices
>   per action (as DEV-13).
> - [ ] Bulk actions, each with the same rules as its single-device action: **Assign** the selected org-inventory
>   devices to one active member with one optional note and expiry date (DEV-07); **Take back** the selected owned
>   devices to the org inventory (DEV-09 Admin return); **Delete** the selected devices (DEV-01, D31); **Export selected**
>   as CSV with the DSH-02 device export columns and format (D27).
> - [ ] Skip invalid devices (Ming: "bỏ qua device lỗi"): a selected device the action cannot apply to ... is skipped
>   with a reason; the action applies to every other device. The response lists done and skipped devices (id, reason).

`work/decisions.md` D130 (2026-12-03): "select many devices, then Assign to one member, Take back, Delete or Export
selected; invalid devices are skipped with a reason, the rest apply". D36: UI copy in `src/ui/copy/<feature>.ts`.
Ticket notes from Ming (2026-12-03): "Admin only; skip invalid devices; P2."

This ticket is the UI only. The API is done and merged (SIM-128): `POST /api/devices/bulk/{assign,take-back,delete,export}`,
types in `src/lib/devices/bulk.ts:6-16`, export route `src/app/api/devices/bulk/export/route.ts:24-31`
(`X-Export-Skipped` header). SIM-128 plan lines 223-225 hand two items to this ticket: UI copy for the item-level skip
codes, and telling the user a retry is safe after a partial write.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only an Admin sees the selection checkboxes and the bulk action bar; Managers and Users see the list unchanged. | `DeviceTable.test.tsx` › "no selection prop: markup has no checkbox and matches the pre-SIM-128.1 columns"; `DevicesView.test.tsx` › "no selection: no bulk bar, no select-all"; code read: `DevicesPage.tsx` passes `selection` only when `canBulk(session.tier)`. Local run: sign in as a Manager → no checkboxes, no bar. (Users are already redirected to My Portal, `DevicesPage.tsx:53-62`.) |
| 2 | "Select all" selects every device of the current filter; changing the filter clears the selection; the bar shows the selected count and is hidden when nothing is selected. | `device-selection.test.ts` › "toggleAll selects every listed id", "toggleAll when all selected clears", "a different filter yields an empty selection", "ids not in the list are pruned"; `DevicesView.test.tsx` › "bar shows '2 selected' and the four actions", "bar absent with 0 selected", "truncated list labels select-all 'Select all 1000 shown'". Local run: select all on "All", switch to "Unplaced" → bar gone, no box checked. |
| 3 | Assign asks for a member, optional note and optional expiry date with the same validation as the single assign dialog; Take back and Delete ask for confirmation with the count. | Code read: `BulkAssignDialog` validates only through `toAssignBody` (`assign-device.ts:56-70`) and renders `AssignDeviceFields`; `BulkDialogs.test.tsx` › "assign dialog title and submit carry the count", "take-back confirm body states the count", "delete confirm body states the count and that it cannot be undone". Local run: submit Assign with no member → "pick a member" error; past date → expiry error (same strings as the single dialog). |
| 4 | After an action the page shows how many devices were done and lists each skipped device (name, inventory number, reason), then reloads the list and clears the selection. | `bulk-result.test.ts` › "summary joins skipped ids to the pre-action snapshot", "unknown id falls back to the id", "unknown code falls back to the generic reason", "all skipped → alert tone"; `BulkResult.test.tsx` › "renders done line and a skipped row per device", "caps rows at 200 with Show all". Local run (seed data): select a mix of inventory and owned devices → Assign → result panel shows done count and owned ones as skipped "Has an owner…"; list reloads; selection empty. |
| 5 | Export selected downloads the CSV of the selected devices. | `bulk-api.test.ts` › "export posts {ids} and returns blob, filename and skipped count"; local run: select 3 → Export selected → a `simap-devices-*.csv` with those 3 rows downloads; selection kept. |

## Ming verification after merge
None (all criteria are checkable in a local run with `pnpm seed:dev`). Optional: a quick look at the 390 px layout
of the select-all row and the bar on a real phone.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/devices/device-selection.ts` (new) | Pure selection state: `type SelectionState = { filter: PlacementFilter; ids: ReadonlySet<string> }`, `EMPTY_SELECTION(filter)`, `visibleSelection(state, filter, items): ReadonlySet<string>` (empty when `state.filter !== filter`, else pruned to listed ids), `toggleOne(state, filter, visible, id)`, `toggleAll(state, filter, visible, items)` (none/some → all listed; all → none), `headerState(visible, items): "none" \| "some" \| "all"`. | AC2; pure logic first (rule 6), ticket test plan "selection reducer". | No |
| `src/ui/devices/device-selection.test.ts` (new) | Unit tests below. | R5. | No |
| `src/ui/devices/bulk-result.ts` (new) | Pure: `snapshotOf(items, ids)` → `Map<id, {name, inventoryNumber}>`; `bulkSummary(report, snapshot)` → `{ action, requested, done, skipped: {id, name, inventoryNumber, reason}[], tone }`; `skipReason(code)` (copy map + fallback); `settleBulk(result)` → `{kind:"report", report}` \| `{kind:"error", message, written: boolean, reloadMembers: boolean}`; `exportNotice(count, skipped)`. | AC4; ticket test plan "skipped-result formatting". | No |
| `src/ui/devices/bulk-result.test.ts` (new) | Unit tests below. | R5. | No |
| `src/ui/devices/bulk-api.ts` (new) | `createBulkApi(fetcher)` with `assign({ids, ...AssignValue})`, `takeBack(ids)`, `remove(ids)`, `exportCsv(ids)`; JSON POST; `isBulkReport` shape guard; export returns `{ok, blob, filename, skipped}`; reuses `filenameFromDisposition` (`src/ui/dashboard/export-api.ts:11-14`); same never-throw / `ApiAccessError` mapping as `device-import-api.ts:42-51`. Separate file (not `devices-api.ts`) because that `call` helper is JSON-only and the file is already large. | AC3-5. | No |
| `src/ui/devices/bulk-api.test.ts` (new) | Unit tests with a fake fetcher. | R5. | No |
| `src/ui/devices/BulkActionBar.tsx` (new) | Pure: `<p role="status">{n} selected</p>`, buttons Assign, Take back, Delete, Export selected, text button "Clear selection"; `flex-wrap`; all disabled while `busy`. Rendered only when n > 0. | AC2, AC5 entry points. | No |
| `src/ui/devices/BulkDialogs.tsx` (new) | `BulkAssignDialog` (copy of the `AssignInner` pattern `AssignDeviceDialog.tsx:112-202`: `useMemberPicker(seatsApi.activeMembers, reloadToken)`, `todayNow`, `emptyAssignForm`, `expiryMin("assign", null, today)`, `toAssignBody`, `AssignDeviceFields mode="assign"`); `BulkConfirmDialog` (`kind: "take_back" \| "delete"`, count body + skip hint) on `EntityFormDialog`; both `dismissible={!submitting}`, stay open until the response; `BulkConfirmBody` exported for static tests. | AC3. | No |
| `src/ui/devices/BulkDialogs.test.tsx` (new) | Static-markup tests (as `DeleteDeviceDialog.test.tsx`). | R5. | No |
| `src/ui/devices/BulkResult.tsx` (new) | Pure: heading (`h2`, `tabIndex=-1`, ref) with done line, retry-safe line when present, skipped table (Device, Inventory number, Reason, `sr-only` caption), render cap 200 + "Show all" (as `ImportDevicesDialog.tsx:24-92`), Dismiss button. `role="status"`, or `role="alert"` when tone is alert. | AC4. | No |
| `src/ui/devices/BulkResult.test.tsx` (new) | Static-markup tests. | R5. | No |
| `src/ui/devices/useBulkDevices.ts` (new) | Hook owning selection state, `busy` ref + state, open dialog (`"assign" \| "take_back" \| "delete" \| null`), snapshot, result; handlers `onToggle`, `onToggleAll`, `onClear`, `onExport`, dialog `onDone(report)` / `onWritten()`; args `{ enabled, filter, items, status, api, refreshAll, setNotice, headingRef, resultRef }`. Returns `selection` props (or `undefined` when `!enabled`) and `dialogs` JSX. | Keeps `DevicesPage.tsx` (471 lines) from growing (both consults). | No |
| `src/ui/devices/DeviceTable.tsx` | Optional `selection?: { ids: ReadonlySet<string>; header: "none"\|"some"\|"all"; selectAllLabel: string; disabled: boolean; onToggle(id); onToggleAll() }`. When set: first `<th>` with the select-all checkbox (sr-only label, `indeterminate` via ref callback) and first `<td>` per row (lines 37-53); in the card list (lines 81-99) a labelled select-all checkbox row above the `<ul>` and a `min-h-control` checkbox label at the top of each Card, sibling to `DeviceNameLink`. Row `aria-label` "Select {name} ({inventoryNumber})"; a selected row may get a light tint, but only on top of the checked box (colour is never the only cue). When unset: markup unchanged. | AC1, AC2. | No |
| `src/ui/devices/DeviceTable.test.tsx` (new) | Static-markup tests (Admin vs no selection). | R5, AC1. | No |
| `src/ui/devices/DevicesView.tsx` | New optional props `selection` (passed to `DeviceTable`), `bulkBar?: React.ReactNode` (rendered between the filter row, line 93, and the list), `bulkResult?: React.ReactNode` (rendered inside the existing `aria-live` wrapper, lines 68-79, after the notice). | AC2, AC4. | No |
| `src/ui/devices/DevicesView.test.tsx` | Add cases below. | R5. | No |
| `src/ui/devices/DevicesPage.tsx` | Import `canBulk`; call `useBulkDevices({ enabled: session ? canBulk(session.tier) : false, ... })`; pass `selection`, `bulkBar`, `bulkResult` to `DevicesView` (line 233) and render `dialogs` after the other dialogs (~line 468). Target ≤ 25 added lines. | Wiring. | No |
| `src/ui/devices/AssignDeviceDialog.tsx` | `AssignDeviceFields` prop `device` becomes optional (line 42); edit-mode holder line reads `device?.owner?.displayName` (line 59). No other change. | Reuse for bulk Assign = same validation and fields (AC3). | No |
| `src/ui/copy/devices.ts` | Add `devicesCopy.bulk` sub-object (before `caption`, ~line 337): see Approach step 7. | D36. | No |

No other files. `src/ui/EntityFormDialog.tsx`, `src/ui/copy/api.ts`, `devices-api.ts` and every `src/app/api/**` /
`src/server/**` / `src/lib/**` file stay untouched.

## Data model / migration
None.

## API contract
None (uses the SIM-128 endpoints as merged; no change).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `device-selection.test.ts` › "toggleOne adds then removes an id" | AC2 |
| › "toggleAll from none or some selects every listed id; from all clears" | AC2 select all |
| › "toggleAll on an empty list is a no-op" | edge: empty |
| › "visibleSelection is empty when the state's filter differs from the current filter" | AC2 filter change clears (covers the chips, the overdue banner `setFilter("overdue")` line 261 and `filterAfterCreate` lines 443/465) |
| › "visibleSelection prunes ids no longer in the list" | refresh after changes elsewhere |
| › "headerState none / some / all" | indeterminate header |
| `bulk-result.test.ts` › "bulkSummary joins skipped ids to the snapshot name and inventory number, in report order" | AC4 |
| › "unknown id falls back to the id and '—'" | snapshot miss |
| › "unknown skip code uses the generic reason" | forward-compat codes |
| › "each known code maps to its copy (not_found, device_owned, device_unowned, device_placed, handoff_pending, placement_changed, member_not_assignable, busy, not_allowed)" | SIM-128 plan line 225 |
| › "Vietnamese names keep their diacritics (NFC as given)" | Domain focus |
| › "done 0 → tone alert; otherwise status" | a11y tone |
| › "settleBulk: 422 not_allowed / invalid_request / bulk_empty / bulk_too_many → error, written false" | request-level refusals |
| › "settleBulk: member_not_assignable → reloadMembers true, written false" | assign picker refresh |
| › "settleBulk: internal / unavailable / other → error, written true (refresh + retry-safe copy)" | partial write on 5xx |
| › "exportNotice: skipped 0 → count line only; skipped > 0 → adds the not-found line" | AC5 |
| `bulk-api.test.ts` › "assign/takeBack/remove POST JSON {ids,…} to /api/devices/bulk/{assign,take-back,delete}" | wiring |
| › "a 200 report passes isBulkReport; a malformed body → internal" | shape guard |
| › "non-ok → error.code; fetch throw → unavailable; ApiAccessError signed_out → unauthenticated" | never throws |
| › "exportCsv returns blob, filename from Content-Disposition, skipped from X-Export-Skipped (missing or junk → 0)" | AC5 |
| `DeviceTable.test.tsx` › "no selection prop: no checkbox in the markup" | AC1 |
| › "with selection: one checkbox per row labelled 'Select Máy trạm (INV-1)', checked for selected ids, plus header and mobile select-all" | AC2 |
| › "disabled selection disables every checkbox" | busy guard |
| `DevicesView.test.tsx` › "no selection: no bulk bar and no select-all" | AC1 |
| › "bulk bar shows '2 selected' and Assign, Take back, Delete, Export selected" | AC2 |
| › "bulk bar absent when bulkBar is null" (count 0 path via `useBulkDevices` returning null) | AC2 |
| › "truncated: select-all label reads 'Select all 1000 shown'" | truncated list |
| `BulkDialogs.test.tsx` › "take-back body states the count and the skip hint" | AC3 |
| › "delete body states the count, 'can't be undone' and the skip hint" | AC3 |
| › "assign dialog renders title 'Assign 3 devices' and the member, note and expiry fields" | AC3 |
| `BulkResult.test.tsx` › "renders the done line and one row per skipped device (name, inventory number, reason)" | AC4 |
| › "caps rows at 200 and shows 'Show all'" | large skip list |
| › "no skipped: no table" | AC4 |
| existing `AssignDeviceDialog.test.tsx` stays green unchanged | regression of the shared fields |

## Approach
1. **Copy first** (`devicesCopy.bulk`, D36): `selected(n)` ("1 selected"/"n selected"), `selectAll(n, truncated)`
   ("Select all {n} devices" / "Select all {n} shown"), `selectOne(name, inv)` ("Select {name} ({inv})"),
   `clear`, `assign`, `takeBack`, `delete`, `exportSelected`; titles `assignTitle(n)`, `takeBackTitle(n)` ("Take back
   {n} devices?"), `deleteTitle(n)`; submits with the count; `takeBackBody(n)` ("They return to the org inventory and
   leave their seats."), `deleteBody(n)` ("This can't be undone."), `skipHint` ("Devices that can't be changed are
   skipped and listed afterwards."); result: `done(action, done, requested)` ("{done} of {requested} devices
   assigned / taken back / deleted"), `skippedHeading`, `columns {device, inventoryNumber, reason}`, `caption`,
   `showAll(n)`, `dismiss`, `retrySafe` ("Some devices may have changed. The list is refreshed; trying again is safe."),
   `exported(n)`, `exportSkipped(n)` ("{n} selected devices no longer exist."), `reasons` map and `reasonFallback`
   ("Could not be changed."). Reason texts (item level, neutral to the action): `not_found` "Not found; it may have
   been deleted.", `device_owned` "Has an owner.", `device_unowned` "Already in the org inventory.", `device_placed`
   "At a seat; move it to inventory first.", `handoff_pending` "Has a pending transfer or return.",
   `placement_changed` "Moved by someone else; try again.", `member_not_assignable` "The member can no longer receive
   devices.", `busy` "Busy or out of time; try again in a moment.", `not_allowed` "Not allowed for this device.".
   Wording may be polished by the implementer; keys are fixed.
2. **Pure modules + tests**: `device-selection.ts`, `bulk-result.ts`, `bulk-api.ts` with the tests above.
   Selection is stored with the filter it was made under and derived at render (`visibleSelection`), so every filter
   change, whoever triggers it, yields an empty selection with no one-render lag and no effect; pruning to listed ids
   happens on every render too.
3. **`AssignDeviceFields`**: make `device` optional (two-line change).
4. **Views** (`DeviceTable`, `DevicesView`, `BulkActionBar`, `BulkResult`, `BulkDialogs`): all props-only. Checkboxes
   are native (`size-5`, inside `min-h-control` labels, `AssignDeviceDialog.tsx:66-74` style); select-all hidden unless
   `status === "ready"` and the list is non-empty (`DevicesView` already renders `DeviceTable` only then, line 133).
   The bar is **inline** between the filter row and the list, not fixed/sticky (avoids `HelpFab` and the mobile
   bottom nav, never covers the last rows — the ticket's risk).
5. **`useBulkDevices`**: one in-flight guard (`useRef` boolean like `acting`, `DevicesPage.tsx:86`) plus `busy` state
   that disables the bar and checkboxes. Start of a mutating action: `setNotice(null)`, clear the previous result, take
   `snapshotOf(items, selectedIds)`, open the dialog. Dialog submit → api call → `settleBulk`:
   - `report` → close dialog, `setResult(bulkSummary(report, snapshot))`, `await refreshAll()`, clear the selection,
     focus the result heading (`resultRef`; the bar and its focused button unmount, so do not rely on dialog focus
     restore).
   - `error`, `written: false` → error inside the dialog, dialog stays open; `reloadMembers` bumps the picker token.
   - `error`, `written: true` → error inside the dialog with `retrySafe` appended, `void refreshAll()` (selection is
     kept but pruned), dialog stays open so the Admin can retry or cancel.
   Use `refreshAll()` (`DevicesPage.tsx:123-134`) for all three mutating actions: take-back cancels pending transfers,
   assign changes overdue/handoff counts.
   **Export**: no dialog; guard + busy; `exportCsv(ids)` → `saveBlob(blob, filename)` (`src/ui/dashboard/save-blob.ts:2`)
   and `setNotice({tone:"status", text: exportNotice(n, skipped)})`; failure → `setNotice({tone:"error", text:
   apiErrorMessage(code)})`. Selection kept; no refresh.
   "Clear selection" clears and focuses the page heading (`headingRef`).
6. **Page wiring** in `DevicesPage.tsx` with `canBulk(session.tier)` from `@/lib/devices/rules` (the server's own gate;
   the D86 super-admin grant arrives as tier `admin`).
7. Run Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: **R1** — new files are in `src/ui/**` and import only `@/lib/**` and `../` ui modules (`canBulk`,
`BulkReport`, `AssignValue`, `PlacementFilter` are lib); `check:layers` proves it. **R7** — no auto-retry of a bulk
POST in the UI; a single in-flight guard prevents double submit (apiFetch's own one re-send on 401/403 is safe because
the server only returns those from the wrapper before any write). **R3** — no config. **R4** — no API, spec or shared
kit change; extras go to follow-ups. **R5** — tests listed above. **D36** — all strings in `devicesCopy.bulk`.

## Specialist input used
Both consults (`consult-frontend-developer.md`, `consult-ux-architect.md`) agree on most points; adopted:
- No pagination; select all = loaded rows (≤ 1000 = `BULK_MAX_IDS`), with "shown" wording when `truncated` (both).
- Pure selection state, pure skipped formatting, separate hook and small components to keep `DevicesPage.tsx` lean (both).
- Make `AssignDeviceFields.device` optional and reuse `toAssignBody` for identical validation (both).
- Join skipped ids to a pre-action snapshot; fallback to the id; generic fallback reason (both).
- Inline bar above the table, not fixed bottom (UX 2; frontend offered it as the option that "avoids it entirely").
- Result panel on the page inside the persistent live region, 200-row cap with Show all, focus its heading (UX 5-6, frontend "Result summary").
- Separate request-level errors (dialog) from item skips (report); refresh and say "retry is safe" after a possible partial write (frontend; SIM-128 plan line 223).
- Export: POST blob + `saveBlob`, surface `X-Export-Skipped`, no confirm, keep selection (frontend AC5).
- Single in-flight guard and disabled bar/checkboxes while busy (both).
- Per-row `aria-label` with name and inventory number; indeterminate header via ref (UX 1, 6).

Differences resolved:
- **Filter-change clearing**: frontend suggests a wrapped `setFilter` or keying by filter; UX suggests routing every
  `setFilter` call through a clearing handler. Chosen: store the filter with the selection and derive (key by filter).
  Why: it covers all four `setFilter` call sites (chips, banner line 261, create line 443, import line 465) without
  editing each, and has no stale render.
- **Refresh after action**: frontend says `refreshAll()` at least for take-back; UX says `refreshDevices()`. Chosen
  `refreshAll()` for all three: take-back cancels transfers, and one path is simpler to review.
- **Danger submit / initial focus on Cancel for bulk Delete** (UX 4): rejected for this ticket. It needs a new prop on
  the shared `EntityFormDialog` (and a Cancel ref it does not expose), and the single Delete dialog does not use it
  either; the count in the title and the "can't be undone" line meet AC3. Follow-up: destructive styling for single and
  bulk Delete together.
- **API file**: frontend offered methods on `createDevicesApi` or a new file; chosen new `bulk-api.ts` (blob export does
  not fit the JSON `call` helper; mirrors `device-import-api.ts`).
- Rejected: reusing `apiErrorMessage` for skip reasons — its texts are single-device and sometimes wrong in bulk context
  (e.g. `device_unowned` talks about placing at a seat, `src/ui/copy/api.ts:47`).
- Rejected (out of scope, follow-ups): "Select skipped" after a result (UX 5); NTF-01 hint in the assign dialog (UX 3,
  optional); per-item name in the API report (frontend, R4).

## Assumptions
- Consult open questions resolved with defaults (none needs Ming):
  1. Select all under `truncated` stays enabled and reads "Select all {n} shown"; the existing "Showing the first 1000
     devices." line stays (frontend Q1, UX Q6).
  2. Summary is an inline dismissible panel, not a modal (frontend Q2; ticket says "the page shows").
  3. Export selected keeps the selection, does not refresh, and shows a one-line notice (count, plus not-found count
     when `X-Export-Skipped` > 0) (frontend Q3, UX Q3: the endpoint is POST `{ids}`, filename from the server).
  4. `busy` / `placement_changed` reasons say "try again" (frontend Q4).
  5. `AssignDeviceFields.device` becomes optional (frontend Q5, UX risk 1).
  6. Bar inline, not sticky (UX Q1). Delete keeps the default submit style (UX Q4). Selection clears after an action
     including skipped devices, as AC4 says (UX Q5).
- The result panel stays until dismissed or the next bulk action starts; single-device actions do not clear it.
- After a successful report, all-skipped is still a "report" (200), shown with alert tone, not a dialog error (SIM-128
  plan line 83).
- Hotspots: no open ticket (IN_PROGRESS / REVIEW / DONE) edits these files; SIM-130 (DONE) touches none of them.
- Size estimate: ~450 non-test changed lines (mostly thin, props-only components) plus ~350 test lines — at the edge of
  the one-cycle guide but kept as one ticket because the pieces share one hook and one result path. If the implementer
  passes ~600 non-test lines, stop and split bulk Assign off as SIM-128.2 (see Split proposal).

## Blocking questions
None.

## Split proposal
None planned. Fallback only if the size estimate is badly exceeded: SIM-128.1 = selection, bar, Take back, Delete,
Export, result panel; SIM-128.2 = bulk Assign dialog (`BulkAssignDialog`, `AssignDeviceFields` change, assign copy).
