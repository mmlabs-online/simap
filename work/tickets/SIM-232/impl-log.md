
## Attempt 1

### Files touched
- `src/lib/points/bulk-grant.ts` (new): constants, types, `isGrantableMember`, `classifyGrantTarget`, `planBulkGrant`, `chunk`. Required because: shared per-member rules as pure code.
- `src/lib/validate/points.ts`: `validateBulkGrantBody`. Required because: validator in `src/lib/validate/`.
- `src/server/points/ledger.ts`: `insertGrantLedgerRows`, `findLedgerRowsByRef`. Required because: set-based writes.
- `src/server/audit/write.ts`: `writeAuditMany`. Required because: one audit row per recipient, set-based.
- `src/server/points/bulk-grants.ts` (new): `bulkGrantPoints`, `readBulkGrantPreview`.
- `src/server/points/grants.ts`: single grant uses `classifyGrantTarget` (statuses and codes unchanged).
- `src/app/api/points/grants/bulk/route.ts` (new): POST and GET, Admin check first (422 `not_allowed`).

### Tests added
- `src/lib/points/bulk-grant.test.ts`, `src/lib/validate/points.test.ts` (validateBulkGrantBody), `src/app/api/points/grants/bulk/route.test.ts`, `src/server/points/bulk-grants.db.test.ts`.

### Check results
- `pnpm format:check`: all matched files use the correct format.
- `pnpm typecheck`: exit 0. `pnpm check:layers`: 2501 files, no violations.
- `pnpm test`: Test Files 989 passed | 1 skipped; Tests 10403 passed | 7 skipped.
- `pnpm test:db src/server/points/bulk-grants.db.test.ts src/server/points/grants.db.test.ts`: 2 files, 22 tests passed.
- 1,000-member `all` grant: 64 ms in one transaction, no statement timeout.
- `pnpm build` not run.

### Out-of-plan files
None.

### Follow-ups
- In `grantPoints` the prior-row lookup now also runs for a self grant (read only; result unchanged).

### Scope self-check
Only the plan's files changed; no migration; no High path touched.
