# Implementation log — SIM-128.1

## Attempt 1

### Files touched
- New `src/ui/devices/`: `device-selection.ts`, `bulk-result.ts`, `bulk-api.ts` (+ tests), `BulkActionBar.tsx`, `BulkDialogs.tsx`, `BulkResult.tsx`, `useBulkDevices.tsx` (JSX, so `.tsx` instead of the planned `.ts`), tests for each component and `DeviceTable.test.tsx`. Required by plan.
- Modified: `DeviceTable.tsx` (optional `selection`), `DevicesView.tsx` (`selection`, `bulkBar`, `bulkResult`), `DevicesPage.tsx` (wiring), `AssignDeviceDialog.tsx` (`device` optional), `copy/devices.ts` (`devicesCopy.bulk`), `DevicesView.test.tsx`.

### Tests added
All listed in plan: selection, bulk-result, bulk-api, DeviceTable, DevicesView, BulkDialogs (confirm bodies only; the assign dialog uses hooks and is not statically rendered), BulkResult, plus a small BulkActionBar test.

### Check results
- format:check: pass
- typecheck + check:layers: pass (1407 files, no violations)
- test: 5440 passed, 7 skipped
- build: pass

### Out-of-plan files
None.

### Deviations
- `BulkResult` has no `retrySafe` prop: the retry-safe line is appended to the dialog error (where the written-error appears), the result panel only shows reports.
- `BulkCall` / `BulkRefresh` type aliases in `bulk-api.ts` because `no-literals.test.ts` flags `Promise`/`ReturnType` in components.
- Not run locally in a browser (no manual UI run).

### Follow-ups
- Destructive styling / initial focus on Cancel for single and bulk Delete.

### Scope self-check
Only plan files changed; no API/server/lib changes.
