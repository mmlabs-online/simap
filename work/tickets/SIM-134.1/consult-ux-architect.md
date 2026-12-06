# SIM-134.1 consult — ux-architect

## Findings (SIM-134.1 consult, read-only)

**API (SIM-134, merged)** — routes exist under `/api/devices/mine/bulk/`: `return` `{ids, note?}`, `transfer` `{ids, toMemberId, note?}`, `placement` `{ids, seatId|null, role?}`. All return `BulkReport` with `action: "return"|"transfer"|"place"`. Plan 422s: `invalid_request`, `bulk_empty`, `bulk_too_many` (1000), `not_allowed`, `invalid_recipient`, `member_not_assignable`, `not_found`, `room_disabled`, `seat_not_yours`. Per-device skip codes include `handoff_pending`, `not_found`, `seat_has_primary`. Applies to every tier, including Manager/Admin callers, who act only on devices they hold.

**What SIM-128.1 gives (src/ui/devices/)**
- `device-selection.ts` (`toggleOne`, `toggleAll`, `headerState`, `visibleSelection`) is pure and reusable. It carries a `PlacementFilter` key, which the portal has no use for. Pass a constant filter, or drop that parameter.
- `BulkActionBar.tsx` is hard-wired to Assign / Take back / Delete / Export, so it is not reusable as is.
- `BulkResult.tsx` and `bulk-result.ts` (`bulkSummary`, `snapshotOf`, `settleBulk`) are generic over `BulkAction`. They are reusable, with the gaps listed below.
- `useBulkDevices.tsx` is the pattern: selection, `running` ref, `busy`, a frozen snapshot of ids, `runReport`, then `refreshAll`, clear the selection, and focus the result heading. It is gated on Admin and returns `{selection, bar, result, dialogs}`, and it carries Admin-only things such as export and assign. Copy the shape into a new `useBulkMine` and share the helpers. Do not parametrize the Admin hook.
- `DeviceTable.tsx` already has the `DeviceSelection` type and the `SelectAll` and `RowCheckbox` parts, but they are private to that file.

**Gaps that will bite if missed**
1. `bulk-api.ts` `isBulkReport` accepts only `assign|take_back|delete`. A holder report would come back as `internal`. Widen it to all six actions.
2. `devicesCopy.bulk.done` uses a `BULK_DONE[action]` map. Add return / transfer / place entries, and check whether `BULK_DONE` is typed as `Record<BulkAction, …>`.
3. `reasons` has no `seat_has_primary`, `seat_not_yours`, `room_disabled` or `invalid_recipient`. Unknown codes fall back to "Could not be changed." Add the missing ones. `not_found` currently says "it may have been deleted", which is wrong for holder bulk because another member's device and an unknown id both come back as `not_found`. Word it neutrally, for example "Not one of your devices any more."
4. `createBulkApi` has no holder methods, and those calls go to `/mine/bulk/*`. Add `mineReturn`, `mineTransfer` and `minePlace`. Its `REQUEST_REFUSALS` set (the "written: false" cases) needs `invalid_recipient`, `seat_not_yours`, `room_disabled` and `not_found`. Without them a failed 422 shows the "some devices may have changed" text.
5. Seat picker. `PlaceDeviceFields` and `ownSeats(d, seats, tier)` return every seat for Manager/Admin. The holder API accepts only seats the caller occupies (`seat_not_yours`), so tier-based filtering is wrong for bulk. Filter by `seat.occupant.id === my member id`. Check whether `useSession()` exposes a member id; if not, the caller's own occupied seats must come from elsewhere (see Open questions). `PlaceDeviceFields` is device-bound (current seat, lent hint, `hasPrimary` against `device.id`), so write a small bulk seat field. Reuse `usePlaceTargets`, `DialogSelect` and the radiogroup markup. Offer "In my inventory" as a radio that sends `seatId: null` with no role.
6. Role for bulk place. The API places "as secondary", and a second primary is skipped as `seat_has_primary`. The ticket says "seat and role", so offer both radios with a hint that primary applies only where the seat has none. Default is secondary.
7. Transfer dialog. `TransferDeviceFields` shows the single device's owner (`device.owner`), so it can't be reused directly. `MemberPickerFields`, `useMemberPicker`, `NoteField` and `selectedMember(state, selfId)` are reusable, and passing the caller's id as `occupantId` blocks self-transfer. Return needs a confirm with an optional note (`NoteField`); the API accepts a note.
8. `BulkAssignDialog` and `BulkConfirmDialog` give the `EntityFormDialog` pattern. Use `dismissible={!submitting}`, a frozen id list and an `error` prop.

**My devices screen specifics**
- `MyDevicesTable` is one table with `min-w-240` inside `overflow-x-auto`. It is not a stacked list like `DeviceTable`, and `MyDevicesTiles` are summary tiles only. At 390 px the user scrolls the table sideways. The checkbox column must come first and the select-all must be reachable. Making the checkbox cell `sticky left-0 bg-surface` (the name column too, if cheap) keeps it usable at 390 px.
- The table filters by query and type (`filterDevices`). "Select all" must select only the filtered `rows`, not all `devices`, and a hidden selected row should still count or be dropped. Use the `visibleSelection` approach: clear or intersect on filter change, and say so in the count. The load-more footer means `devices` may be a partial list. Reuse `selectAll(n, truncated)` with `hasMore`.
- Row actions already exist (`DeviceRowActions`, `useDeviceDetailActions`) and share `busyId`. While a bulk call is in flight, disable the row actions and checkboxes. Dialogs from `useDeviceDetailActions` render in `MyDevicesTab`, so the bulk dialogs go there too, next to `{dialogs}`.
- The notice `aria-live` region and the `headingRef` focus pattern are in `MyDevicesTab`. After the result, `refresh`, clear the selection and focus the result heading, as in `useBulkDevices`.
- `MyDevicesView` is pure and takes slots (`banner`, `incoming`). Add optional `bar` and `result` slots and a `selection` prop; pass them to `MyDevicesTable`. Bar and result go above the table card.
- `DeviceDto.pendingHandoff` is present, so pending devices can be identified client-side.

## Recommendations
1. Pending handoff (AC 3): keep these rows selectable and mark them with a visible "Pending" `Pill` plus an `aria-describedby` or sr-only text beside the name. The API skips them with `handoff_pending`. The result list then explains it, and the user's mental model ("I picked 5, 4 moved") matches the report. Not selectable would hide why the checkbox is dead. Add a hint in the dialog: "Devices with a pending transfer or return are skipped."
2. Extract the table's `SelectAll` and `RowCheckbox` into a shared file (for example `src/ui/devices/SelectionCheckbox.tsx`). Import it from both tables. Keep `DeviceTable.tsx` behavior unchanged and run its existing tests.
3. Build `MyBulkActionBar` as a separate component in `src/ui/portal/`. It shows "N selected", Return to inventory, Transfer, Place / move, and Clear. Use `flex-wrap`, `role="status"` on the count, and sticky bottom or top positioning only if simple; otherwise plain wrap is enough at 390 px (buttons `size="sm"`, `min-h-control`). Show it only when the selection is non-empty (AC 1).
4. Add `useBulkMine` in `src/ui/portal/` (or `devices/`) and wire it in `MyDevicesTab`. Dialogs: `BulkReturnDialog` (confirm and note), `BulkTransferDialog` (picker and note), `BulkPlaceDialog` (seat or "In my inventory", role). Reuse `BulkResult` unchanged, with the `done` and `reasons` copy fixed per findings 2 and 3.
5. Copy in `src/ui/copy/devices.ts` (`bulk`) for shared items and `portal.ts` for portal-specific strings (D36). English only.
6. Tests (R5):
   - Selection state, with select all limited to filtered rows.
   - Bar visibility and count.
   - Each dialog: validation (no recipient, no seat chosen), `seatId: null` without a role, role defaulting.
   - `bulk-api` for the three new methods and the widened `isBulkReport`.
   - `bulkSummary` with holder codes and the new reasons.
   - `MyDevicesTable` with a selection (header checkbox, indeterminate, pending marker).
   - Keyboard: checkbox toggle with Space, dialog focus. Follow the existing `*.test.tsx` style.
7. Do not touch the API or the single-device dialogs (out of scope, R4). Do not add any Admin gating; every tier sees the feature.
8. R1/R7: UI code only imports from `ui`/`lib`. API calls go through `apiFetch`, which re-sends once on 401/403. Holder bulk is already safe to re-send per SIM-134, and the UI "retry is safe" copy applies.

## Risks
- Double submit (`running` ref) and a stale snapshot: freeze the ids when the dialog opens, as the Admin hook does.
- A selection that includes ids hidden by the filter would act on devices the user can't see. Limit the selection to visible rows, or show the count of the actual ids sent.
- Seat list scale: `usePlaceTargets` is room-based with a `SEAT_LIMITS.list` truncation. A user with seats in several rooms must switch rooms; keep the room select. Truncation could hide the user's own seat in a big room. The "only my seats" filter is client-side, so a truncated list may omit it; show the truncated hint (`seatsTruncated`) as in the single dialog.
- Wide-table sticky checkbox column at 390 px: check the overlap with the horizontal scroll and the focus ring.
- `isBulkReport` widening is easy to forget and fails silently as a generic error.
- The Manager/Admin caller's `tier` must not drive seat filtering here (see rec 5 and finding 5); the server also forces effective tier `user`.

## Open questions
1. Does `useSession()` expose the caller's member id? It is needed for the "seats I occupy" filter and to block self-transfer in the picker. If not, is there an existing "my seats" source in the portal (My seat tab or a `/api/seats/mine`)? Prefer reusing it over listing rooms. Check `src/ui/session*` and the portal seat tab before planning.
2. Should bulk place offer the primary role, or secondary only? The ticket says "seat and role", the API supports both, and the plan assumes both.
3. Should "select all" cover only the loaded and filtered rows (recommended), with the truncated label when `hasMore`?
4. Should a pending-handoff device be selectable? I recommend yes (see rec 1); the plan must state the decision, per AC 3.
5. Note field for return: the API accepts `note`; include it in the dialog (recommended) or leave it out?

Key files: /home/user/simap/src/ui/portal/MyDevicesTable.tsx, MyDevicesView.tsx, MyDevicesTab.tsx; /home/user/simap/src/ui/devices/useBulkDevices.tsx, bulk-api.ts, bulk-result.ts, BulkDialogs.tsx, BulkResult.tsx, DeviceTable.tsx, device-selection.ts, PlaceDeviceDialog.tsx, usePlaceTargets.ts, TransferDeviceDialog.tsx; /home/user/simap/src/ui/copy/devices.ts (bulk at about L347-391); /home/user/simap/work/tickets/SIM-134/plan.md (L64-66).
