## Attempt 1 — 2026-12-04

### Files touched
| File | Required because |
|---|---|
| `src/ui/devices/bulk-selection.ts` (+test) | AC 2 pure selection reducer and helpers |
| `src/ui/devices/bulk-result.ts` (+test) | AC 4, 5 `settleBulk`, `skipReason`, `exportNotice` |
| `src/ui/devices/devices-api.ts` (+test) | `bulkTakeBack`, `bulkDelete`, `bulkExport` client methods |
| `src/ui/copy/devices.ts` | D36 `bulk` copy section |
| `src/ui/devices/DeviceTable.tsx` | AC 1, 2 optional `selection` prop (table, card checkboxes) |
| `src/ui/devices/DevicesView.tsx` (+test) | AC 1, 2, 4 `selection`, `bulkBar`, `bulkResult` props |
| `src/ui/devices/BulkActionBar.tsx` (+test) | AC 2 bar |
| `src/ui/devices/BulkConfirmDialog.tsx` (+test) | AC 3 confirm dialog (take back, delete) |
| `src/ui/devices/BulkResultPanel.tsx` (+test) | AC 4 result panel |
| `src/ui/devices/useBulkActions.ts` | selection state, confirm/export flows, result, focus |
| `src/ui/devices/DevicesPage.tsx` | wire hook, gate on `canBulk`, `changeFilter` |
| `src/ui/screen-tokens.test.ts` | 3 new .tsx files added to `MIGRATED` |

### Tests added / changed
- bulk-selection.test.ts (7 tests), bulk-result.test.ts (9), devices-api.test.ts › "devices-api bulk" (3), DevicesView.test.tsx › "DevicesView bulk selection" (3), BulkActionBar.test.tsx (2), BulkConfirmDialog.test.tsx (1), BulkResultPanel.test.tsx (1).

### Checks (actual output summary)
- typecheck: `pnpm typecheck` exit 0; `pnpm check:layers`: "1407 files, no violations"
- format:check: "All matched files use the correct format."
- test: "Test Files 547 passed | 1 skipped (548); Tests 5439 passed | 7 skipped (5446)"
- build: `pnpm build` exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Slice 2 (SIM-128.2): bulk Assign.
- Small deviations from plan: `settleBulk(action, result, before)` takes the action explicitly (the report's `action` type includes `assign`); `copy.bulk.exporting` omitted (the bar's busy state also covers confirm submits, so an "Exporting" label would be wrong); added `copy.bulk.resultHeading` for the panel heading; the bar's `role="region"` sits on an inner div because `Card` takes no role prop. Confirm-path and export flows in `useBulkActions` are not unit-tested (no hook test infra; code-read only).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +900 lines including tests, 8 modified and 11 new files.
