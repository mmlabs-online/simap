## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `src/lib/devices/bulk.ts` (new) | Constants, report types and the pure `runBulk` driver. |
| `src/lib/devices/bulk.test.ts` (new) | Driver unit tests. |
| `src/lib/devices/rules.ts`, `rules.test.ts` | `canBulk` Admin gate and its test. |
| `src/lib/validate/device-bulk.ts`, `device-bulk.test.ts` (new) | Body validators (reuse `validateAssign`) and tests. |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | `bulk_empty`, `bulk_too_many` codes and English copy. |
| `src/server/devices/devices.ts` | Extracted `assignLocked` and `deleteLocked`; `assignDevice`/`deleteDevice` call them (behaviour unchanged). |
| `src/server/devices/handoffs.ts` | Extracted exported `takeBackLocked`; `takeBackOnce` calls it. |
| `src/server/devices/bulk.ts` (new) | `bulkAssign`, `bulkTakeBack`, `bulkDelete` service. |
| `src/server/devices/bulk.server.test.ts`, `bulk.db.test.ts` (new) | Service unit and DB tests. |
| `src/server/export/export.ts`, `export.db.test.ts` | `deviceSql(filter)` template, `exportSelectedDevices`, DB test. |
| `src/app/api/devices/bulk/{assign,take-back,delete,export}/route.ts` (new) | The four POST endpoints. |
| `src/app/api/devices/bulk/bulk-routes.test.ts` (new) | Route tests. |

### Tests added / changed
- `bulk.test.ts`, `device-bulk.test.ts`, `rules.test.ts` › canBulk, `bulk.server.test.ts`, `bulk.db.test.ts`, `bulk-routes.test.ts`, `export.db.test.ts` › exportSelectedDevices (all plan cases).
- Deviation: `bulk.db.test.ts` does not compare audit rows against the single path by running both; it asserts the single-path action names and meta fields directly. A pending handoff on an inventory device is inserted by SQL (a race-only state) to cover `handoff_pending` for assign and delete.

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0 (`tsc --noEmit`).
- check:layers: 1392 files, no violations.
- test: Test Files 541 passed | 1 skipped; Tests 5396 passed | 7 skipped.
- build: exit 0 (run before the last test-only edits).
- test:db: docker unavailable (no daemon), so a throwaway local Postgres 16 was started from /usr/lib/postgresql; Test Files 37 passed; Tests 587 passed (includes the new db tests).

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Single take-back route answers 403 to a Manager (`tier: "admin"`); align with R7 (422 `not_allowed`).
- Spec DEV-14 does not list the request/skip codes; add a spec note.
- SIM-128.1 UI needs copy for skip codes (`busy` etc.) and should state that a retry after a 500 is safe.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: roughly +1,150 / -130 lines including tests (about 450 production lines).
