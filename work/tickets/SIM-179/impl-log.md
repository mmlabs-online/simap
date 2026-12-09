## Attempt 1 — 2026-12-09

Slice 1 only (schema + server module); routes and `/api/me` are SIM-179.1 and were not touched.

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261209150000_announcements.sql` | Two tables, index, append-only guard (R2, expand-only). |
| `db/migrations/README.md` | One bullet for the migration (repo convention). |
| `scripts/schema-check.mjs` | "1 later run applies announcements" + section 35. |
| `src/lib/announcements/types.ts` | Shared DTOs and limits. |
| `src/lib/validate/announcement.ts` | Publish validator and history-query parser. |
| `src/lib/validate/announcement.test.ts` | Validator unit tests. |
| `src/server/announcements/announcements.ts` | publish, withdraw, close, current, history. |
| `src/server/announcements/announcements.db.test.ts` | DB integration tests. |

### Tests added / changed
- `src/lib/validate/announcement.test.ts` (9 tests): validator cases and history query parser, as listed in the plan.
- `src/server/announcements/announcements.db.test.ts` (21 tests): constraints, append-only guard, publish/replay/concurrency, withdraw rules, close, R6 cross-org 404, audit rows, history counts and keyset paging.
- `scripts/schema-check.mjs` section 35 (12 checks).

### Checks (actual output summary)
Local Postgres 16 started from the system cluster (`pg_ctlcluster 16 main start`), role/db `simap` created locally.
- migrate: applied `20261209150000_announcements`
- schema:check: exit 0, 378 pass, no FAIL
- test:db: Test Files 60 passed (60), Tests 906 passed (906)
- migrate:smoke: `migrate smoke ok`
- format:check: All matched files use the correct format.
- typecheck: exit 0
- check:layers: 1924 files, no violations
- test: Test Files 758 passed | 1 skipped; Tests 7724 passed | 7 skipped
- build: exit 0

### Out-of-plan files
None.

### Deviations from the plan (small, flagged)
- Withdraw locks the row with `for no key update`, not `for update`: `for update` would block concurrent closes (KEY SHARE), which the README bullet says do not conflict.
- `truncate announcements` alone fails with 0A000 (FK from dismissals) before the trigger runs; schema-check and the DB test truncate both tables together to reach the guard (55000). The trigger is still the guard for that statement.
- Added `AnnouncementHistoryQuery` to `src/lib/announcements/types.ts` (parser output type, needed by lib and server).

### Follow-ups (noticed, not done)
- SIM-179.1: routes and `/api/me` per plan.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: ~+1,200 lines across 8 files (about 380 product code, 530 tests, 190 schema-check/README/migration).
