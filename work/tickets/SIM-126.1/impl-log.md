
## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261204090000_notification_device_import.sql` (new) | NTF-01 kind `device_import_assigned`, R2 (expand-only) |
| `db/migrations/README.md` | R2 entry with rollback note |
| `scripts/schema-check.mjs` | section 23 for the new kind |
| `src/lib/notifications/types.ts`, `build.ts` | kind, `count` payload, `deviceImportAssigned`, DTO allow-list |
| `src/lib/notifications/notifications.test.ts` | builder and DTO `count` tests |
| `src/ui/copy/notifications.ts`, `src/ui/notifications/notifications-state.ts`, `notifications-state.test.ts` | copy (forced by `satisfies`), link to My devices, link test |
| `src/lib/devices/import.ts` | `ImportCreateRow`, `ImportOutcome` |
| `src/lib/validate/device-import.ts`, `device-import.test.ts` | `finalizeImportRows` returns final rows (review follow-up); "final rows" tests |
| `src/server/devices/pg-error.ts`, `pg-error.test.ts` | `txTimeout` (D-3) |
| `src/server/devices/tx.ts` | `import_invalid` in `Refusal.code` |
| `src/server/devices/import.ts` | `prepareImport`, `confirmImport`, `IMPORT_TX_LIMITS`, constant bulk SQL |
| `src/server/devices/import-confirm.db.test.ts` (new) | DB tests for confirm |
| `src/app/api/devices/import/route.ts` (new) | `POST /api/devices/import` |
| `src/app/api/devices/import/import-routes.test.ts` | confirm route cases |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | `import_busy` code and copy |
| `work/tickets/SIM-126.1/impl-log.md` | this log |

### Tests added / changed
- device-import.test.ts: six "final rows" cases; D129 case also asserts nulled mac/serial.
- pg-error.test.ts: txTimeout; notifications.test.ts: builder, DTO count; notifications-state.test.ts: link.
- import-routes.test.ts: confirm 401, gate, content-type/size, 201, refusals pass-through, wrapped mark.
- import-confirm.db.test.ts: 12 cases listed in the plan (create, stored nulls, import_invalid, deactivated member, audit, DEV-11 history, notifications, unique race 409, parallel confirms, advisory lock 409, member lock 409, org isolation, 1,000 rows).
- schema-check section 23: three checks.

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0; check:layers: 1363 files, no violations
- test: 530 files passed | 1 skipped; Tests 5307 passed | 7 skipped
- build: exit 0
- test:db (throwaway local Postgres 16): Test Files 35 passed; Tests 566 passed
- schema:check: schema check ok (incl. 23 checks); migrate:smoke: ok

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- SIM-126.2: the page; disable the button while confirm runs and re-run the dry run on `import_invalid`.
- `parse.ts` doc comment nit (plan A8) still open.

### Scope self-check
- Could the diff be smaller? No; every file is in the plan.
- Diff size: about +525 / -32 lines before the new files (impl-log, migration, route, DB test).
