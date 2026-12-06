# Impl log — SIM-134.1

## Attempt 1

### Files touched
- `src/ui/devices/bulk-api.ts`: BULK_ACTIONS in `isBulkReport`; `mineReturn/mineTransfer/minePlace` (required: holder reports otherwise rejected).
- `src/ui/devices/bulk-result.ts`: optional `reasons` map; extra whole-request refusals.
- `src/ui/devices/DeviceTable.tsx`: export `SelectAll`, `RowCheckbox`.
- `src/ui/copy/devices.ts`: `BULK_DONE.return/transfer` wording.
- `src/ui/copy/portal.ts`: `devices.bulk` copy (D36).
- `src/ui/portal/my-bulk.ts`, `MyBulkBar.tsx`, `MyBulkDialogs.tsx`, `useMyBulkDevices.tsx` (new).
- `src/ui/portal/MyDevicesTable.tsx`, `MyDevicesView.tsx`, `MyDevicesTab.tsx`: checkbox column, pending chip, slots, wiring.

### Tests added
- `bulk-api.test.ts`, `bulk-result.test.ts` (new cases); `my-bulk.test.ts`, `MyBulkBar.test.tsx`, `MyBulkDialogs.test.tsx` (new); `MyDevicesTable.test.tsx`, `MyDevicesView.test.tsx` (new cases).

### Check results
- `pnpm format:check`: All matched files use the correct format.
- `pnpm typecheck && pnpm check:layers`: types OK; "check-layers: 1522 files, no violations".
- `pnpm test`: Test Files 598 passed | 1 skipped; Tests 6024 passed | 7 skipped.
- `pnpm build`: exit 0.

### Out-of-plan files
None.

### Follow-ups
- Pending-handoff skip hint text and the `MyBulkDialogs` hook-driven dialogs (`BulkReturnDialog` etc.) have no DOM tests (repo has no testing-library); the props-only parts are covered.

### Scope self-check
Only plan files touched; no API or Admin-page behaviour change.
