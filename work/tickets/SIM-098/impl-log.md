# Implementation log — SIM-098

## Attempt 1

### Files touched
| File | Required because |
|---|---|
| `src/lib/dashboard/seat-history.ts` | pure replay `buildSeatHistory`, DTO exactly as planned (SIM-098.2 imports it) |
| `src/lib/dashboard/seat-history.test.ts` | unit tests of the replay (R5) |
| `src/lib/validate/seat-history-query.ts` (+ `.test.ts`) | `range` 30/90/365 and optional canonical `room` |
| `src/server/dashboard/seat-history.ts` | read-only transaction, four reads via `orgQuery`, 404/503 mapping |
| `src/server/dashboard/seat-history.test.ts` | fake-pool statement order, 57014 -> 503, 404 before event read |
| `src/server/dashboard/seat-history.db.test.ts` | DB tests (series, boundary, ties, disabled, invariant, R6, D78 spy, perf) |
| `src/app/api/dashboard/seat-history/route.ts` (+ `route.test.ts`) | `withAuth` tier manager, 400/503/404, no-store |

### Tests added
Unit 26 (lib replay, validator, server, route); DB 9 in `seat-history.db.test.ts`.

### Checks
- `pnpm format:check` exit 0; `pnpm typecheck` exit 0; `pnpm check:layers`: 2332 files, no violations
- `pnpm test` exit 0; `pnpm build` exit 0; `pnpm schema:check`: "schema check ok"
- `pnpm test:db src/server/dashboard`: 2 files, 18 tests passed

### DB row count and EXPLAIN (seeded perf test, local test DB)
10501 audit rows for one org; `getSeatHistory(365)` = 60 ms. Events query (3 of the 12 actions in the probe):
`Index Scan using audit_log_org_entity_idx` (Index Cond org_id + entity = any), Filter on action, rows=7001,
3500 removed by filter, execution 6.6 ms. No partial index needed (Q6).

### Deviations
- `SEAT_HISTORY_EVENTS_SQL` is exported (plan: private) so the DB test can EXPLAIN the real text.
- Today's point and all days use the same `Number(at_us)` microsecond epoch (exact below 2^53).
- Reused `workDateUtc7` / `endOfWorkDate` from `src/lib/presence/work-date.ts` (date helper only; no presence data read).
- `room` blank param (`room=`) counts as absent, like `device-history-query.ts`.
- DB invariant test: `releaseSeat` is called as the occupant (the service only lets the occupant release).

### Out-of-plan files
None.

### Follow-ups
- Spec DSH-03 / D124 / OQ-91 name "layout save and AI generation" as seat-creating paths; they create no seats.
- Optional: `roomId` in `seat.create` / `seat.delete` meta; partial audit index; per-org memo; `clock_timestamp()` for seat audit rows (Assumption 3).

### Scope self-check
Only plan files created; no migration, no writer change, no presence read.
