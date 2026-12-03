# Implementation log — SIM-106

## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| src/lib/seat-sets/types.ts | `bodyBytes` limit, create/patch/state types |
| src/lib/validate/map-item.ts | export `text` (name normalizer) |
| src/lib/validate/seat-sets.ts (new) | 400-layer validators, `nextSeatSet` (422 rules), `seatSetItemOk`, `mayBreakSeats` |
| src/lib/validate/seat-sets.test.ts (new) | unit tests |
| src/lib/api/error.ts | codes `seat_set_name_taken`, `seat_set_item_required`, `seat_set_item_invalid`, `seat_set_limit` |
| src/ui/copy/api.ts | one message per new code (compile-forced) |
| src/server/seat-sets/seat-sets.ts | export `COLS`, `Row`, `toDto`; list uses them |
| src/server/seat-sets/edit.ts (new) | `createSeatSet`, `updateSeatSet` |
| src/server/seat-sets/edit.test.ts (new) | mocked-pool unit tests |
| src/server/seat-sets/pg-error.ts (new) + test | constraint mapping to 409/422 |
| src/server/seat-sets/seat-sets-edit.db.test.ts (new) | DB tests |
| src/app/api/seat-sets/route.ts (new) | GET (user), POST (admin) |
| src/app/api/seat-sets/[id]/route.ts (new) | PATCH (admin) |
| src/app/api/seat-sets/seat-sets-routes.test.ts (new) | route tests |

Lock order (SIM-105 follow-up): `updateSeatSet` locks only the `seat_sets` row (`for update`, always, so concurrent seat inserts and the layout save's `for share` wait); seats are read without row locks (`count(distinct room_id)`, every seat of the set placed or not, scoped by org_id; seats with null set count for the default set).

### Tests added / changed
- validate/seat-sets.test.ts (create, patch, nextSeatSet, seatSetItemOk, mayBreakSeats), pg-error.test.ts, edit.test.ts (lock clause, 404, no-op, refusals write nothing, org scope, no seat row lock), seat-sets-routes.test.ts (401/403, D86 grant, 404/400/503, item_in_use body, no DELETE), seat-sets-edit.db.test.ts (create modes, name taken, 422s, in-use 409 with 2 rooms, allowed edits + audit, mode clearing, default set, other org 404, cap 200).
- DB test note: the library has a single desk item (`desk.single`), so a desk-change refusal is covered at unit level (`mayBreakSeats`); the DB test covers the mode change.

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0
- check:layers: 1323 files, no violations
- test: Test Files 513 passed | 1 skipped; Tests 5069 passed | 7 skipped
- build: exit 0
- test:db (local Postgres 16): Test Files 32 passed; Tests 513 passed

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- DB hardening of the default set: SIM-121 (Ming's answer).
- `item_in_use` copy in `src/ui/copy/api.ts` is about item size; SIM-107 needs its own seat-set message using `rooms`.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +1000 lines including tests; product code about 400.
