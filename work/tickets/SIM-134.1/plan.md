Status: READY

# Plan — SIM-134.1: My Portal → My devices: select many devices and run bulk actions

## Scope summary
- `docs/spec-v1.md` POR-03 (line 864): "Bulk on the member's own devices (D145): select several held devices, then
  Return to the org inventory, Transfer to one member (one optional note) or Place / move / back to my inventory at one
  seat the member occupies; each device follows its single action's rules; invalid ones are skipped with a reason
  (DEV-14 pattern)."
- `docs/spec-v1.md` DEV-14 (line 541): "Holders run their own bulk return / transfer / placement from My Portal (POR-03,
  D145)." DEV-14 pattern (line 545): "selects devices by row checkbox or 'select all' of the current filtered list; at
  most 1,000 devices per action"; (line 551-553) "skipped with a reason; the action applies to every other device. The
  response lists done and skipped devices (id, reason)."
- `work/decisions.md` D145 (line 152): holder bulk via `POST /api/devices/mine/bulk/{return,transfer,placement}`; every
  tier acts with the User rules; any non-held id is skipped `not_found`; a device already in place counts as done.
- Ticket scope: row checkboxes + "select all" in `MyDevicesTable`, a bulk bar with **Return to inventory**,
  **Transfer**, **Place / move** (seat picker limited to seats I occupy, plus "in my inventory"); confirm dialogs reusing
  the single-action fields (recipient + note for transfer; seat and role for place); result summary (done count,
  skipped with readable reasons; list refreshes; selection clears); copy in `src/ui/copy/` (D36); reuse SIM-128.1
  components where they fit. Out of scope: bulk extension, API changes.
- API contract used (merged, `work/tickets/SIM-134/plan.md` lines 62-68): return `{ids, note?}`, transfer
  `{ids, toMemberId, note?}`, placement `{ids, seatId|null, role?}` (role required with a seat; absent when null), all
  answer `BulkReport` with `action: "return"|"transfer"|"place"`. Whole-request 422s: `invalid_request`, `bulk_empty`,
  `bulk_too_many`, `not_allowed`, `invalid_recipient`, `member_not_assignable`, `not_found` (seat), `room_disabled`,
  `seat_not_yours`. Per-device skips: `not_found`, `handoff_pending`, `member_not_assignable`, `placement_changed`,
  `room_disabled`, `seat_not_yours`, `seat_has_primary`, `busy`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Every tier sees checkboxes and the bulk bar on My devices; the bar appears only when at least one device is selected and shows the count | No tier gate anywhere in `useMyBulkDevices` / `MyDevicesTab` (code read; contrast `useBulkDevices` `enabled`). `MyBulkBar.test.tsx` › "renders nothing at 0", "shows '<n> selected' and the three actions plus Clear"; `MyDevicesTable.test.tsx` › "with a selection: a checkbox column comes first with one labelled checkbox per row and a select-all header" |
| 2 | Each of the three actions calls the SIM-134 API with the selected ids and shows done / skipped with reasons | `bulk-api.test.ts` › "mineReturn / mineTransfer / minePlace POST JSON to /api/devices/mine/bulk/{return,transfer,placement}" and "isBulkReport accepts return / transfer / place"; `my-bulk.test.ts` › "afterBulk: a report becomes a summary with holder reasons"; `bulk-result.test.ts` › "bulkSummary uses a passed reasons map"; `BulkResult` unchanged (its tests stay green). Hook wiring (frozen ids from `begin()` passed to each call) checked by code read of `useMyBulkDevices.tsx` |
| 3 | Pending-handoff devices: **decision — visibly marked and still selectable**; the API skips them for return and transfer (`handoff_pending`), and placement applies to them as the single place action does | `MyDevicesTable.test.tsx` › "a pending-handoff row shows its pending chip next to the name and its checkbox is enabled"; `MyBulkDialogs.test.tsx` › "return and transfer bodies show the pending skip hint; the place fields do not"; `my-bulk.test.ts` › "MY_REASONS: handoff_pending reads 'Has a pending transfer, return or extension.'" |
| 4 | Works by keyboard (checkboxes, bar buttons, dialogs) and at 390 px width | Code read: native `<input type="checkbox">` with `aria-label` (`devicesCopy.bulk.selectOne`) via the exported `RowCheckbox` / `SelectAll`; bar uses `Button` (native buttons, `flex-wrap`); dialogs use `EntityFormDialog` (focus trap, Esc, `dismissible={!submitting}`); place dialog uses native radios in labelled `radiogroup`s; checkbox column is `sticky left-0 bg-surface`; bar wrapper is `sticky bottom-0`. `MyBulkDialogs.test.tsx` › "place fields: radios have a shared name inside a labelled radiogroup". Real 390 px / keyboard pass goes to Ming verification |
| 5 | Unit tests for the bar, the dialogs and the result summary | Tests listed below; `pnpm test` green |

Checks (R5): `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Ming verification after merge
- As a User holding several devices (one with a pending transfer): select 3, run each action; confirm the result card
  (done count, skipped device listed with "Has a pending transfer, return or extension." for return/transfer), the
  list refreshes and the selection clears. Check the recipient's bell (one `device_transfer_waiting` per device, A1 of
  SIM-134) and an Admin's bell for the returns.
- At 390 px width on a phone: the checkbox column stays visible while scrolling the table sideways, the bar stays
  reachable at the bottom while scrolling down, dialogs fit and scroll.
- Keyboard only: Tab to a row checkbox, Space toggles; Tab to the bar buttons; dialogs trap focus and Esc closes (not
  while submitting); focus lands on the result heading after a run.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/devices/bulk-api.ts` | `isBulkReport` (line 29): accept every `BulkAction` via a `BULK_ACTIONS: readonly BulkAction[]` list (`assign, take_back, delete, return, transfer, place`); add `mineReturn({ids, note})`, `mineTransfer({ids, toMemberId, note})`, `minePlace({ids, seatId, role?})` reusing `report()` (after line 68). Additive | Holder reports are otherwise rejected as `internal` (consult blocker) | No |
| `src/ui/devices/bulk-result.ts` | `skipReason(code, reasons = copy.reasons)` and `bulkSummary(report, snapshot, reasons = copy.reasons)` take an optional map (line 27, 29, 40); add `invalid_recipient`, `seat_not_yours`, `room_disabled`, `not_found` to `REQUEST_REFUSALS` (line 47) | Holder reason wording; whole-request holder refusals wrote nothing (no "may have changed" text) | No |
| `src/ui/devices/DeviceTable.tsx` | Add `export` to `SelectAll` (line 21) and `RowCheckbox` (line 47); no other change | Reuse the 20 px checkbox + label in the portal table | No |
| `src/ui/copy/devices.ts` | `BULK_DONE.return` → `"sent for return"`, `BULK_DONE.transfer` → `"sent for transfer"` (lines 9-10; unused by the Admin page) | "3 of 3 devices returned" would be false: both stay pending until confirmed | No |
| `src/ui/copy/portal.ts` | New `devices.bulk` block (after line 63): bar labels, dialog titles/submits/bodies with plurals, pending skip hint, place target strings, primary hint, seat-stale message, holder `reasons` map, `pendingMarker` not needed (reuse `devicesCopy.pending.*`) | D36 | No |
| `src/ui/portal/my-bulk.ts` (new) | Pure helpers: `visibleRows`, `keepRows`, `toggleId`, `toggleAllRows`, `toDeviceSelection`, `ownerIdOf`, `toBulkReturnBody`, `toBulkTransferBody`, `toBulkPlaceBody`, `MY_REASONS`, `afterBulk` | Pure logic first (planner rule 6), testable without a DOM | No |
| `src/ui/portal/my-bulk.test.ts` (new) | Unit tests | R5 | No |
| `src/ui/portal/MyBulkBar.tsx` (new) | Props-only bar: count (`role="status"`), Return to inventory, Transfer, Place / move, Clear; `null` at 0 | Admin `BulkActionBar` is hard-wired to its actions | No |
| `src/ui/portal/MyBulkBar.test.tsx` (new) | Static-markup tests | AC 1, 5 | No |
| `src/ui/portal/MyBulkDialogs.tsx` (new) | Props-only `BulkReturnBody`, `BulkTransferFields`, `BulkPlaceFields`; mounted-only-while-open `BulkReturnDialog`, `BulkTransferDialog`, `BulkPlaceDialog` on `EntityFormDialog` | Single-action fields are bound to one `DeviceDto` | No |
| `src/ui/portal/MyBulkDialogs.test.tsx` (new) | Static-markup tests of the three props-only parts | AC 3, 4, 5 | No |
| `src/ui/portal/useMyBulkDevices.tsx` (new) | Selection state, `running` ref, `begin()` snapshot, `run()`, result, dialogs; returns `{ selection, bar, result, dialogs }` | Copy of the `useBulkDevices` flow without Admin pieces | No |
| `src/ui/portal/MyDevicesTable.tsx` | Optional `selection?: MyDevicesSelection` prop; first column checkbox (`sticky left-0 bg-surface`), header `SelectAll` (sr-only label); `cols` +1; pending chip next to the name | AC 1, 3, 4 | No |
| `src/ui/portal/MyDevicesTable.test.tsx` | New cases (existing ones unchanged) | AC 1, 3, 5 | No |
| `src/ui/portal/MyDevicesView.tsx` | Optional `selection`, `bar`, `result` props; filter changes call `selection.onChange(keepRows(ids, visibleRows(...)))`; `result` before the tiles, `bar` after the table | Host the hook output; select-all/selection = filtered rows only | No |
| `src/ui/portal/MyDevicesView.test.tsx` | One new case for slot placement | R5 | No |
| `src/ui/portal/MyDevicesTab.tsx` | `bulkApi = createBulkApi(apiFetch)`, `resultRef`, `useMyBulkDevices(...)`, `refreshAll` (devices + badge), pass slots, render `{dialogs}{bulk.dialogs}` | Wiring | No |

No file matches a High path (`.claude/loop.config.md` → High paths). Risk tier: Medium (UI only).

## Data model / migration
None.

## API contract
None (consumes the SIM-134 endpoints unchanged).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/devices/bulk-api.test.ts` › "isBulkReport accepts return / transfer / place and still rejects an unknown action" | AC 2, consult blocker |
| `bulk-api.test.ts` › "mineReturn / mineTransfer / minePlace POST JSON to /api/devices/mine/bulk/{return,transfer,placement} with the given body" (placement with `seatId: null` sends no `role`) | AC 2 |
| `src/ui/devices/bulk-result.test.ts` › "settleBulk: invalid_recipient, seat_not_yours, room_disabled, not_found are written false" | Whole-request refusals |
| `bulk-result.test.ts` › "bulkSummary uses a passed reasons map; a code missing from it uses the generic reason" (existing default-map tests unchanged) | AC 2 |
| `src/ui/portal/my-bulk.test.ts` › "toggleId adds and removes one id" | Selection |
| `my-bulk.test.ts` › "toggleAllRows: none or some → every filtered row (hidden loaded devices not added); all → empty" | Select all = filtered rows |
| `my-bulk.test.ts` › "keepRows drops ids not in the rows (hidden by a filter or gone after refresh)" | No hidden device is submitted |
| `my-bulk.test.ts` › "visibleRows matches the table's filter, including a stale type key falling back to all types and a Vietnamese query 'máy' matching 'Máy trạm'" | Domain focus: diacritics |
| `my-bulk.test.ts` › "toDeviceSelection: header none/some/all against the rows; label 'Select all N shown' when truncated; disabled passes through" | AC 1 |
| `my-bulk.test.ts` › "ownerIdOf returns the owner id of a selected device; null when none has an owner" | Self excluded from the picker |
| `my-bulk.test.ts` › "toBulkReturnBody: blank note → null, 501 chars invalid with the note message" | Return dialog validation |
| `my-bulk.test.ts` › "toBulkTransferBody: no recipient → invalid pickerNone; recipient + note → {toMemberId, note}" | Transfer dialog validation |
| `my-bulk.test.ts` › "toBulkPlaceBody: no choice → invalid pickTarget; inventory → {seatId: null} with no role; seat → {seatId, role} (secondary default, primary kept)" | Place dialog validation |
| `my-bulk.test.ts` › "afterBulk: a report becomes a summary with holder reasons (not_found 'No longer one of your devices.', seat_has_primary, handoff_pending) and tone" | AC 2, 3 |
| `my-bulk.test.ts` › "afterBulk: written false → message only, no refresh; written true (internal/unavailable) → message + retrySafe and refresh" | Error handling |
| `my-bulk.test.ts` › "afterBulk: member_not_assignable → reloadMembers; place seat_not_yours / room_disabled / not_found → reloadSeats, not_found shows the seat-stale message" | Stale pickers |
| `src/ui/portal/MyBulkBar.test.tsx` › "renders nothing at 0" | AC 1 |
| `MyBulkBar.test.tsx` › "shows '3 selected', Return to inventory, Transfer, Place / move and Clear; all disabled while busy" | AC 1, 4 |
| `src/ui/portal/MyBulkDialogs.test.tsx` › "BulkReturnBody: count, Note for the Admin field, the confirm-next text and the pending skip hint" | Dialogs, AC 3 |
| `MyBulkDialogs.test.tsx` › "BulkTransferFields: Transfer to radiogroup with the caller disabled as current owner, note field, pending skip hint, next text before and after a recipient" | Dialogs, AC 3 |
| `MyBulkDialogs.test.tsx` › "BulkPlaceFields: 'In my inventory' radio plus one radio per own seat ('R1 · S-1', '(Has a primary device)'), all in one labelled radiogroup; no role group until a seat is chosen; role group with Secondary checked and the primary hint once a seat is chosen; no pending skip hint" | Dialogs, AC 3, 4 |
| `MyBulkDialogs.test.tsx` › "BulkPlaceFields: loading text; error with Try again; no seats → the inventory option and the no-seat hint" | Dialog states |
| `src/ui/portal/MyDevicesTable.test.tsx` › "without a selection: no checkbox (unchanged)" | Regression |
| `MyDevicesTable.test.tsx` › "with a selection: a checkbox column comes first with one labelled checkbox per row and a select-all header; empty-match row spans 9 columns with actions" | AC 1 |
| `MyDevicesTable.test.tsx` › "selected rows are checked; select-all header is checked when every filtered row is selected; label says 'shown' when hasMore" | AC 1 |
| `MyDevicesTable.test.tsx` › "a pending-handoff row shows its pending chip next to the name and its checkbox is enabled; disabled only while busy" | AC 3 |
| `src/ui/portal/MyDevicesView.test.tsx` › "renders the result slot before the tiles and the bar slot after the table" | Layout |

Test style: `renderToStaticMarkup` + pure functions, as `BulkActionBar.test.tsx`, `BulkDialogs.test.tsx`,
`TransferDeviceDialog.test.tsx` (the repo has no testing-library; do not add one).

## Approach
1. **Shared, additive (SIM-128.1 files).**
   - `bulk-api.ts`: `const BULK_ACTIONS: readonly BulkAction[] = ["assign","take_back","delete","return","transfer","place"]`;
     `isBulkReport` checks `BULK_ACTIONS.includes(b.action as BulkAction)`. Add
     `mineReturn: (a: { ids: string[]; note: string | null }) => report("/api/devices/mine/bulk/return", a)`,
     `mineTransfer: (a: { ids: string[]; toMemberId: string; note: string | null }) => report(".../transfer", a)`,
     `minePlace: (a: { ids: string[]; seatId: string | null; role?: DeviceRole }) => report(".../placement", a)`
     (`seatId: null` → send no `role` key).
   - `bulk-result.ts`: optional `reasons: Record<string, string> = copy.reasons` on `skipReason` and `bulkSummary`
     (thread through line 40); extend `REQUEST_REFUSALS`. The Admin hook passes nothing, so its behaviour is
     unchanged. `not_found` in `REQUEST_REFUSALS` only affects the error branch (whole-request 422); per-device
     `not_found` arrives inside a 200 report.
   - `DeviceTable.tsx`: `export function SelectAll` / `export function RowCheckbox`.
   - `copy/devices.ts`: `BULK_DONE.return = "sent for return"`, `BULK_DONE.transfer = "sent for transfer"` (only
     SIM-134.1 renders these; `place: "placed"` stays).
2. **Copy** `portalCopy.devices.bulk` (English, plural-aware; implementer may polish wording):
   `returnAction: "Return to inventory"`, `transferAction: "Transfer"`, `placeAction: "Place / move"`;
   `returnTitle(n)` "Return N device(s) to inventory?", `returnSubmit(n)` "Return N device(s)", `returnBody(n)`
   "N selected device(s) go back to the org inventory once an Admin confirms. Until then they stay with you and keep
   their seats."; `transferTitle(n)` "Transfer N device(s)", `transferSubmit(n)` "Send N transfer(s)",
   `transferNextBefore` "The recipient must confirm each device. Until then they stay with you, marked 'Transfer
   pending'.", `transferNextAfter(name)` "<name> must confirm each device. After they confirm, the devices go into
   their inventory, not placed on a seat."; `pendingSkip` "Devices with a pending transfer, return or extension are
   skipped and listed afterwards."; `placeTitle(n)` "Place or move N device(s)", `placeSubmit(n)` "Place N
   device(s)", `target` "Where", `seatOption(room, code)` `${room} · ${code}`, `noSeats` "You don't occupy a seat. You
   can still put the devices in your inventory.", `pickTarget` "Choose a seat or In my inventory.", `primaryHint` "A
   seat has one primary device. Devices that would be a second primary are skipped.", `seatStale` "That seat is no
   longer available. Your seats are reloaded."; `reasons` { `not_found`: "No longer one of your devices.",
   `handoff_pending`: "Has a pending transfer, return or extension.", `seat_has_primary`: "The seat already has a
   primary device.", `seat_not_yours`: "You no longer occupy that seat.", `room_disabled`: "The room is disabled.",
   `member_not_assignable`: "The recipient can no longer receive devices." }. Reuse existing strings for the rest
   (`devicesCopy.bulk.selected/selectAll/selectOne/clear/retrySafe`, `devicesCopy.giveBack.note/noteHint`,
   `devicesCopy.transfer.note/noteHint/recipients/ownerSuffix/expiryHint`, `devicesCopy.place.role/seatsLoading/
   seatsError/hasPrimary`, `devicesCopy.roles`, `portalCopy.devices.inMyInventory`, `devicesCopy.retry`).
3. **Pure helpers** `src/ui/portal/my-bulk.ts` (imports `@/lib/**`, `../devices/*`, `../copy/*`, `../seats/*` only):
   - `visibleRows(devices, query, typeKey)` = `filterDevices(devices, query, effectiveType(typeSummary(devices), typeKey))`
     (same as `MyDevicesTable` lines 65-67; the table switches to it).
   - `keepRows(ids, rows): Set<string>`; `toggleId(visible, id)`; `toggleAllRows(visible, rows)` (reuse
     `headerState` from `../devices/device-selection`: `"all"` → empty, else every row id).
   - `export type MyDevicesSelection = { ids: ReadonlySet<string>; disabled: boolean; truncated: boolean; onChange: (ids: ReadonlySet<string>) => void }`;
     `toDeviceSelection(sel, rows): DeviceSelection` → `{ ids: visible, header: headerState(visible, rows),
     selectAllLabel: devicesCopy.bulk.selectAll(rows.length, sel.truncated), disabled, onToggle, onToggleAll }` with
     `visible = keepRows(sel.ids, rows)`.
   - `ownerIdOf(items, ids)`: first selected device's `owner?.id` (every My devices row is held by the caller, so this
     is the caller's member id; `useSession` has none, `src/lib/session.ts` line 4).
   - `toBulkReturnBody(note)` via `toReturnBody({ note })` → `{ kind: "ok", note } | invalid`;
     `toBulkTransferBody(note, memberId)` via `toTransferBody` → `{ toMemberId, note }`;
     `toBulkPlaceBody(target: string | null | undefined, role)` (`undefined` = nothing chosen).
   - `MY_REASONS = { ...devicesCopy.bulk.reasons, ...portalCopy.devices.bulk.reasons }`.
   - `afterBulk(result, snapshot, action)` → `{ kind: "report"; summary }` (`bulkSummary(report, snapshot, MY_REASONS)`)
     or `{ kind: "error"; message; refresh: written; reloadMembers; reloadSeats }`; message = `written ? msg + " " +
     retrySafe : msg`; for `action === "place"` and code `not_found` the message is `seatStale`; `reloadSeats` for
     place + `seat_not_yours|room_disabled|not_found`.
4. **`MyBulkBar.tsx`**: same structure as `BulkActionBar` (Card, `flex flex-wrap items-center gap-2 p-3`, `role="status"`
   count, tonal `size="sm"` buttons, text Clear), returns `null` when `count === 0`.
5. **`MyBulkDialogs.tsx`** (`"use client"`):
   - `BulkReturnBody({ count, note, onNote })`: `returnBody(count)`, `NoteField` (giveBack labels), `pendingSkip`.
     `BulkReturnDialog({ count, submitting, error, onClose, onSubmit(note) })` validates with `toBulkReturnBody`.
   - `BulkTransferFields({ picker, selfId, note, recipientName, onNote })`: `MemberPickerFields` with
     `occupantId={selfId}`, `occupantLabel={devicesCopy.transfer.ownerSuffix}`, `listLabel={devicesCopy.transfer.recipients}`;
     `NoteField`; `expiryHint`; `pendingSkip`; next text. `BulkTransferDialog({ count, selfId, seatsApi, reloadToken,
     ... })` uses `useMemberPicker(seatsApi.activeMembers, reloadToken)` and `selectedMember(picker.state, selfId)` (as
     `TransferInner`, lines 99-107).
   - `BulkPlaceFields({ seats: { status, seats, onRetry }, target, role, count, onTarget, onRole })`: one
     `role="radiogroup"` `aria-label={target}` with the "In my inventory" radio first then one radio per seat
     (`seatOption(roomCode, code)`, `(hasPrimary)` when `s.devices.some(d => d.role === "primary")`); markup/classes
     copied from `PlaceDeviceFields` lines 114-143 (`min-h-control`, `size-5`, shared `name`); loading / error+retry
     / `noSeats` states; role radiogroup (`secondary`, `primary`) only when a seat is chosen, plus `primaryHint`.
     `BulkPlaceDialog({ count, apiFetch, seatsApi, reloadToken, ... })` loads seats with `useMySeats(apiFetch,
     seatsApi)` (the caller's own seats, `src/ui/portal/my-seats.ts` `loadMySeats`), reloads when `reloadToken`
     changes (> 0); a chosen seat no longer in the list counts as no choice; changing target resets role to
     `secondary`.
   - All three: `EntityFormDialog open`, `dismissible={!submitting}`, `error={formError ?? error}`, titles/submits with
     the frozen count.
6. **`useMyBulkDevices.tsx`** — copy the flow of `useBulkDevices.tsx` (lines 60-185) minus `enabled`, filter, export
   and notice: state `ids: ReadonlySet<string>`, `busy`, `running` ref, `open: "return"|"transfer"|"place"|null`,
   `error`, `reloadToken`, `snapshot`, `summary`. `selected = keepRows(ids, items)` each render. `selection` only when
   `status === "ready" && items.length > 0`: `{ ids: selected, disabled: busy, truncated, onChange: setIds }`.
   `begin(dialog)`: clear summary/error, `setSnapshot(snapshotOf(items, selected))`, open. `run(call, action)`:
   running guard, `afterBulk`; report → close, set summary, `await refreshAll()`, clear ids, focus `resultRef`; error →
   set message, bump `reloadToken` on `reloadMembers || reloadSeats`, `void refreshAll()` when `refresh`. Calls use
   `frozen = [...snapshot.keys()]`. `bar` = `MyBulkBar` (Clear → empty ids + focus `headingRef`); `result` =
   `BulkResult` with `headingRef={resultRef}` and Dismiss → focus `headingRef`; `dialogs` per `open` (transfer gets
   `selfId = ownerIdOf(items, new Set(frozen))`).
7. **Table / view / tab.**
   - `MyDevicesTable`: `rows = visibleRows(...)`; `const sel = selection && toDeviceSelection(selection, rows)`;
     `cols = 7 + (showActions ? 1 : 0) + (sel ? 1 : 0)`; when `sel`, a first `<th>` with `<SelectAll selection={sel}
     visibleLabel={false} />` and a first `<td>` with `<RowCheckbox device={d} selection={sel} />`, both
     `sticky left-0 z-10 bg-surface`; in the name cell append `{pendingText(d) && <Pill dot tone="warning"
     label={pendingText(d)!.chip} />}` (`pendingText` from `../devices/devices-state`). The checkbox is never disabled
     for a pending row (only `sel.disabled`).
   - `MyDevicesView`: new optional props `selection?: MyDevicesSelection`, `bar?: ReactNode`, `result?: ReactNode`.
     Wrap `onQueryChange` / `onTypeChange` / `onClear` so the new filter also calls
     `selection?.onChange(keepRows(selection.ids, visibleRows(devices, q, t)))`. Render `{result}` right after
     `{incoming}` and `{bar && <div className="sticky bottom-0 z-20 pb-2">{bar}</div>}` right after `MyDevicesTable`.
   - `MyDevicesTab`: `bulkApi = useMemo(() => createBulkApi(apiFetch), [apiFetch])`, `resultRef`,
     `refreshAll = () => Promise.all([myDevices.refresh(), api.handoffCount().then(c => { if (c.ok) setBadge(c.value); })])`
     (a return by a Manager+ holder can add to their own work badge), `bulk = useMyBulkDevices({ items: myDevices.items,
     status: myDevices.status, truncated: myDevices.nextCursor !== null, api: bulkApi, apiFetch, seatsApi, refreshAll,
     headingRef, resultRef })`; pass `selection`, `bar`, `result`; render `{dialogs}{bulk.dialogs}`.
8. Run the checks.

Rules: **R1** — every new file is under `src/ui/**` and imports only `ui` and `@/lib/**`; `pnpm check:layers`.
**R3** — no config. **R4** — no API, single-dialog or Admin-page behaviour change; shared edits are additive (the two
`BULK_DONE` values are used only by this ticket). **R5** — tests above. **R6/R7** — server-side, unchanged; the UI
treats a 401/403 only through `apiFetch` (holder bulk is safe to re-send per SIM-134). **D36** — all copy in
`src/ui/copy/`.

## Specialist input used
`consult-frontend-developer.md`:
- Adopted: `isBulkReport` widening + three holder methods; `REQUEST_REFUSALS` additions; holder reason map merged over
  the shared one via an optional `reasons` parameter (not by changing the shared `not_found` text); export `SelectAll` /
  `RowCheckbox`; portal-local hook copying `useBulkDevices`; portal `MyBulkBar` (no generalisation of the Admin bar);
  `BulkResult` unchanged; frozen ids at `begin()`; `useMySeats` as the seat source (no room select); radiogroup markup
  from `PlaceDeviceFields`; Secondary default with a primary hint; result above the table, outside the `aria-live`
  notice; pending rows selectable (rec 1).
- Adapted: selection stored as a `Set<string>` intersected with loaded items, narrowed to the filtered rows on every
  filter change, instead of a `rows ∩ selected` computed in the table only — the hook (bar count, submitted ids) and
  the table then agree.
- Adapted: own member id from `ownerIdOf` (every row's owner is the caller) instead of `useSession` (has no member id)
  or an extra `/api/me` call.
- Rejected: testing-library hook tests — not in the repo; the flow is made pure (`afterBulk`, helpers) and tested.
- Rejected: `incoming.refresh()` after bulk — bulk creates nothing incoming for the caller; badge refresh kept.
- Not needed: pending `Pill` "beside the name" is added, but `OwnerLabel` already shows it in the owner column too.

`consult-ux-architect.md`:
- Adopted: sticky checkbox column at 390 px; selection limited to visible rows; `selectAll(n, truncated)` label;
  "In my inventory" radio sending `seatId: null` without role; pending skip hint in dialogs; return note field
  (parity with `ReturnDeviceDialog`, which has `NoteField`, lines 33); disable checkboxes while busy; no Admin gating.
- Adapted: pending skip hint only for return and transfer — placement is not blocked by a pending handoff
  (`src/server/devices/devices.ts` line 112 `canPlace` has no pending check; SIM-134 place skip codes have no
  `handoff_pending`).
- Rejected: `usePlaceTargets` + room select filtered by occupant — the caller's own seats come directly from
  `useMySeats`, which avoids the room-list truncation risk the consult raised.
- Rejected: shared `SelectionCheckbox.tsx` extraction — exporting the two existing functions is smaller.

## Assumptions
- **A1 Pending-handoff rows (AC 3):** selectable, marked with the existing pending chip (`pendingText`) next to the
  name (also still in the owner column). Return and transfer skip them (`handoff_pending`, shown as "Has a pending
  transfer, return or extension."); placement applies to them, exactly as the single place action allows.
- **A2 Primary role in bulk place:** offered, Secondary default, with `primaryHint`; a second primary comes back
  skipped `seat_has_primary`.
- **A3 Return dialog note:** included (parity with the single `ReturnDeviceDialog`, which has the note field), optional.
- **A4 Select all:** the filtered loaded rows only; label "Select all N shown" when more pages exist. A filter change
  drops selected ids that are no longer shown; a refresh drops ids no longer listed. Client-side no 1,000 cap: a
  larger selection is answered by the API's `bulk_too_many` message.
- **A5 Portal-local bar and dialogs**, shared `BulkResult`, `bulk-api`, `bulk-result`, `device-selection.headerState`,
  `SelectAll`, `RowCheckbox`. Shared edits are additive; existing SIM-128.1 tests must stay green unchanged.
- **A6 Seat source:** the caller's own seats via `useMySeats` / `loadMySeats` (`/api/me` → member → seats), loaded when
  the place dialog opens (not on tab load).
- **A7 Bar placement:** after the table card, `sticky bottom-0`, so it stays reachable while scrolling a long list at
  390 px (the Admin page puts it above; the portal table is long and scrolls). Result card above the tiles.
- **A8 Refresh:** `myDevices.refresh()` reloads page 1 only, so extra pages loaded via Load more disappear after a bulk
  action — same as single actions today; accepted.
- **A9 Done wording:** `BULK_DONE` return/transfer become "sent for return" / "sent for transfer" because both stay
  pending until confirmed.
- **A10 Hotspots:** no other open ticket (IN_PROGRESS / REVIEW / DONE: SIM-132, chat only) edits these files.
- **A11 Size:** about 550 product lines (copy ~50, shared ~35, helpers ~100, bar ~35, dialogs ~190, hook ~120, table/
  view/tab ~60) plus tests. Above the ~400 guide, but the three actions share one hook, bar and result and AC 2 needs
  all three; kept as one cycle (see Split proposal).

## Blocking questions
None.

## Split proposal
None. Fallback if review finds the diff too large: slice 1 = selection, bar, Return and Transfer (with result);
slice 2 = Place / move dialog.
