Status: READY

# Plan — SIM-128.1: Devices page: select many devices and run bulk actions (slice 1 of 2)

This plan covers **slice 1**: selection, the bulk action bar, Take back, Delete, Export selected and the result
summary. **Bulk Assign** (dialog plus a small `AssignDeviceFields` refactor) is slice 2. See `## Split proposal`.

## Scope summary
`docs/spec-v1.md` DEV-14 (lines 534-553, D130, Ming 2026-12-03):
> - Only an Admin (including the D86 super-admin grant) selects devices on the Devices page and runs a bulk action;
>   a Manager or User gets 422 `not_allowed` and sees no selection checkboxes or bulk action bar.
> - The Admin selects devices by row checkbox or "select all" of the current filtered list; at most 1,000 devices
>   per action (as DEV-13).
> - Bulk actions, each with the same rules as its single-device action: **Assign** ... **Take back** the selected owned
>   devices to the org inventory (DEV-09 Admin return); **Delete** the selected devices (DEV-01, D31); **Export selected**
>   as CSV with the DSH-02 device export columns and format (D27).
> - Skip invalid devices ... is skipped with a reason; the action applies to every other device. The response lists
>   done and skipped devices (id, reason).

`work/decisions.md` D130 (line 137) and the ticket's "Notes from Ming" (2026-12-03): "Admin only; skip invalid devices; P2".
UI copy goes in `src/ui/copy/` (D36). API contract: `work/tickets/SIM-128/plan.md` lines 76-91 (merged).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only an Admin sees the selection checkboxes and the bulk action bar; Managers and Users see the list unchanged. | `DevicesView.test.tsx` › "no selection prop: no checkbox and no bulk region"; existing DevicesView tests stay green unchanged. Code read: `DevicesPage.tsx` passes `selection` / `bulkBar` / `bulkResult` only when `canBulk(session.tier)`. Users never reach the page (`devicesPageRedirect`, already tested). |
| 2 | "Select all" selects every device of the current filter; changing the filter clears the selection; the bar shows the selected count and is hidden when nothing is selected. | `bulk-selection.test.ts` (toggleAll, filterChanged, prune, headerState); `BulkActionBar.test.tsx` › "count text; renders nothing at 0"; `DevicesView.test.tsx` › "selection: header select-all and one checkbox per row, checked for selected ids". Code read: every `setFilter` call in `DevicesPage.tsx` goes through `changeFilter`. |
| 3 | (slice 1 part) Take back and Delete ask for confirmation with the count. | `BulkConfirmDialog.test.tsx` › "take back / delete body and submit label carry the count; delete says it can't be undone". The Assign part of this AC is slice 2. |
| 4 | After an action the page shows how many devices were done and lists each skipped device (name, inventory number, reason), then reloads the list and clears the selection. | `bulk-result.test.ts` (headline, rows in report order, every skip code has a reason, unknown device, unknown code, all skipped → error tone, request errors); `BulkResultPanel.test.tsx`. Code read: `useBulkActions.ts` confirm path sets the result, clears the selection, then awaits `refreshAll()`. |
| 5 | Export selected downloads the CSV of the selected devices. | `devices-api.test.ts` › "bulkExport: POST /api/devices/bulk/export with {ids}; blob, filename, X-Export-Skipped"; `bulk-result.test.ts` › "exportNotice". |
| — | Checks | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` all green. |

## Ming verification after merge
- Manual run on a dev org (`pnpm dev` with a dev token and `pnpm seed:dev`), as in the ticket's test plan: as Admin, select
  a mix of valid and invalid devices (an owned one, a placed one, one with a pending transfer, one in the org inventory)
  and run Take back, Delete and Export selected. Check the result panel, the refreshed list and the downloaded CSV. As
  Manager, the list has no checkboxes and no bar. At 390 px, check the card checkboxes and that the bar does not
  cover rows or collide with the HelpFab.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/devices/bulk-selection.ts` (new) | Pure selection reducer and helpers (see Approach 1). | AC 2; pure logic first. | No |
| `src/ui/devices/bulk-selection.test.ts` (new) | Unit tests. | R5. | No |
| `src/ui/devices/bulk-result.ts` (new) | Pure `settleBulk`, `skipReason`, `exportNotice` (Approach 2). | AC 4, 5. | No |
| `src/ui/devices/bulk-result.test.ts` (new) | Unit tests. | R5. | No |
| `src/ui/devices/devices-api.ts` | Add `bulkTakeBack`, `bulkDelete`, `bulkExport` inside `createDevicesApi` (after `list`, lines 237-246), following the POST pattern at lines 110-119. | Calls to the SIM-128 routes. | No |
| `src/ui/devices/devices-api.test.ts` | New `describe("devices-api bulk")`. | R5. | No |
| `src/ui/copy/devices.ts` | Add a `bulk` section (Approach 6). | D36, `copy/no-literals.test.ts`. | No |
| `src/ui/devices/DeviceTable.tsx` | Optional `selection` prop: a leading checkbox column in the table (header select-all + per row), a "select all" row above the card list, and a checkbox in each card. With no prop, the markup is unchanged. | AC 1, 2. | No |
| `src/ui/devices/DevicesView.tsx` | Optional props `selection` (forwarded to `DeviceTable`), `bulkBar` and `bulkResult` (ReactNode slots). | AC 1, 2, 4. | No |
| `src/ui/devices/DevicesView.test.tsx` | Selection and slot tests. | R5, AC 1. | No |
| `src/ui/devices/BulkActionBar.tsx` (new) | Pure bar: count, truncated hint, Take back, Delete, Export selected, Clear selection. | AC 2. | No |
| `src/ui/devices/BulkActionBar.test.tsx` (new) | Render tests. | R5. | No |
| `src/ui/devices/BulkConfirmDialog.tsx` (new) | Exports `BulkConfirmBody` (prop-only) and `BulkConfirmDialog` on `EntityFormDialog`. | AC 3. | No |
| `src/ui/devices/BulkConfirmDialog.test.tsx` (new) | `BulkConfirmBody` render tests (as `DeleteDeviceDialog.test.tsx`). | R5. | No |
| `src/ui/devices/BulkResultPanel.tsx` (new) | Pure result panel: headline, scrollable skipped table, Dismiss. | AC 4. | No |
| `src/ui/devices/BulkResultPanel.test.tsx` (new) | Render tests. | R5. | No |
| `src/ui/devices/useBulkActions.ts` (new) | Client hook: selection state, confirm and export flows, result state, focus. | Keeps `DevicesPage.tsx` (~470 lines) from growing. | No |
| `src/ui/devices/DevicesPage.tsx` | Wire the hook, gate it on `canBulk`, route every filter change through `changeFilter`, render `BulkConfirmDialog`. | AC 1, 2, 4. | No |
| `src/ui/screen-tokens.test.ts` | Add the 3 new `.tsx` files to `MIGRATED` (after line 46). | Keeps the new screens under the token guard. | No |

No High path. No other files. `saveBlob` (`src/ui/dashboard/save-blob.ts`) and `filenameFromDisposition`
(`src/ui/dashboard/export-api.ts:11`) are imported as they are (ui → ui; `ImportDevicesDialog` already does this).
Moving them is not part of this ticket.

## Data model / migration
None.

## API contract
None changed. The client uses the merged SIM-128 routes (`work/tickets/SIM-128/plan.md` lines 76-91):
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/devices/bulk/take-back` | `{ids}` | 200 `BulkReport` | 422 `not_allowed`, `invalid_request`, `bulk_empty`, `bulk_too_many`; 503 | Admin |
| POST | `/api/devices/bulk/delete` | `{ids}` | 200 `BulkReport` | same | Admin |
| POST | `/api/devices/bulk/export` | `{ids}` | 200 CSV, `Content-Disposition` filename, `X-Export-Skipped` | same | Admin |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `bulk-selection.test.ts` › "toggle adds then removes an id" | AC 2 |
| › "toggleAll selects every visible id; toggleAll again (all selected) clears" | AC 2 select all |
| › "toggleAll from a partial selection selects all" | AC 2 |
| › "filterChanged clears the selection" | AC 2 |
| › "prune drops ids no longer in the list and returns the same state object when nothing changed" | stale ids; no render loop |
| › "headerState: none / some / all; an empty list is none" | indeterminate header |
| › "selectedIds returns selected ids in list order and never an id that is not in the list" | ids sent to the API |
| `bulk-result.test.ts` › "all done: status tone, headline 'N of N', no rows" | AC 4 |
| › "mixed: rows keep the report order with name and inventory number from the list before the action (incl. a Vietnamese name such as 'Máy in tầng 2')" | AC 4, domain focus |
| › "every skipped device done = 0 → error tone" | AC 4 |
| › "a skipped id missing from the list → unknown-device name and a dash" | `not_found` |
| › "every known skip code has a reason for take_back and delete (not_found, device_owned, device_unowned, device_placed, handoff_pending, placement_changed, member_not_assignable, busy)" | AC 4, copy coverage |
| › "an unknown skip code gets the generic reason" | forward compatibility |
| › "request error 422 (bulk_empty, bulk_too_many, not_allowed, invalid_request): message from apiErrorMessage, refresh false" | dialog error, selection kept |
| › "unavailable or internal: generic message, refresh true" | partial write after a timeout or network failure |
| › "exportNotice: 0 skipped → saved text; N skipped → adds 'N not exported'" | AC 5 |
| `devices-api.test.ts` › "bulkTakeBack / bulkDelete send POST with JSON {ids} to the bulk paths" | client |
| › "a BulkReport body → ok; a malformed body → internal; a 422 code passes through; network → unavailable" | client |
| › "bulkExport: POST /api/devices/bulk/export with {ids}; blob, filename from Content-Disposition, default 'simap-devices.csv', skipped from X-Export-Skipped (missing or not a number → 0)" | AC 5 |
| `DevicesView.test.tsx` › "no selection prop: no checkbox and no bulk region" | AC 1 |
| › "selection: header select-all and one checkbox per row (table and cards), checked for selected ids, labels name the device" | AC 2 |
| › "bulkBar renders after the filter chips and before the table; bulkResult renders after the notice" | layout |
| `BulkActionBar.test.tsx` › "count text and four buttons; renders nothing at 0" | AC 2 |
| › "buttons are disabled while busy; the truncated hint only when truncated" | busy, 1,000 cap |
| `BulkConfirmDialog.test.tsx` › "take back / delete body and submit label carry the count; delete says it can't be undone" | AC 3 |
| `BulkResultPanel.test.tsx` › "headline in role=status; a skipped table (Name, Inventory no., Reason) only when rows exist; Dismiss button" | AC 4 |

## Approach
1. **Selection (pure).** `bulk-selection.ts`:
   `type SelectionState = { ids: ReadonlySet<string> }`, `EMPTY_SELECTION`, and actions
   `toggle(id)`, `toggleAll(visibleIds)` (all visible selected → clear, else select all visible), `clear`,
   `filterChanged` (clear), `prune(presentIds)`. `prune` must return the **same state object** when nothing was
   dropped, so the effect that runs on every list change does not loop. Helpers
   `headerState(ids, visibleIds): "none" | "some" | "all"` and `selectedIds(ids, visibleIds): string[]` (list order,
   present ids only). Selection never exceeds the loaded list, which is capped at `DEVICE_LIMITS.list = 1000 =
   BULK_MAX_IDS`, so no client-side cap check is needed. The list has no pagination.
2. **Outcome (pure).** `bulk-result.ts`:
   - `type BulkResultView = { action: "take_back" | "delete"; tone: "status" | "error"; headline: string; skipped: { id; name; inventoryNumber; reason }[] }`.
   - `settleBulk(result: DevicesResult<BulkReport>, before: readonly DeviceDto[]): { kind: "report"; view } | { kind: "error"; message: string; refresh: boolean }`.
     The headline is `copy.bulk.done[action](done.length, requested)`. Tone is `"error"` when `done.length === 0`. Names
     come from `before` (a map by id). A missing id gives `copy.bulk.unknownDevice` and `devicesCopy.details.none`.
   - `refresh` is false for the clear refusals (`invalid_request`, `bulk_empty`, `bulk_too_many`, `not_allowed`,
     `member_not_assignable`) and true otherwise (`unavailable`, `internal`, 5xx), because a timed-out request may have
     written devices (SIM-128 runs one transaction per device).
   - `skipReason(action, code)` = `copy.bulk.skip[action][code] ?? copy.bulk.skip.common[code] ?? copy.bulk.skip.unknown`.
   - `exportNotice(skipped: number)` returns `{tone: "status", text}`.
   - Types `BulkReport` and `BulkAction` come from `@/lib/devices/bulk` (lib).
3. **API client.** In `createDevicesApi`, add `const bulkReport = async (res) => ...`. It validates `action` (string),
   `requested` (number), `done` (array) and `skipped` (array of `{id: string, code: string}`), and otherwise returns
   `fail("internal")`. Add these methods:
   - `bulkTakeBack(ids)` → `call<BulkReport>("/api/devices/bulk/take-back", POST JSON {ids}, bulkReport)`.
   - `bulkDelete(ids)` → the same shape on `/api/devices/bulk/delete`.
   - `bulkExport(ids)` → `call<{ blob: Blob; filename: string; skipped: number }>` on `/api/devices/bulk/export`. The
     reader takes `res.blob()`, the filename from `filenameFromDisposition(res.headers.get("content-disposition")) ?? "simap-devices.csv"`,
     and `skipped = Number.parseInt(header ?? "0", 10)`, with 0 when that is not finite.

   Use POST only: no ids in the URL, and the token stays in the header.
4. **Table.** `DeviceTable` gets
   `selection?: { selected: ReadonlySet<string>; onToggle: (id: string) => void; onToggleAll: () => void }`.
   - When it is set, add a first `<th scope="col" className={TABLE_HEAD}>` holding the select-all checkbox. Its
     `aria-label` is `copy.bulk.selectAll(devices.length)`, `checked` is `headerState === "all"`, and `indeterminate`
     is set through a ref callback (`el && (el.indeterminate = state === "some")`, so no hook is needed and the
     component stays pure). Each row gets a first `<td className={TABLE_CELL}>` with a checkbox labelled
     `copy.bulk.selectRow(name, inv)`.
   - Below `lg`, the `<ul>` (lines 81-99) is preceded by a `lg:hidden` labelled "Select all" checkbox row, and each
     card gets a leading checkbox.
   - Controls are native `<input type="checkbox" className="size-5 flex-none">` inside a `<label>` with `min-h-control`
     (the `AssignDeviceFields` pattern at lines 66-74), so the touch target passes the token test.
   - Without `selection` nothing changes, which satisfies AC 1 and keeps the existing tests green.
5. **View.** `DevicesView` gets three optional props:
   - `selection`, forwarded to `DeviceTable` (line 134).
   - `bulkBar?: ReactNode`, rendered after the filter row (after line 93) and before the table.
   - `bulkResult?: ReactNode`, rendered right after the notice `aria-live` div (after line 79), as a sibling and not
     inside it, so screen readers announce only the headline and not a 1,000-row table.

   The bar is in normal flow, not fixed or sticky at the bottom. This avoids covering the last rows and avoids the
   fixed `HelpFab` and check-in button (the risk in the ticket's technical notes).
6. **Copy** (`devicesCopy.bulk`, after `delete` at line 185):
   - `selected(n)`, `selectAll(n)` ("Select all {n} devices shown"), `selectAllShort`, `selectRow(name, inv)`, `barLabel`.
   - `truncatedHint` ("Select all covers only the devices shown.").
   - `takeBack`, `delete`, `export`, `clear`, `exporting`.
   - `confirm.take_back` / `confirm.delete`: `title`, `body(n)` and `submit(n)`. The body says which devices are skipped:
     for take back, those already in the org inventory or with a pending return; for delete, those assigned, at a seat
     or with a pending handoff. Delete also says "This can't be undone."
   - `done.take_back(done, requested)`, `done.delete(...)`, `skippedHeading(n)`, `skippedCaption`,
     `headers {name, inventoryNumber, reason}`, `dismiss`, `unknownDevice`.
   - `skip.common` (all 8 codes), `skip.take_back` (`device_unowned`: "Already in the org inventory"),
     `skip.delete` (`device_owned`: "Assigned to a member. Take it back first.", `device_placed`: "At a seat. Move it to
     inventory first."), `skip.unknown`. `busy` reads "Not processed in time. Try again for this device."
   - `exportSaved`, `exportSkipped(n)`.

   English only, with no diacritics in copy files.
7. **Bar, confirm, panel (pure TSX).**
   - `BulkActionBar({count, truncated, busy, onTakeBack, onDelete, onExport, onClear})` returns `null` at `count === 0`.
     It renders a `Card` with `role="region"` and `aria-label={copy.barLabel}`, the count in a `<p aria-live="polite">`,
     and `Button`s (`tonal`, with `danger` for Delete), all disabled while `busy`. The truncated hint shows when `truncated`.
   - `BulkConfirmBody({kind, count})` and `BulkConfirmDialog({kind, count, submitting, error, onClose, onConfirm})` use
     `EntityFormDialog` with `dismissible={!submitting}`.
   - `BulkResultPanel({view, headingRef, onDismiss})` is a `Card` with a heading (`tabIndex={-1}`), the headline in
     `role="status"`, and, when there are rows, a `<table>` with a caption and `th scope="col"` inside
     `max-h-64 overflow-y-auto`, using the `TABLE_*` classes.
8. **Hook** `useBulkActions({ api, items, truncated, acting, setNotice, refreshAll })` (`"use client"`):
   - Holds `useReducer(selectionReducer)` and runs `useEffect(() => dispatch(prune(items.map(d => d.id))), [items])`.
   - State: `confirming: "take_back" | "delete" | null`, `submitting`, `dialogError`, `result`, `exporting`,
     `resultHeadingRef`, and a `focusResult` flag applied in an effect after the commit (the `focusTarget` pattern in
     `DevicesPage.tsx:103-120`).
   - **Confirm**:
     1. `ids = selectedIds(...)` and `before = items`. If `acting.current` is set, return; otherwise set it.
     2. `setNotice(null)`, `setResult(null)`, `submitting = true`.
     3. `settleBulk(await api.bulkX(ids), before)`.
     4. On error: set `dialogError`, keep the selection, and call `refreshAll()` if `refresh` is set.
     5. On a report: close the dialog, `setResult(view)`, dispatch `clear`, `await refreshAll()`, then focus the result
        heading.
     6. Always release `acting` and `submitting`.
   - **Export**: same guard. On ok, call `saveBlob(blob, filename)` and `setNotice(exportNotice(skipped))`. On error,
     `setNotice({tone: "error", text: apiErrorMessage(code)})`. The selection is kept (see Assumptions). No refresh.
   - Returns `filterChanged()`, the `selection` props, the bar props, the dialog props and the result panel props.
9. **Page.**
   - `const bulkAllowed = session ? canBulk(session.tier) : false` (`@/lib/devices/rules`, the same rule as the server,
     which includes D86).
   - Call the hook unconditionally (rules of hooks). Pass `selection`, `bulkBar` and `bulkResult` to `DevicesView` only
     when `bulkAllowed`.
   - Add `changeFilter(next)`, which dispatches `filterChanged` when `next !== filter` and then calls `setFilter`. Use it
     for `onFilter` (line 239), `OverdueBanner.onShowAll` (line 261) and the two `setFilter(next)` calls (lines 443, 465).
   - Render `<BulkConfirmDialog>` next to the other dialogs.
   - The hook shares the page's `acting` ref (line 86), so a bulk action and a handoff `act()` never overlap.
10. Rules: **R1**: all new code is in `src/ui/**` and imports only `@/lib/**` and ui. No server imports, and
    `pnpm check:layers` must pass. **R7**: there are no retries; a request error shows in the dialog. **D36**: copy in
    `devices.ts`. **R5**: tests above. **R3**: no env.

## Specialist input used
- frontend-developer:
  - Adopted: no pagination (list cap 1000 = `BULK_MAX_IDS`); the `selection` prop as optional; the pure reducer with
    prune; the pure `settleBulk` with a pre-action lookup; `api` methods inside `createDevicesApi`; export via
    `filenameFromDisposition` and `saveBlob` without moving them; separate skip-reason copy (no `busy` in `api.ts`, and
    the wrong `device_unowned` text); a `useBulkActions` hook; refresh after uncertain failures; the in-flow bar; keeping
    the selection after Export.
  - Rejected: none.
- ux-architect:
  - Adopted: the in-flow bar under the filter chips (never bottom-fixed); a "select all" row for the card layout; row
    labels with name and inventory number; a confirm dialog with the count, and "can't be undone" for delete;
    request errors inline in the dialog with the selection kept; a persistent dismissible result panel with focus on its
    heading; a scrollable skipped table; a test that every skip code has copy; a shared `acting` guard; no extra
    friction for large deletes.
  - Rejected: collapsing skipped rows that share a code into one line. AC 4 says "lists each skipped device", and the
    scroll container handles size.
  - Rejected: a selected-row tint. It is not needed for any AC, and the checkbox state is not colour-only.

## Assumptions
- **Export keeps the selection.** AC 4 ("clears the selection") applies to the writing actions. Export changes nothing,
  and both consultants recommend keeping the selection.
- **Truncated list.** When `truncated` is true (more than 1,000 devices in the filter), "select all" selects the 1,000
  shown, and the bar adds `truncatedHint`. The spec does not cover this. It is consistent with the 1,000 cap.
- The bar keeps every button enabled whatever the selection holds. The server skips ineligible devices
  (Ming: "skip invalid devices").
- After a report, the list refresh is `refreshAll()`, not only `refreshDevices()`: take back cancels pending
  transfers, so the handoff lists and the badge change.
- Hotspots: `work/backlog.md` has no ticket in `IN_PROGRESS`, `REVIEW` or `DONE`, so no rebase is expected.
  `DevicesPage.tsx`, `DevicesView.tsx` and `DeviceTable.tsx` are shared device-page files. If slice 2 or another device
  ticket starts in parallel, expect a rebase there.
- Estimated size of slice 1: about 550 production lines plus about 400 test lines. That is above the ~400-line guide
  even after the split, but it is one coherent UI slice (Size M) with mostly pure, small files.

## Blocking questions
None.

## Split proposal
- **Slice 1 (this plan, SIM-128.1):** selection, the bar (Take back, Delete, Export selected, Clear), confirm dialogs,
  the result panel, and the API client methods for take-back, delete and export. ACs 1, 2, 4 and 5, and the Take back
  and Delete part of AC 3.
- **Slice 2 (follow-up ticket, proposed SIM-128.2 "Devices page: bulk Assign"):**
  - Make `AssignDeviceFields`' `device` prop optional (`AssignDeviceDialog.tsx:42`; it is only read in edit mode at
    line 59) and keep `AssignDeviceDialog.test.tsx` green.
  - Add `devicesApi.bulkAssign(ids, body: AssignValue)` posting `{ids, ...body}` to `/api/devices/bulk/assign`.
  - Add `BulkAssignDialog.tsx`, which reuses `useMemberPicker(seatsApi.activeMembers, reloadToken)`,
    `MemberPickerFields`, `emptyAssignForm`, `todayNow`, `expiryMin("assign", null, today)` and `toAssignBody`. That
    gives the same validation as the single assign dialog. On `member_not_assignable` it bumps `reloadToken`.
  - Add an Assign button in `BulkActionBar`, `done.assign` and `skip.assign` copy (`device_owned`: "Already assigned
    to someone"), and `"assign"` in `settleBulk`.
  - Tests: dialog validation reuse, the API method, the assign headline and reasons.
  - Covers the Assign part of AC 3, and AC 4 for Assign.
