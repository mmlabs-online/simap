## Attempt 1 — 2026-12-06

### Files touched
| File | Required because |
|---|---|
| src/server/devices/handoffs.ts | Extracted `startTransferLocked` / `startReturnLocked`; single actions wrap them (query order unchanged) |
| src/server/devices/devices.ts | Extracted `placeDeviceLocked` with `expectFirstRead`; `placeDevice` wraps it |
| src/server/devices/bulk.ts | `bulkReturn`, `bulkTransfer`, `bulkPlace` (effective tier "user") |
| src/lib/devices/bulk.ts | `BulkAction` += return / transfer / place |
| src/lib/validate/device-bulk.ts | `validateBulkReturn` / `validateBulkTransfer` / `validateBulkPlace` |
| src/app/api/devices/mine/bulk/{return,transfer,placement}/route.ts | New POST routes |
| src/app/api/devices/mine/bulk/mine-bulk-routes.test.ts, src/lib/validate/device-bulk.test.ts, src/server/devices/bulk.server.test.ts, src/server/devices/bulk.db.test.ts | Tests (R5) |
| docs/spec-v1.md, work/decisions.md | POR-03 bullet, DEV-14 cross-reference, change-log row, D145 |

### Tests added / changed
- device-bulk.test.ts › four "holder bulk validators" cases
- bulk.server.test.ts › tier user + actor sub; no member row; transfer recipient checks; stop on member_not_assignable; place seat checks; placement_changed retry
- bulk.db.test.ts › holder return (mixed, Manager caller, other org), holder transfer (mixed, to self / inactive), holder place (mixed + seat_has_primary, 422 seat checks, unplace, Manager caller)
- mine-bulk-routes.test.ts › 3 route cases

### Checks (actual output summary)
- typecheck: exit 0 (next typegen + tsc)
- check:layers: "1515 files, no violations"
- format:check: "All matched files use the correct format."
- test: exit 0
- build: exit 0
- test:db (DATABASE_URL local, 55432): Test Files 43 passed (43), Tests 676 passed (676), incl. unchanged handoffs/devices DB tests

### Out-of-plan files
- src/ui/copy/devices.ts — `copy.done` took the old 3-value action union; widening `BulkAction` broke typecheck. Replaced with a `Record<BulkAction, string>` label map (new labels returned / transferred / placed). No behaviour change for existing actions.

### Follow-ups (noticed, not done)
- `src/ui/devices/bulk-api.ts` line 29 still accepts only the three Admin actions in its response guard; SIM-134.1 must extend it.

### Scope self-check
- Could the diff be smaller? No; refactor is mostly moved lines.
- Diff size: see `git show --stat`.
