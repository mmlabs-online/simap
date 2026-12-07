# Implementation log — GAME-030

## Attempt 1

### Files touched
| File | Required because |
|---|---|
| `src/lib/api/error.ts` | New codes `position_invalid`, `too_many_moves` |
| `src/ui/copy/api.ts` | `apiErrorMessage` covers every code |
| `src/lib/validate/position.ts` + `.test.ts` (new) | Strict body parser |
| `src/lib/realtime/position-rate.ts` + `.test.ts` (new) | OQ-125 limits and pure decider |
| `src/lib/realtime/positions.ts` (new) | Response DTO types |
| `src/server/realtime/positions.ts` + `positions.test.ts` (new) | In-memory store, limiter, grid cache, singleton |
| `src/server/realtime/hub.ts` + `hub.test.ts` | Additive `callerStreams` / closedAt (60 s rule) |
| `src/server/positions/positions.ts` (new) | Service: checks, grid, validation, lazy filter |
| `src/server/positions/positions.unit.test.ts` (new) | Service tests with fake db/clock |
| `src/server/positions/positions.db.test.ts` (new) | Real-DB tests |
| `src/app/api/rooms/[id]/position/route.ts` + `route.test.ts` (new) | POST own position |
| `src/app/api/rooms/[id]/positions/route.ts` + `route.test.ts` (new) | GET room positions |
| `work/tickets/GAME-030/impl-log.md` | This log |

### Tests added
Validator, rate decider, store/limiter/grid cache, hub callerStreams (4 cases), service unit (13), both routes, DB suite (7 cases).

### Check results
- `pnpm format:check`: all matched files use the correct format
- `pnpm typecheck`: clean
- `pnpm check:layers`: 1643 files, no violations
- `pnpm test`: 6729 passed | 7 skipped
- `pnpm build`: exit 0
- `pnpm test:db`: 715 passed (local throwaway Postgres). First run failed 3 DB tests from fixture errors only (checkout/disabled pair constraints; fixed in tests, no product change).

### Out-of-plan files
None.

### Follow-ups
- `listRoomPositions` takes an extra `sub` argument (plan signature omitted it; `getRoomLayout` needs it for the uuid cast).
- `positions.unit.test.ts` mocks `@/server/layout/layout`.
- Record the single-instance decision (plan question 3) in `work/decisions.md` (orchestrator).
- GAME-031 should treat `hub.callerStreams` as done.

### Scope self-check
No migration, no `writeAudit`, no `console.*`, no `src/server/http/**`, no env names, no file with `auth`/`config` in its name. Layout save clears only invalid positions (spec), per plan.

## Attempt 2 (REWORK) — 2026-12-07

Fixes only review attempt 1: Issue 1 (stale walk grid) and the security 🟡 in `listRoomPositions`.

### Files touched
- `src/server/positions/positions.ts`: `roomVersion` now also selects an org-scoped stamp (seat count, max `updated_at`, md5 of seat id + seat_set_id in this room; max `updated_at` of `seat_sets` and `map_items`) and returns `{ version, key }`; `gridFor` caches by that key; `listRoomPositions` re-validates entries whose `gridKey` differs; before `set`/`clear` it re-reads the store and skips unless the entry is the same object (a newer entry is kept as is). Required by Issue 1 and the security 🟡.
- `src/server/realtime/positions.ts`: `PositionEntry.gridKey`; `createGridCache` get/set take a string key. Required by Issue 1.
- Tests: `positions.unit.test.ts` (stamp mock + 2 new cases: changed stamp at the same version rebuilds the grid and drops the invalid entry; a write during the rebuild is not undone), `positions.db.test.ts` (new case: after addSeats the new seat's spot is 422; after deleteSeat a former tile is accepted), `realtime/positions.test.ts` (string cache keys, `gridKey` in the fixture).

### Checks
- `pnpm format:check`: exit 0
- `pnpm typecheck && pnpm check:layers`: exit 0; "check-layers: 1643 files, no violations"
- `pnpm test`: exit 0; "Test Files 649 passed | 1 skipped (650)", "Tests 6731 passed | 7 skipped (6738)"
- `pnpm build`: exit 0
- `pnpm test:db`: exit 0; "Test Files 47 passed (47)", "Tests 716 passed (716)"

### Out-of-plan files
None.

### Follow-ups
- Nit (own_seat vs sit check order) left as is, optional.

### Scope self-check
Only the listed issues were changed; no new features.
