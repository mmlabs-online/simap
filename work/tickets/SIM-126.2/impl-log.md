## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `src/ui/devices/import-state.ts` (new) | Pure import state, steps and helpers (plan step 3) |
| `src/ui/devices/import-state.test.ts` (new) | R5 |
| `src/ui/devices/device-import-api.ts` (new) | API client for template, dry run, confirm (step 1) |
| `src/ui/devices/device-import-api.test.ts` (new) | R5 |
| `src/ui/devices/ImportDevicesDialog.tsx` (new) | Dialog: container, `ImportDevicesView`, `ImportDevicesBody`, `ImportIssuesTable` (step 4) |
| `src/ui/devices/ImportDevicesDialog.test.tsx` (new) | R5 |
| `src/ui/devices/DevicesView.tsx` | Optional `onImport` button (step 6) |
| `src/ui/devices/DevicesView.test.tsx` | AC 1 |
| `src/ui/devices/DevicesPage.tsx` | Gate, mount dialog, refresh + notice on done (step 6) |
| `src/ui/EntityFormDialog.tsx` | Additive `wide`, `submitDisabled`, `submitDescribedBy` (step 5) |
| `src/ui/kit.test.tsx` | Tests for the three new props and unchanged defaults |
| `src/ui/copy/devices.ts` | `importDevices` and `import` copy block (D36) |

### Tests added / changed
- import-state.test.ts: canImport, precheckFile, canConfirm, sortIssues, issueText, dryRunStep, confirmStep (201, import_invalid, import_busy, other refusals, whole-file), summaryNotice
- device-import-api.test.ts: template, dryRun/confirm body and content-type, shape validation, failure mapping
- ImportDevicesDialog.test.tsx: pick, preview table, severity styling, 200 cap, submit states, import_busy, escaped file name, done step
- DevicesView.test.tsx › Import devices button only when onImport is set
- kit.test.tsx › wide / submitDisabled / submitDescribedBy additive

### Checks (actual output summary)
- typecheck: exit 0
- format:check: All matched files use the correct format.
- check:layers: 1369 files, no violations
- test: Test Files 533 passed | 1 skipped; Tests 5344 passed | 7 skipped
- build: exit 0
- `rg dangerouslySetInnerHTML src/ui/devices`: no matches

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- The in-dialog done step relies on the page notice behind the modal being visible after close; not verified in a browser (no local run done).

### Scope self-check
- Could the diff be smaller? No; each piece is listed in the plan.
- Diff size: about 630 new product lines in 3 new files plus about 150 changed lines in existing files (over the A7 estimate of ~600 product lines, mainly copy and the issues table).
