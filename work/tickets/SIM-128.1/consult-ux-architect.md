# SIM-128.1 consult — ux-architect

## Findings (SIM-128.1 / DEV-14 / D130) — UI/UX consult, read-only

**Existing Devices UI**
- `src/ui/devices/DeviceTable.tsx:20-101` renders two layouts from one device list: a `<table>` at `lg+` (lines 32-80) and a stacked `<ul>` of Cards below `lg` (81-99). Checkboxes must be added in BOTH. The table has `COLUMNS` (9-17) plus an optional actions column (43-47, 70-74). The Card layout (84-96) has no leading column.
- `DevicesView.tsx:32-137` is a pure view. The filter chips and the `aria-live="polite"` list summary are at 83-93. The `notice` is a live region at 68-79: `role=status` or `role=alert` inside a polite wrapper. The list is capped by `DEVICE_LIMITS.list = 1000` (`src/lib/devices/types.ts:2`) and `truncated` shows a message at 127-131. This matches the DEV-14 cap of 1,000 per action, so there is no pagination and "select all" = `devices` in view. When `truncated` is true, "select all" does not cover every device of the filter. Say so.
- `DevicesPage.tsx:65-471` is the container. It owns the filter (71), `notice` (87), `refreshDevices` / `refreshAll` (123-137), and focus-to-heading after actions (`headingRef.current?.focus()`, e.g. 401, 454). Admin = `atLeastTier(session.tier,"admin")` (75). The `isAdmin` check is already used for `onNew` (242) and `canImport` (244).
- Single dialogs use `EntityFormDialog` (`src/ui/EntityFormDialog.tsx:34-146`). It has `wide`, `scrollable` (sticky footer), `dismissible`, `submitting`, `error` (a `role=alert` block, 119-123) and focus restore. It has NO destructive submit style: the submit is always the default `Button` (135-141). `Button` has a `danger` variant (`Button.tsx:21`), but the existing single Delete (`DeleteDeviceDialog.tsx:59-70`) and Take back dialogs do not use it.
- Reusable for bulk Assign: `AssignDeviceFields` (`AssignDeviceDialog.tsx:30-88`) takes picker, note and expiry through props. It also exports `toAssignBody(form, memberId, today)`, `emptyAssignForm`, `expiryMin`, `todayNow` and `settleAssign` from `assign-device.ts`, plus the `useMemberPicker`, `MemberPickerFields` and `canLoadMore` / `selectedMember` helpers (`AssignDeviceDialog.tsx:7-21`). `AssignInner` (112-202) is the pattern to copy.
- Confirm bodies: `DeleteDeviceBody` (`DeleteDeviceDialog.tsx:13`) and `TakeBackDeviceBody` (`TakeBackDeviceDialog.tsx:13`) are single-device. Copy is in `src/ui/copy/devices.ts`: `takeBack` at 95, `delete` at 181 (title "Delete device", body "This can't be undone."), `assign` at 284.
- Checkbox styling: native checkbox, `accent-color` set globally (`globals.css:221-225`). The existing pattern is `<label className="flex min-h-control ..."><input type="checkbox" className="size-5 flex-none"/>` (`AssignDeviceDialog.tsx:66-74`). Table kit: `TABLE_HEAD`, `TABLE_CELL`, `TABLE_ROW` in `src/ui/table.ts`.
- Download helper: `saveBlob(blob, filename)` from `../dashboard/save-blob` (used at `ImportDevicesDialog.tsx:5,385`). The Import dialog is the closest model for a result view: an `h3` with `tabIndex=-1` focused via ref, a `role=status` heading, and an issues table with `sr-only` caption and a render cap of 200 with "show all" (`ImportDevicesDialog.tsx:27-92`).
- Layering: the page container goes in `src/ui/devices/`. Pure state (selection reducer, result formatting) goes in `devices-state.ts`-style files so the Vitest tests in the plan can run. Copy goes in `src/ui/copy/devices.ts` (D36).

## Recommendations

1. **Row checkboxes and select-all**
   - Add `selection?: { ids: ReadonlySet<string>; onToggle(id); onToggleAll(); }` to `DeviceTable` and `DevicesView`. When it is undefined (non-Admin), render exactly what is rendered today (AC1). Gate it at the container: `isAdmin ? selection : undefined`.
   - Table: add a first `<th scope="col" className="w-10 ...">` holding the select-all checkbox, with the visible label in `sr-only` ("Select all N devices"). Add a first `<td>` per row.
   - Select-all must be indeterminate when some rows are selected (set `el.indeterminate` via ref, because React has no prop for it). Checked only when all are selected.
   - Row checkbox label: `aria-label` "Select {name} ({inventoryNumber})". The name alone is ambiguous across duplicates.
   - Highlight selected rows (`bg-workspace-action/5` or similar). Also expose the state through the checkbox only, with no colour-only state.
   - Card list (`< lg`): put the checkbox at the top of each Card, left of the name, in a `min-h-control` label. Give mobile a visible "Select all" row above the list (a labelled checkbox), since there is no `<thead>`. Keep touch targets at least 44px (`min-h-control`).
   - Row checkbox cells must not trigger the name link or row actions. `DeviceNameLink` is a link, so the checkbox must be a sibling and not nested.
   - Select all = every device in `devices` for the current filter (not hidden rows). Under `truncated`, label it "Select all {n} shown" and keep the existing "Showing the first 1000" line. Do not claim it covers the whole filter.
   - Do not show checkboxes while `status !== "ready"` or `devices.length === 0`.

2. **Bulk action bar**
   - Render it inline directly above the table, between the filter row and the list (`DevicesView.tsx` after 93), not as `position:fixed`. It is hidden entirely when the count is 0 (AC2).
   - Reason for inline: `HelpFab` is `fixed right-4 z-30 ... bottom-[calc(80px...)]` and rises further above the check-in button (`HelpFab.tsx:64`), and the mobile bottom nav is in the shell (`AppShellView.tsx:69`). A fixed bottom bar would collide with both and would cover the last rows.
   - If you want it to stay in reach on long lists, use `sticky top-0` (just under the 64px header, which sits at `z-[5]`, `AppShellView.tsx:144`) inside the scroll container. That never covers the bottom rows. Check which element scrolls (`main` or `window`) before choosing the `top` offset. Sticky-top with a `bg-surface` and a bottom border is acceptable. Otherwise stay inline.
   - If a bottom sticky bar is chosen anyway, add `scroll-padding-bottom` and bottom padding of the bar height to the list, plus `env(safe-area-inset-bottom)`, and re-position `HelpFab`. This is a worse option.
   - Content: "{n} selected" (use `aria-live="polite"` on the count, `role=status`), then Assign, Take back, Delete (the `danger` variant), Export selected, and a "Clear selection" text button. Use `flex-wrap`, so it wraps on mobile.
   - Disabled or enabled state is a choice for the plan. Spec says invalid devices are skipped with a reason, so keep all four actions always enabled when n > 0. Do not pre-filter on the client, because the server is the authority (R6, DEV-14 skip rule).
   - Disable the whole bar and the checkboxes while an action is in flight (a `busy` flag), to prevent double submit.

3. **Assign dialog**
   - A new `BulkAssignDialog` built on `EntityFormDialog`, with `AssignDeviceFields` in `mode="assign"` and the same `useMemberPicker(seatsApi.activeMembers)`. Reuse `toAssignBody` for validation: member required, note, expiry, `noExpiry`, min = `expiryMin("assign", null, today)`. That gives "same validation as the single dialog" (AC3) with no copied rules.
   - `AssignDeviceFields` takes a required `device: DeviceDto` (line 42) that is used only in edit mode (59). Either relax the prop to optional or pass a stub. Prefer making `device` optional, and keep the existing tests green (`AssignDeviceDialog.test.tsx`).
   - Title "Assign {n} devices", subtitle with the count, submit "Assign {n} devices". On the single dialog the subtitle is the name and the inventory number (168), so use a count there. Keep the member-picker and error handling as-is (`settleAssign`-like mapping, with a stale / reload-members branch).
   - Add a note that a notification goes to the member (NTF-01, one per bulk assign), if copy permits.

4. **Confirm dialogs (Take back, Delete)**
   - Reuse `EntityFormDialog`: title "Take back {n} devices?" and "Delete {n} devices?", with the count in the title and in the submit label.
   - Body for Take back: reuse the effect sentence ("They become unowned and leave their seats.", `copy.takeBack.effect` is singular). Add `*Bulk` copy functions, because the existing single copy has singular grammar. Add a hint "Devices that cannot be taken back are skipped and listed afterwards."
   - Body for Delete: "This can't be undone." plus the same skip hint. Placed devices and devices with a pending handoff are skipped.
   - Destructive styling: add an optional `submitVariant?: "filled" | "danger"` (or `destructive`) prop to `EntityFormDialog` and pass it to the submit `Button` (`EntityFormDialog.tsx:135`). The `danger` variant already exists in the kit (`Button.tsx:21`). Apply it to bulk Delete (and optionally Take back is not destructive, so leave it default). Do not change the single Delete dialog unless the plan says so (R4). Put any single-delete restyle in follow-ups.
   - Initial focus: set `initialFocusRef` on Cancel for Delete, so Enter does not delete by accident. Keep default focus for Take back.
   - Keep the dialog open and `dismissible={false}` while submitting.

5. **Result summary**
   - After any bulk response, close the dialog and show a result region on the page, above the filter chips (next to the existing `notice`). Do NOT rely on the one-line `notice`, which cannot list skipped rows. Extend `notice` or add `result?: { done: number; skipped: {name; inventoryNumber; reason}[]; label }`.
   - Content: a heading ("{done} of {total} devices assigned", with 0 handled as an `alert`/warning tone), then, if any skipped, a table: Device (name), Inventory number, Reason, with `<caption class="sr-only">`. Cap rendering at 200 with a "Show all" button, as `ImportIssuesTable` does (`ImportDevicesDialog.tsx:24,85`). Cells are React text only.
   - Reasons: map server reason codes to English copy in `src/ui/copy/devices.ts`, with a fallback for unknown codes. Resolve device names from the pre-action `items` by id, because the response gives id and reason only (spec line 549). Fallback for an id no longer in the list: show the id. Compute this BEFORE the reload.
   - Dismissible ("Dismiss" button). Persist until dismissed or until the next action, and clear it with `setNotice(null)` as other handlers do.
   - Then `refreshDevices()` and clear the selection (AC4), then focus the result heading (`tabIndex=-1`, like the Import dialog), not the page `h1`. This is the right target because keyboard users need to land on the skipped list. If nothing was skipped, focus the result status line.
   - Skipped devices stay unselected after the reload. Optionally offer "Select skipped" (not in scope, follow-up).

6. **Keyboard and screen reader**
   - Checkboxes are native, so Space toggles and Tab reaches them. Provide per-row labels as above. Select-all gets `aria-label` or visible label, plus indeterminate.
   - Announce the count: the bar has `role="status"` and updates "3 selected". Avoid announcing every toggle twice (the existing summary at `DevicesView.tsx:90` is also polite; keep only one live region for the count).
   - Result region: `role="status"` for all-done or partial results, `role="alert"` only when everything was skipped or the call failed. The existing wrapper `aria-live="polite"` at line 68 is always mounted, which is correct for announcements (a live region must exist before its content). Put the new result inside a persistent live container, and insert the text, not the container.
   - Dialog focus restore: `EntityFormDialog` restores focus to the previously focused element (line 74). That element is a bar button, which is unmounted if the bar hides when the selection clears. After the action, move focus explicitly to the result heading (above) rather than relying on restore.
   - After "Clear selection" or Esc-free flows, move focus to the heading, since the bar disappears with the focused button.
   - Colour must not be the only state: skipped reasons are text, and the selected row has the checked checkbox.

7. **Selection on filter change**
   - Keep selection in a pure reducer (`selectionReducer` with `toggle`, `selectAll(ids)`, `clear`, `prune(ids)`) in a `selection-state.ts`, unit-tested per the plan.
   - AC2: changing the filter clears the selection. Do it in the filter handler (`onFilter` wrapper that dispatches `clear` and then `setFilter`). Do not do it in an effect keyed on the filter alone, because that flashes a stale bar for one render.
   - Also `prune` selection to ids present after every `refresh` or `reload` (other actions, handoff confirmations, and the overdue banner's "show all" call `setFilter("overdue")` at `DevicesPage.tsx:261` and `filterAfterCreate` can change the filter, so route all of them through the same clear). Selecting an id not in view would send ids the user cannot see.
   - Clear also on action success, on retry or reload from error, and when the user's tier drops (not needed).
   - "Select all" on an empty list or while loading is a no-op.

## Risks
- `AssignDeviceFields` requires `device` (`AssignDeviceDialog.tsx:42`): reuse needs a small, test-safe change to a shared component (check `AssignDeviceDialog.test.tsx` and R4).
- `EntityFormDialog` has no destructive variant: adding a prop touches a shared kit file in `src/ui`, so keep it additive and default-off, with a `kit.test.tsx` case.
- A fixed bottom bar will collide with `HelpFab` (`z-30`, bottom-right) and the mobile bottom nav, and will cover the last rows (the ticket's own risk). Inline or sticky-top avoids it.
- Result names: the response carries ids and reasons, so names must come from the pre-reload `items`. Reloading first loses them (and a deleted device is gone).
- Truncated list (1000): "select all" may not equal the filter. The server cap is also 1000, so the UI must not allow more than that (it cannot, with the list cap).
- R7: `apiFetch` re-sends once on 401/403 (see CLAUDE.md). That is a server-side rule for SIM-128, but the UI must not auto-retry a bulk POST. Keep a single in-flight guard like `acting.current` (`DevicesPage.tsx:86,146`).
- Large skipped lists (up to 1000 rows) need the render cap, or the page lags.
- Export selected sends up to 1000 ids: check whether SIM-128 uses POST with a body or a GET with a query (URL length). Not decidable in this ticket.
- `DevicesPage.tsx` is already 470 lines. Put the bulk logic in a `useBulkDevices` hook and a `BulkBar` component, not inline in the page.

## Open questions
1. Is the bar inline (recommended) or sticky-top? Ming/UX to confirm. Fixed-bottom is not recommended.
2. Does the bulk API return per-device `{id, reason}` with stable reason codes (SIM-128)? The UI copy map needs the code list. Confirm names are not returned.
3. Export selected: the endpoint shape (POST ids vs query) and the filename, and does it skip invalid devices too (does it need a result summary)?
4. Should Take back and bulk Delete both use the `danger` submit, or Delete only? And should the single Delete dialog get the same style (follow-up)?
5. Should skipped devices remain selected after the reload so the Admin can retry, or clear everything? The AC says clear the selection (AC4), so default is clear.
6. Under `truncated`, is "Select all" allowed? Recommend yes with the explicit "shown" label.
